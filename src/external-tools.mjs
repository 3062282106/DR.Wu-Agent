import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DEFAULT_TIMEOUT = 25000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const MAX_TEXT_CHARS = 3600;
const MAX_COOLDOWN_MS = 60 * 60 * 1000;
const MEDIA_ACTIONS = {
  youtube: new Set(['search', 'read', 'subtitle']),
  bilibili: new Set(['search', 'read']),
};
const cooldowns = new Map();

export function resetCooldowns() {
  cooldowns.clear();
}

export function safePublicUrl(value, maxLength = 450) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > maxLength) {
      return null;
    }
    const host = url.hostname.toLowerCase();
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(host)) return null;
    if (/(^|\.)(local|internal|localhost|feishu\.cn|test|example\.com)$/.test(host)) return null;
    if (/^(?:127\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.)/.test(host)) return null;
    if (/[?&](?:xsec_token|access_token|app_secret|api_key|token)=/i.test(url.search)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function classifyToolError(raw, fallback = 'UPSTREAM_BROKEN') {
  const text = String(raw || '');
  if (/RATE_LIMITED|\b429\b|rate limit|too many requests|quota exceeded|Wait \d+ seconds/i.test(text)) {
    return 'RATE_LIMITED';
  }
  if (/NEED_LOGIN|\b401\b|unauthorized|login required|not authenticated|sign in/i.test(text)) {
    return 'NEED_LOGIN';
  }
  if (/PLATFORM_BLOCKED|\b403\b|captcha|cloudflare|access denied|forbidden|paywall|purchase/i.test(text)) {
    return 'PLATFORM_BLOCKED';
  }
  if (/TIMEOUT|TIMED? ?OUT|ETIMEDOUT|aborted/i.test(text)) {
    return 'TIMEOUT';
  }
  if (/ENOENT|not found|UNAVAILABLE/i.test(text)) {
    return 'UNAVAILABLE';
  }
  return fallback;
}

export function parseCooldownMs(raw) {
  const match = String(raw || '').match(/Wait\s+(\d+)\s+seconds/i);
  if (match) return Math.min(Number(match[1]) * 1000, MAX_COOLDOWN_MS);
  return 60 * 1000;
}

function toolError(code, message) {
  const err = new Error(code);
  err.code = code;
  if (message) err.detail = String(message).slice(0, 200);
  return err;
}

function checkCooldown(key, now) {
  const until = cooldowns.get(key) || 0;
  if (until > now) throw toolError('RATE_LIMITED', `cooldown_until_${until}`);
}

function setCooldown(key, raw, now) {
  cooldowns.set(key, now + parseCooldownMs(raw));
}

export function extractJson(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('empty_json');
  try {
    return JSON.parse(raw);
  } catch {}
  const starts = [raw.indexOf('{'), raw.indexOf('[')].filter(i => i >= 0).sort((a, b) => a - b);
  for (const start of starts) {
    const slice = raw.slice(start);
    const end = Math.max(slice.lastIndexOf('}'), slice.lastIndexOf(']'));
    if (end >= 0) {
      try {
        return JSON.parse(slice.slice(0, end + 1));
      } catch {}
    }
  }
  throw new Error('invalid_json');
}

export function resolveFirecrawlEntry() {
  const candidates = [
    process.env.DW_FIRECRAWL_ENTRY,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'nodejs', 'node_modules', 'firecrawl-cli', 'dist', 'index.js'),
    process.env.APPDATA && join(process.env.APPDATA, 'npm', 'node_modules', 'firecrawl-cli', 'dist', 'index.js'),
  ].filter(Boolean);
  return candidates.find(path => existsSync(path)) || null;
}

export function resolveAgentReachBin() {
  const candidates = [
    process.env.DW_AGENT_REACH_BIN,
    join(homedir(), '.local', 'bin', 'agent-reach.exe'),
  ].filter(Boolean);
  return candidates.find(path => existsSync(path)) || 'agent-reach';
}

export function buildToolEnv(base = process.env) {
  const env = { ...base };
  for(const k of Object.keys(env))if(/(?:API_KEY|SECRET|TOKEN|PASSWORD)$/i.test(k))delete env[k];
  for (const key of ['HTTPS_PROXY', 'HTTP_PROXY', 'NODE_USE_ENV_PROXY', 'NO_PROXY']) {
    if (base[key]) env[key] = base[key];
  }
  return env;
}

