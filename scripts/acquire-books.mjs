import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import mammoth from 'mammoth';
import { bookConfig, consolidate, openBooks } from '../src/books.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = join(root, 'local', 'acquisition');
const files = join(work, 'files');
const manifestFile = join(work, 'sources.json');
const proxy = process.env.HTTPS_PROXY || 'http://127.0.0.1:7897';
process.env.HTTPS_PROXY ||= proxy;
process.env.NODE_USE_ENV_PROXY ||= '1';
process.env.NO_PROXY ||= 'localhost,127.0.0.1,open.feishu.cn';
mkdirSync(files, { recursive: true });

const clean = value => String(value ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n')
  .replace(/[ \t\u00a0]+/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const safeUrl = (value, allowHttp = false) => {
  const url = new URL(value);
  if (!((url.protocol === 'https:') || (allowHttp && url.protocol === 'http:')) || url.username || url.password)
    throw new Error('仅接受不含凭证的官方 HTTPS 来源，或经人工确认的官方 HTTP 来源');
  if (/^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|\[)/i.test(url.hostname)) throw new Error('来源地址不在公网');
  return url.href;
};

export const eligibleLicense = license => /^(CC[ -]?BY(?:[ -]?\d(?:\.\d)?)?|CC0|public domain)(?:\s|$)/i.test(license?.trim() || '')
  && !/(?:NC|ND|非商业|禁止演绎)/i.test(license);

export function loadSources() {
  if (!existsSync(manifestFile)) return [];
  const raw = readFileSync(manifestFile, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

function saveSources(sources) {
  const temporary = `${manifestFile}.tmp`;
  writeFileSync(temporary, JSON.stringify(sources, null, 2), 'utf8');
  renameSync(temporary, manifestFile);
}

function download(url, target, timeout = 120, maxBytes = 150 * 1024 * 1024) {
  const headers = `${target}.headers`;
  const result = spawnSync('curl.exe', ['-L', '-x', proxy, '-sS', '--retry', '2', '--retry-delay', '1',
    '--connect-timeout', '15', '--max-time', String(timeout), '--max-filesize', String(maxBytes),
    '-A', 'DRWU-Science-Library/1.0 (authorized full-text acquisition)', '-D', headers, '-o', target,
    '-w', '%{http_code}\t%{content_type}\t%{url_effective}', url], { encoding: 'utf8', maxBuffer: 64 * 1024 });
  if (result.status !== 0) throw new Error(`下载失败：${(result.stderr || '').trim().slice(0, 180)}`);
  const [status, contentType, finalUrl] = result.stdout.trim().split('\t');
  if (status !== '200') throw new Error(`下载返回 HTTP ${status}`);
  return { contentType, finalUrl };
}

function linesFromPdfItems(items, pageWidth) {
  const groups = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const x = item.transform?.[4] ?? 0, y = item.transform?.[5] ?? 0;
    let line = groups.find(group => Math.abs(group.y - y) < 2.2);
    if (!line) groups.push(line = { y, items: [] });
    line.items.push({ x, width: item.width || 0, text: item.str });
  }
  const center = pageWidth / 2;
  const joined = line => line.items.sort((a, b) => a.x - b.x).map(item => item.text).join('')
    .replace(/\s+/g, ' ').trim();
  const output = [];
  let left = [], right = [];
  const flush = () => {
    if (left.length) output.push(left.join('\n'));
    if (right.length) output.push(right.join('\n'));
    left = []; right = [];
  };
  for (const line of groups.sort((a, b) => b.y - a.y)) {
    const spans = line.items.some(item => item.x < center - 12 && item.x + item.width > center + 12);
    if (spans) {
      flush();
      const text = joined(line);
      if (text) output.push(text);
      continue;
    }
    const leftItems = line.items.filter(item => item.x + item.width / 2 < center);
    const rightItems = line.items.filter(item => item.x + item.width / 2 >= center);
    if (leftItems.length) left.push(joined({ items: leftItems }));
    if (rightItems.length) right.push(joined({ items: rightItems }));
  }
  flush();
  return output.flatMap(block => block.split('\n')).filter(Boolean);
}

async function parsePdf(buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false, verbosity: 0 });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      pages.push({ number, lines: linesFromPdfItems(content.items, page.view[2] - page.view[0]) });
      page.cleanup();
    }
    return { kind: 'pdf', pages };
  } finally {
    await task.destroy();
  }
}

function htmlPassages(html) {
  const $ = cheerio.load(html, { decodeEntities: true });
  $('script,style,noscript,nav,footer,header,aside,form,iframe,svg,dialog').remove();
  const candidates = ['article[data-testid="article-body"]', '.article-body', '.article__body', '#article-body',
    'article .jats-article', 'article', 'main', 'body'].map(selector => $(selector).first());
  const content = candidates.find(node => node.length && node.text().trim().length > 200) || $('body');
  const blocks = [];
  content.find('h1,h2,h3,h4,p,li,figcaption,td,th').each((_, node) => {
    if ($(node).parents('p,li,figcaption,td,th').length) return;
    const text = clean($(node).text());
    if (text.length >= 2) blocks.push({ text, heading: /^h[1-4]$/.test(node.tagName) });
  });
  if (!blocks.length) return rootBodyLines($, content);
  return blocks;
}

function rootBodyLines($, content) {
  return clean(content.text()).split('\n').map(text => ({ text: clean(text), heading: false })).filter(x => x.text.length);
}

function parseJats(xml) {
  const $ = cheerio.load(xml, { xmlMode: true });
  const title = clean($('article-meta title-group article-title').first().text());
  const license = clean($('article-meta permissions license').first().text());
  const licenseUrl = $('article-meta permissions license ext-link').first().attr('xlink:href')
    || $('article-meta permissions license ext-link').first().attr('href') || '';
  const doi = $('article-meta article-id[pub-id-type="doi"]').first().text();
  const pmid = $('article-meta article-id[pub-id-type="pmid"]').first().text();
  const pmcid = $('article-meta article-id[pub-id-type="pmcid"]').first().text();
  const blocks = [];
  const collect = scope => {
    scope.children().each((_, node) => {
      const tag = node.tagName?.toLowerCase();
      if (['title', 'p', 'list-item', 'caption', 'td', 'th'].includes(tag)) {
        const text = clean($(node).text());
        if (text.length >= 2) blocks.push({ text, heading: tag === 'title' });
      } else if (!['ref-list', 'back', 'alternatives', 'disp-formula'].includes(tag)) collect($(node));
    });
  };
  const abstract = $('article-meta abstract').first();
  if (abstract.length) collect(abstract);
  const body = $('article body').first();
  if (body.length) collect(body);
  return { kind: 'xml', title, license, licenseUrl, doi, pmid, pmcid, blocks };
}

export async function parseFile(filePath, format, contentType) {
  const buffer = readFileSync(filePath);
  const lower = `${format} ${contentType}`.toLowerCase();
  if (lower.includes('pdf') || buffer.subarray(0, 4).toString() === '%PDF') return parsePdf(buffer);
  if (lower.includes('wordprocessingml') || extname(filePath).toLowerCase() === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    return { kind: 'docx', blocks: result.value.split('\n').map(text => ({ text: clean(text), heading: false })).filter(x => x.text) };
  }
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  if (lower.includes('xml') || /^\s*<\?xml[^>]*>\s*<!DOCTYPE pmc-articleset/i.test(text)) return parseJats(text);
  if (lower.includes('html') || /<(?:article|html|body|main)[\s>]/i.test(text.slice(0, 10000))) {
    return { kind: 'html', blocks: htmlPassages(text) };
  }
  return { kind: 'text', blocks: text.split(/\n{2,}/).map(value => ({ text: clean(value), heading: false })).filter(x => x.text) };
}

function chunks(text, limit = 2100) {
  const output = [];
  let rest = clean(text);
  while (rest.length > limit) {
    let at = Math.max(rest.lastIndexOf('。', limit), rest.lastIndexOf('. ', limit), rest.lastIndexOf('\n', limit));
    if (at < limit * 0.45) at = Math.max(rest.lastIndexOf('；', limit), rest.lastIndexOf('，', limit), rest.lastIndexOf(' ', limit));
    if (at < limit * 0.45) at = limit;
    output.push(rest.slice(0, at + 1).trim());
    rest = rest.slice(at + 1).trim();
  }
  if (rest) output.push(rest);
  return output;
}

export function toPassages(entry, parsed) {
  const passages = [];
  const title = clean(entry.chapter || parsed.title || entry.title).slice(0, 190) || entry.title.slice(0, 190);
  const push = (page, text) => chunks(text).forEach((part, index, list) =>
    passages.push({ teamApproved: true, book: entry.id, chapter: title,
      page: `${page}${list.length > 1 ? ` · 段${index + 1}` : ''}`, text: part, sourceUrl: entry.fullTextUrl }));
  if (parsed.kind === 'pdf') {
    for (const page of parsed.pages) push(`PDF 第${page.number}页`, page.lines.join('\n'));
  } else {
    let batch = [], start = 1, serial = 0, paragraph = 1;
    const flush = () => {
      if (!batch.length) return;
      push(`正文段 ${start}-${start + batch.length - 1}`, batch.join('\n'));
      batch = [];
      serial++;
    };
    for (const block of parsed.blocks || []) {
      if (!batch.length) start = paragraph;
      const piece = (block.heading ? '## ' : '') + block.text;
      if (batch.length && batch.join('\n').length + piece.length > 1800) flush();
      if (!batch.length) start = paragraph;
      batch.push(piece);
      paragraph++;
      if (batch.join('\n').length > 1600) flush();
    }
    flush();
  }
  return passages.map(passage => ({ ...passage, related: entry.relations || [] }));
}