export function runCli(cmd, args, { timeout = DEFAULT_TIMEOUT, signal, maxBytes = MAX_OUTPUT_BYTES, env } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(toolError('TIMEOUT', 'aborted'));
      return;
    }
    let settled = false;
    let stdout = '';
    let stderr = '';
    let bytes = 0;
    let child;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn(value);
    };
    const onAbort = () => {
      child?.kill();
      finish(reject, toolError('TIMEOUT', 'aborted'));
    };
    const timer = setTimeout(() => {
      child?.kill();
      finish(reject, toolError('TIMEOUT', 'timeout'));
    }, timeout);
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      child = spawn(cmd, args, {
        env: env || buildToolEnv(),
        windowsHide: true,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      finish(reject, toolError(classifyToolError(err?.code || err?.message, 'UNAVAILABLE'), err?.message));
      return;
    }
    const append = (which, chunk) => {
      const remaining = maxBytes - bytes;
      if (remaining <= 0) return;
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      bytes += slice.length;
      if (which === 'out') stdout += slice.toString('utf8');
      else stderr += slice.toString('utf8');
    };
    child.stdout?.on('data', chunk => append('out', chunk));
    child.stderr?.on('data', chunk => append('err', chunk));
    child.once('error', err => {
      finish(reject, toolError(classifyToolError(err?.code || err?.message, 'UNAVAILABLE'), err?.message));
    });
    child.once('close', code => {
      finish(resolve, { code: code ?? 1, stdout, stderr });
    });
  });
}

function cleanText(text, max = MAX_TEXT_CHARS) {
  return String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

function oneLine(text, max = 140) {
  return String(text || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function paperUrl(ids) {
  const pmid = ids?.pmid?.[0];
  if (pmid && /^\d+$/.test(pmid)) return safePublicUrl(`https://pubmed.ncbi.nlm.nih.gov/${pmid}/`);
  const pmcid = ids?.pmcid?.[0];
  if (pmcid && /^PMC\d+$/i.test(pmcid)) return safePublicUrl(`https://pmc.ncbi.nlm.nih.gov/articles/${pmcid.toUpperCase()}/`);
  const doi = ids?.doi?.[0];
  if (doi && /^10\.\d{4,9}\/\S+$/i.test(doi)) return safePublicUrl(`https://doi.org/${doi}`);
  const arxiv = ids?.arxiv?.[0];
  if (arxiv && /^[\w.-]+(?:\/\d+)?$/.test(arxiv)) return safePublicUrl(`https://arxiv.org/abs/${arxiv}`);
  return null;
}

function normalizeResearchHit(item) {
  const ids = item?.ids || {};
  const pmid = ids.pmid?.[0] && /^\d+$/.test(ids.pmid[0]) ? ids.pmid[0] : '';
  const pmcid = ids.pmcid?.[0] && /^PMC\d+$/i.test(ids.pmcid[0]) ? ids.pmcid[0].toUpperCase() : '';
  const doi = ids.doi?.[0] && /^10\.\d{4,9}\/\S+$/i.test(ids.doi[0]) ? ids.doi[0] : '';
  const url = paperUrl(ids) || (item?.primaryId?.startsWith('arxiv:') ? paperUrl({ arxiv: [item.primaryId.slice(6)] }) : null);
  const title = oneLine(item?.title, 220);
  const abstract = cleanText(item?.abstract, 2500);
  if (!url || !title || !abstract || /retract|withdrawn|expression of concern/i.test(title)) return null;
  const preprint=Boolean(ids.arxiv?.length||item.primaryId?.startsWith('arxiv:')||/^10\.(1101|64898)\//.test(doi));
  const id = pmid || pmcid || doi || String(item?.primaryId || item?.paperId || '');
  if (!id) return null;
  return {
    id,
    ...(pmcid ? { pmcid } : {}),
    ...(doi ? { doi } : {}),
    title,
    abstract,
    truncated: String(item?.abstract || '').length > 2500,
    preprint, date: oneLine(item.createdDate || item.date || '', 10),
    url,
    source: 'Firecrawl Research',
  };
}

function assertFirecrawlEntry(entry) {
  if (!entry) throw toolError('UNAVAILABLE', 'firecrawl_missing');
  return entry;
}

export async function firecrawlSearch(query, { limit = 4, timeout = 30000, signal, run = runCli, entry = resolveFirecrawlEntry(), now = Date.now() } = {}) {
  const key = 'firecrawl:search';
  checkCooldown(key, now);
  const script = assertFirecrawlEntry(entry);
  const n = Math.max(1, Math.min(6, Number(limit) || 4));
  const res = await run(process.execPath, [script, 'search', query, '--keyless', '--limit', String(n), '--no-enrichment', '--no-domain-tools', '--json'], { timeout, signal });
  const combined = `${res.stderr}\n${res.stdout}`;
  if (res.code !== 0) {
    const code = classifyToolError(combined);
    if (code === 'RATE_LIMITED') setCooldown(key, combined, now);
    throw toolError(code, combined);
  }
  let data;
  try {
    data = extractJson(res.stdout);
  } catch {
    throw toolError(classifyToolError(combined), 'invalid_json');
  }
  if (data?.success === false) {
    const code = classifyToolError(data.error || combined);
    if (code === 'RATE_LIMITED') setCooldown(key, data.error || combined, now);
    throw toolError(code, data.error);
  }
  const rows = Array.isArray(data?.data?.web) ? data.data.web : [];
  const out = new Map();
  for (const item of rows) {
    const url = safePublicUrl(item?.url);
    const title = oneLine(item?.title, 120);
    const summary = cleanText(item?.description || item?.markdown || '', 300);
    if (url && title && summary) out.set(url, { title, summary, url });
  }
  return [...out.values()].slice(0, n);
}

export async function firecrawlScrape(rawUrl, { timeout = 30000, signal, run = runCli, entry = resolveFirecrawlEntry(), now = Date.now() } = {}) {
  const url = safePublicUrl(rawUrl);
  if (!url) throw toolError('PLATFORM_BLOCKED', 'unsafe_url');
  const key = 'firecrawl:scrape';
  checkCooldown(key, now);
  const script = assertFirecrawlEntry(entry);
  const res = await run(process.execPath, [script, 'scrape', url, '--keyless', '--only-main-content', '--json'], { timeout, signal });
  const combined = `${res.stderr}\n${res.stdout}`;
  if (res.code !== 0) {
    const code = classifyToolError(combined);
    if (code === 'RATE_LIMITED') setCooldown(key, combined, now);
    throw toolError(code, combined);
  }
  let data;
  try {
    data = extractJson(res.stdout);
  } catch {
    throw toolError(classifyToolError(combined), 'invalid_json');
  }
  const text = cleanText(data?.markdown || data?.data?.markdown || '', MAX_TEXT_CHARS);
  if (!text) throw toolError(classifyToolError(combined), 'empty_content');
  return {
    url,
    title: oneLine(data?.metadata?.title || data?.data?.metadata?.title || url, 140),
    text,
    source: 'Firecrawl',
  };
}

export async function firecrawlResearchSearch(query, { years=5,seed,mode,limit = 4, timeout = 35000, signal, run = runCli, entry = resolveFirecrawlEntry(), now = Date.now() } = {}) {
  const key = 'firecrawl:research';
  checkCooldown(key, now);
  const script = assertFirecrawlEntry(entry);
  const n = Math.max(1, Math.min(6, Number(limit) || 4));
  if(!Number.isInteger(years)||years<1||years>100||query.startsWith('-'))throw Error('invalid_terms');
  const today=new Date(), start=new Date(today);
  start.setUTCFullYear(start.getUTCFullYear()-years);
  const from=start.toISOString().slice(0,10),to=today.toISOString().slice(0,10);
  if(seed&&(!['references','citers'].includes(mode)||!validId(seed)))throw Error('invalid_seed');
  const args=seed?['related-papers',seed,'--mode',mode,'--intent',query]:['search-papers',query,'--from',from,'--to',to];
  const res=await run(process.execPath,[script,'research',...args,'--limit',String(n),'--json'],{timeout,signal});
  const combined = `${res.stderr}\n${res.stdout}`;
  if (res.code !== 0) {
    const code = classifyToolError(combined);
    if (code === 'RATE_LIMITED') setCooldown(key, combined, now);
    throw toolError(code, combined);
  }
  let data;
  try {
    data = extractJson(res.stdout);
  } catch {
    throw toolError(classifyToolError(combined), 'invalid_json');
  }
  const rows = Array.isArray(data?.results) ? data.results : [];
  return rows.map(normalizeResearchHit).filter(p=>p&&(seed||p.date>=from&&p.date<=to)).slice(0, n);
}

const validId=id=>/^(?:pmid:[1-9]\d{0,8}|pmcid:PMC\d+|doi:10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,160}|arxiv:[\w.-]+(?:\/\d+)?)$/i.test(id);
export async function humanProtein(symbol,{signal,run=runCli,entry=resolveFirecrawlEntry()}={}){
  if(!/^[A-Z][A-Z0-9-]{1,11}$/.test(symbol))throw Error('invalid_symbol');
  const r=await run(process.execPath,[assertFirecrawlEntry(entry),'research','lookup-protein',symbol,'--organism','Homo sapiens','--json'],{timeout:16000,signal});
  const data=extractJson(r.stdout),p=data.protein;
  if(r.code||data.match!=='found'||p?.organism?.taxonId!==9606||!/^[A-Z0-9]{6,10}$/.test(p.accession)||![p.gene,p.accession,...(p.synonyms||[])].includes(symbol))throw Error('no_match');
  const pick=items=>items?.slice(0,2).map(x=>({text:cleanText(x.text,500),evidence:x.evidence?.slice(0,3)}));
  return {title:oneLine(p.name),url:'https://www.uniprot.org/uniprotkb/'+p.accession+'/entry',gene:p.gene,release:data.release,location:pick(p.subcellularLocation),function:pick(p.function)};
}
export async function firecrawlReadPaper(paperId, question, { limit = 3, timeout = 35000, signal, run = runCli, entry = resolveFirecrawlEntry(), now = Date.now() } = {}) {
  const id = String(paperId || '').trim();
  if (!/^(?:pmid:[1-9]\d{0,8}|pmcid:PMC\d+|doi:10\.\d{4,9}\/\S+|arxiv:[\w.-]+(?:\/\d+)?)$/i.test(id)) {
    throw toolError('UPSTREAM_BROKEN', 'invalid_paper_id');
  }
  const key = 'firecrawl:research';
  checkCooldown(key, now);
  const script = assertFirecrawlEntry(entry);
  const n = Math.max(1, Math.min(4, Number(limit) || 3));
  const args = [script, 'research', 'read-paper', id, '--limit', String(n), '--json'];
  if (question && String(question).trim()) args.push('--question', String(question).trim().slice(0, 200));
  const res = await run(process.execPath, args, { timeout, signal });
  const combined = `${res.stderr}\n${res.stdout}`;
  if (res.code !== 0) {
    const code = classifyToolError(combined);
    if (code === 'RATE_LIMITED') setCooldown(key, combined, now);
    throw toolError(code, combined);
  }
  const raw = res.stdout.trim();
  if (!raw || /no full-text passages available/i.test(raw)) {
    return { excerpts: [], source: 'Firecrawl Research' };
  }
  try {
    const data = extractJson(raw);
    const list = Array.isArray(data?.passages) ? data.passages
      : Array.isArray(data?.results) ? data.results
      : Array.isArray(data?.data) ? data.data : [];
    const excerpts = list.map(p => cleanText(typeof p === 'string' ? p : p?.text || p?.passage || p?.content || '', 1200)).filter(Boolean).slice(0, n);
    const url = paperUrl(data?.ids || {
      pmid: id.toLowerCase().startsWith('pmid:') ? [id.slice(5)] : [],
      pmcid: id.toLowerCase().startsWith('pmcid:') ? [id.slice(6)] : [],
      doi: id.toLowerCase().startsWith('doi:') ? [id.slice(4)] : [],
      arxiv: id.toLowerCase().startsWith('arxiv:') ? [id.slice(6)] : [],
    });
    return { ...(url ? { url } : {}), excerpts, source: 'Firecrawl Research' };
  } catch {
    return { excerpts: [], source: 'Firecrawl Research' };
  }
}

// Explicit opt-in helper for authorized local files only. Never expose directly as an agent tool.
export async function firecrawlParseFile(filePath, { timeout = 90000, signal, run = runCli, entry = resolveFirecrawlEntry() } = {}) {
  const script = assertFirecrawlEntry(entry);
  const res = await run(process.execPath, [script, 'parse', filePath, '--keyless', '--only-main-content'], { timeout, signal, maxBytes: 4 * 1024 * 1024 });
  const combined = `${res.stderr}\n${res.stdout}`;
  if (res.code !== 0) throw toolError(classifyToolError(combined), combined);
  const text = cleanText(res.stdout, 200000);
  if (!text) throw toolError('UPSTREAM_BROKEN', 'empty_parse');
  return { text, source: 'Firecrawl Parse' };
}

async function invokeAgentReach(channel, action, args, { timeout = 25, signal, run = runCli, bin = resolveAgentReachBin(), now = Date.now() } = {}) {
  const key = `agent-reach:${channel}`;
  checkCooldown(key, now);
  const res = await run(bin, [channel, action, ...args, '--timeout', String(timeout)], { timeout: timeout * 1000 + 5000, signal });
  let data;
  try {
    data = extractJson(res.stdout);
  } catch {
    const combined = `${res.stderr}\n${res.stdout}`;
    const code = classifyToolError(combined);
    if (code === 'RATE_LIMITED') setCooldown(key, combined, now);
    throw toolError(code, combined);
  }
  if (!data?.ok) {
    const message = data?.error?.message || data?.error?.hint || res.stderr;
    const code = classifyToolError(`${data?.error?.code || ''} ${message}`);
    if (code === 'RATE_LIMITED') setCooldown(key, `${message} ${data?.error?.hint || ''}`, now);
    throw toolError(code, message);
  }
  return data;
}

export async function agentReachWebSearch(query, opts = {}) {
  const n = Math.max(1, Math.min(6, Number(opts.limit) || 4));
  const data = await invokeAgentReach('web', 'search', [query, '--limit', String(n)], opts);
  const items = Array.isArray(data.items) ? data.items : [];
  const out = new Map();
  for (const item of items) {
    const url = safePublicUrl(item?.url);
    const title = oneLine(item?.title, 120);
    const summary = cleanText(item?.text || item?.summary || '', 300);
    if (url && title && summary) out.set(url, { title, summary, url });
  }
  return [...out.values()].slice(0, n);
}

export async function agentReachWebRead(rawUrl, opts = {}) {
  const url = safePublicUrl(rawUrl);
  if (!url) throw toolError('PLATFORM_BLOCKED', 'unsafe_url');
  const data = await invokeAgentReach('web', 'read', [url], opts);
  const item = Array.isArray(data.items) ? data.items[0] : data.result || data.item || data;
  const text = cleanText(item?.text || item?.content || '', MAX_TEXT_CHARS);
  if (!text) throw toolError('UPSTREAM_BROKEN', 'empty_content');
  return {
    url,
    title: oneLine(item?.title || url, 140),
    text,
    source: 'Agent Reach',
  };
}

export async function agentReachMedia(channel, action, target, opts = {}) {
  const allowed = MEDIA_ACTIONS[channel];
  if (!allowed || !allowed.has(action)) throw toolError('PLATFORM_BLOCKED', 'channel_not_allowed');
  const args = [String(target || '').trim()];
  if (!args[0]) throw toolError('UPSTREAM_BROKEN', 'missing_target');
  if (action === 'search') {
    const n = Math.max(1, Math.min(5, Number(opts.limit) || 4));
    args.push('--limit', String(n));
  } else if (!safePublicUrl(args[0])) {
    throw toolError('PLATFORM_BLOCKED', 'unsafe_url');
  }
  const data = await invokeAgentReach(channel, action, args, opts);
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map(item => {
    const url = safePublicUrl(item?.url || (action !== 'search' ? args[0] : ''));
    if (!url) return null;
    const summary = cleanText(item?.text || item?.subtitle || '', action === 'subtitle' ? 3000 : 300);
    return {
      channel,
      title: oneLine(item?.title || url, 140),
      url,
      author: oneLine(item?.author || '', 80),
      ...(item?.raw?.duration != null ? { duration: String(item.raw.duration) } : {}),
      ...(item?.raw?.view_count != null ? { views: item.raw.view_count } : item?.raw?.play != null ? { views: item.raw.play } : {}),
      ...(summary ? { summary } : {}),
    };
  }).filter(Boolean);
}