function parseStats(parsed) {
  const text = parsed.kind === 'pdf' ? parsed.pages.map(page => page.lines.join('\n')).join('\n')
    : (parsed.blocks || []).map(block => block.text).join('\n');
  return { characters: text.length, letters: (text.match(/[\p{L}\p{N}]/gu) || []).length,
    pageCount: parsed.kind === 'pdf' ? parsed.pages.length : undefined,
    license: parsed.license, licenseUrl: parsed.licenseUrl, doi: parsed.doi, pmid: parsed.pmid, pmcid: parsed.pmcid };
}

async function acquire(entry, { ingest, refresh }) {
  if (!entry.approved || !entry.fullTextUrl) return;
  const officialPublic = entry.rightsBasis === 'official-public' && entry.internalUseOnly === true;
  if (!eligibleLicense(entry.license) && !officialPublic) {
    entry.status = 'license_review';
    entry.note = `许可条件 ${entry.license || '未确认'}，不自动入库。`;
    return;
  }
  const url = safeUrl(entry.fullTextUrl, officialPublic);
  const ext = { pdf: '.pdf', xml: '.xml', html: '.html', docx: '.docx', text: '.txt' }[entry.format] || '.dat';
  const target = join(files, entry.id + ext);
  if (refresh || !existsSync(target)) {
    entry.status = 'downloading';
    try {
      const result = download(url, target);
      entry.download = { ...result, url, at: new Date().toISOString() };
    } catch (error) {
      entry.status = 'download_failed';
      entry.note = error.message;
      return;
    }
  }
  try {
    const bytes = readFileSync(target);
    if (entry.format === 'pdf' && bytes.subarray(0, 4).toString() !== '%PDF') {
      entry.status = 'access_blocked';
      entry.note = '链接返回的是登录、验证或购买页面，没有取得 PDF。';
      delete entry.download?.bytes;
      return;
    }
    const parsed = await parseFile(target, entry.format, entry.download?.contentType || '');
    const stats = parseStats(parsed);
    if (parsed.kind === 'pdf' && stats.letters / Math.max(1, stats.pageCount) < 220 && stats.letters < 7000) {
      entry.status = 'needs_ocr';
      entry.note = 'PDF 可下载，但正文文字不足，需 OCR。';
      entry.stats = stats;
      return;
    }
    if (stats.letters < 1800) {
      entry.status = 'partial_or_abstract';
      entry.note = '正文文字量不足，未作为全文入库。';
      entry.stats = stats;
      return;
    }
    entry.stats = stats;
    entry.sha256 = sha256(bytes);
    entry.retrievedAt = entry.retrievedAt || new Date().toISOString();
    entry.status = 'parsed';
    if (!ingest) return;
    const db = openBooks(bookConfig());
    try {
      await db.sync();
      if (!db.edition(entry.id)) throw new Error('当前书目版本不存在，拒绝写入旧版正文');
      const passages = toPassages(entry, parsed);
      db.importPassages(passages,{replaceSource:true});
      entry.ingestedAt = new Date().toISOString();
      entry.passages = passages.length;
      entry.revision = db.stats().revision;
      entry.status = 'ingested';
      writeFileSync(join(files, `${entry.id}.json`), JSON.stringify({ source: entry, parsed }, null, 2), 'utf8');
    } finally { db.close(); }
  } catch (error) {
    entry.status = 'parse_failed';
    entry.note = String(error.message).slice(0, 250);
  }
}

const args = new Set(process.argv.slice(2));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sources = loadSources();
  const index = openBooks(bookConfig());
  let catalog;
  try { catalog = consolidate(index.snapshot().rows); } finally { index.close(); }
  for (const entry of sources) {
    const item = catalog.find(x => x.id === entry.id);
    if (!item) { entry.status = 'not_in_catalog'; continue; }
    entry.title = item.title;
    if (!entry.status) entry.status = entry.fullTextUrl ? 'discovered' : 'needs_pdf';
    if (!['ingested', 'license_review', 'needs_pdf', 'needs_purchase', 'needs_institution', 'metadata_mismatch', 'access_blocked'].includes(entry.status)
      || args.has('--refresh')) {
      delete entry.note;
      await acquire(entry, { ingest: args.has('--ingest'), refresh: args.has('--refresh') });
      saveSources(sources);
    }
  }
  const counts = {};
  for (const source of sources) counts[source.status] = (counts[source.status] || 0) + 1;
  console.log(JSON.stringify({ reviewed: sources.length, counts }, null, 2));
}
