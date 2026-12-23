import test from 'node:test';
import assert from 'node:assert/strict';
import {
  safePublicUrl,
  classifyToolError,
  extractJson,
  resetCooldowns,
  firecrawlSearch,
  firecrawlScrape,
  firecrawlResearchSearch,
  firecrawlReadPaper,
  agentReachWebSearch,
  agentReachWebRead,
  agentReachMedia,
} from '../src/external-tools.mjs';
import { searchWeb, readPublicWeb } from '../src/web.mjs';
import { createResearch } from '../src/research.mjs';
import { pmcSearch, bioRxiv, arxivSearch } from '../src/literature.mjs';
import { evidence } from '../src/evidence.mjs';

test.afterEach(() => resetCooldowns());

test('safePublicUrl allows clean HTTPS public pages and rejects unsafe links', () => {
  assert.equal(safePublicUrl('https://ifscc.org/congress/2024'), 'https://ifscc.org/congress/2024');
  assert.equal(safePublicUrl('https://www.youtube.com/watch?v=3XGUbrwYau0'), 'https://www.youtube.com/watch?v=3XGUbrwYau0');
  for (const bad of [
    'http://ifscc.org/',
    'https://127.0.0.1/admin',
    'https://10.0.0.1/internal',
    'https://192.168.1.2/',
    'https://user:pass@ifscc.org/',
    'https://ifscc.org:8443/',
    'https://yatsen2016.feishu.cn/docx/abc',
    'https://example.com/test',
    'https://site.local/a',
    'https://www.xiaohongshu.com/explore/123?xsec_token=secret',
  ]) {
    assert.equal(safePublicUrl(bad), null, bad);
  }
});

test('classifyToolError and extractJson handle CLI log prefixes and error classes', () => {
  assert.equal(classifyToolError('Exa free MCP rate limit. Wait 3599 seconds'), 'RATE_LIMITED');
  assert.equal(classifyToolError('HTTP 401 unauthorized login required'), 'NEED_LOGIN');
  assert.equal(classifyToolError('403 captcha cloudflare blocked'), 'PLATFORM_BLOCKED');
  assert.equal(classifyToolError('ETIMEDOUT request timed out'), 'TIMEOUT');
  assert.equal(classifyToolError('spawn ENOENT'), 'UNAVAILABLE');
  assert.equal(classifyToolError('random crash'), 'UPSTREAM_BROKEN');
  assert.deepEqual(extractJson('Scrape ID: 01a2\n{"markdown":"ok","metadata":{"title":"T"}}'), {
    markdown: 'ok',
    metadata: { title: 'T' },
  });
});

test('firecrawl wrappers parse JSON responses and enforce safe URLs', async () => {
  const entry = '/fake/firecrawl/index.js';
  const searchRows = await firecrawlSearch('IFSCC 2024', {
    entry,
    run: async (_cmd, args) => {
      assert.ok(args.includes('--json'));
      assert.ok(args.includes('--no-enrichment'));
      return {
        code: 0,
        stderr: '',
        stdout: JSON.stringify({
          success: true,
          data: {
            web: [
              { url: 'https://ifscc.org/2024', title: 'IFSCC', description: 'Congress overview' },
              { url: 'http://insecure.org/x', title: 'Bad', description: 'Skip' },
            ],
          },
        }),
      };
    },
  });
  assert.equal(searchRows.length, 1);
  assert.equal(searchRows[0].url, 'https://ifscc.org/2024');

  const scraped = await firecrawlScrape('https://ifscc.org/2024', {
    entry,
    run: async () => ({
      code: 0,
      stderr: '',
      stdout: 'Scrape ID: abc\n' + JSON.stringify({ markdown: 'Clean body text', metadata: { title: 'IFSCC 2024' } }),
    }),
  });
  assert.equal(scraped.title, 'IFSCC 2024');
  assert.equal(scraped.text, 'Clean body text');
  assert.equal(scraped.source, 'Firecrawl');
  await assert.rejects(() => firecrawlScrape('http://ifscc.org/2024', { entry, run: assert.fail }), /PLATFORM_BLOCKED/);

  const papers = await firecrawlResearchSearch('ceramide barrier', {
    entry,
    run: async () => ({
      code: 0,
      stderr: '',
      stdout: JSON.stringify({
        success: true,
        results: [
          {
            paperId: '1',createdDate:new Date().toISOString().slice(0,10),
            primaryId: 'pmcid:PMC123456',
            ids: { pmid: ['987654'], pmcid: ['PMC123456'], doi: ['10.1000/test'] },
            title: 'Ceramide study',
            abstract: 'Barrier repair abstract',
          },
        ],
      }),
    }),
  });
  assert.equal(papers[0].id, '987654');
  assert.equal(papers[0].pmcid, 'PMC123456');
  assert.equal(papers[0].url, 'https://pubmed.ncbi.nlm.nih.gov/987654/');

  const emptyRead = await firecrawlReadPaper('pmid:987654', 'sample size', {
    entry,
    run: async () => ({ code: 0, stderr: '', stdout: '(no full-text passages available for this paper)' }),
  });
  assert.deepEqual(emptyRead.excerpts, []);

  const readRes = await firecrawlReadPaper('pmcid:PMC123456', 'sample size', {
    entry,
    run: async () => ({ code: 0, stderr: '', stdout: JSON.stringify({ passages: [{ text: 'n=40 subjects' }] }) }),
  });
  assert.deepEqual(readRes.excerpts, ['n=40 subjects']);
});

test('agentReach caches RATE_LIMITED cooldown and restricts media channels to public no-login actions', async () => {
  let calls = 0;
  const runRateLimited = async () => {
    calls++;
    return {
      code: 1,
      stderr: '',
      stdout: JSON.stringify({
        ok: false,
        error: { code: 'RATE_LIMITED', message: 'rate limit', hint: 'Wait 120 seconds before retrying.' },
      }),
    };
  };
  await assert.rejects(() => agentReachWebSearch('IFSCC', { bin: 'ar', run: runRateLimited, now: 1000 }), /RATE_LIMITED/);
  await assert.rejects(() => agentReachWebRead('https://ifscc.org/', { bin: 'ar', run: runRateLimited, now: 2000 }), /RATE_LIMITED/);
  assert.equal(calls, 1);

  await assert.rejects(() => agentReachMedia('xiaohongshu', 'search', 'skincare', { bin: 'ar', run: assert.fail }), /PLATFORM_BLOCKED/);
  await assert.rejects(() => agentReachMedia('twitter', 'search', 'skincare', { bin: 'ar', run: assert.fail }), /PLATFORM_BLOCKED/);
  await assert.rejects(() => agentReachMedia('youtube', 'transcribe', 'https://www.youtube.com/watch?v=abc', { bin: 'ar', run: assert.fail }), /PLATFORM_BLOCKED/);
  await assert.rejects(() => agentReachMedia('bilibili', 'subtitle', 'https://www.bilibili.com/video/BV1abc', { bin: 'ar', run: assert.fail }), /PLATFORM_BLOCKED/);

  const vids = await agentReachMedia('youtube', 'search', 'IFSCC', {
    bin: 'ar',
    run: async () => ({
      code: 0,
      stderr: '',
      stdout: JSON.stringify({
        ok: true,
        items: [{ title: 'IFSCC Talk', url: 'https://www.youtube.com/watch?v=3XGUbrwYau0', author: 'IFSCC', raw: { duration: 208, view_count: 492 } }],
      }),
    }),
  });
  assert.equal(vids.length, 1);
  assert.equal(vids[0].duration, '208');
});

test('searchWeb and readPublicWeb fall back across providers cleanly', async () => {
  const fcHit = await searchWeb('IFSCC 2024', undefined, {
    codexSearch: async () => { throw Error('codex_down'); },
    fcSearch: async () => [{ title: 'IFSCC', summary: 'via fc', url: 'https://ifscc.org/' }],
    arSearch: async () => { assert.fail('should not call ar'); },
  });
  assert.equal(fcHit[0].summary, 'via fc');

  const arHit = await searchWeb('IFSCC 2024', undefined, {
    codexSearch: async () => [],
    fcSearch: async () => { throw Error('fc_down'); },
    arSearch: async () => [{ title: 'IFSCC', summary: 'via ar', url: 'https://ifscc.org/' }],
  });
  assert.equal(arHit[0].summary, 'via ar');

  await assert.rejects(() => searchWeb('IFSCC 2024', undefined, {
    codexSearch: async () => { throw Error('c'); },
    fcSearch: async () => { throw Error('f'); },
    arSearch: async () => { throw Error('a'); },
  }), /web_unavailable/);

  const page = await readPublicWeb('https://ifscc.org/', undefined, {
    fcScrape: async () => { throw Error('fc_fail'); },
    arRead: async url => ({ url, title: 'IFSCC', text: 'via jina', source: 'Agent Reach' }),
  });
  assert.equal(page.source, 'Agent Reach');
  assert.equal(page.text, 'via jina');
});

test('createResearch enforces web_read allowlist, media scoping, and Firecrawl research fallbacks', async () => {
  assert.ok(!createResearch({ question: '/文献 皮肤' }).tools.some(t => ['web_read', 'conference_media'].includes(t.name)));
  assert.ok(!createResearch({ question: '' }).tools.some(t => ['web_read', 'conference_media'].includes(t.name)));

  let mediaCalls = 0;
  const r = createResearch({
    question: 'IFSCC 2024 皮肤 屏障 全文',
    web: async () => [{ url: 'https://ifscc.org/2024', title: 'IFSCC', summary: 'summary' }],
    readWeb: async url => ({ url, title: 'IFSCC Full', text: 'Detailed note', source: 'Firecrawl' }),
    media: async (channel, action) => {
      mediaCalls++;
      if (action === 'search') return [{ channel, title: 'IFSCC Talk', url: 'https://www.youtube.com/watch?v=3XGUbrwYau0', author: 'IFSCC' }];
      return [{ channel, title: 'IFSCC Talk', url: 'https://www.youtube.com/watch?v=3XGUbrwYau0', summary: 'Transcript snippet' }];
    },
    researchPapers: async () => [{ id: '445566', title: 'Ceramide study', abstract: 'TEWL improved', url: 'https://pubmed.ncbi.nlm.nih.gov/445566/', source: 'Firecrawl Research' }],
    readPaper: async id => ({ url: 'https://pubmed.ncbi.nlm.nih.gov/445566/', excerpts: ['Matched ' + id], source: 'Firecrawl Research' }),
  });
  const tool = name => r.tools.find(t => t.name === name);

  // Unreturned URL must be blocked
  const blocked = JSON.parse((await tool('web_read').execute('1', { url: 'https://other.org/x' })).content[0].text);
  assert.match(blocked.error, /本轮已返回/);

  // Returned URL from web_search is allowed
  await tool('web_search').execute('2', { query: 'IFSCC 2024' });
  const readOk = JSON.parse((await tool('web_read').execute('3', { url: 'https://ifscc.org/2024' })).content[0].text);
  assert.equal(readOk.cite, '[W1]');
  assert.equal(readOk.excerpt, 'Detailed note');

  // Bilibili subtitle rejected; YouTube subtitle requires prior search result
  const biliSub = JSON.parse((await tool('conference_media').execute('4', { channel: 'bilibili', action: 'subtitle', target: 'https://www.bilibili.com/video/BV1abc' })).content[0].text);
  assert.match(biliSub.error, /YouTube/);
  const ytSearch = JSON.parse((await tool('conference_media').execute('5', { channel: 'youtube', action: 'search', target: 'IFSCC 2024' })).content[0].text);
  assert.equal(ytSearch.results[0].cite, '[W2]');
  const ytSub = JSON.parse((await tool('conference_media').execute('5b', { channel: 'youtube', action: 'subtitle', target: 'https://www.youtube.com/watch?v=3XGUbrwYau0' })).content[0].text);
  assert.equal(ytSub.results[0].summary, 'Transcript snippet');
  assert.equal(r.pages.size, 2);
  assert.equal(mediaCalls, 2);

  // Firecrawl semantic search & readPaper fallback in article_figures
  const paperHit = JSON.parse((await tool('pubmed_search').execute('6', { terms: ['神经酰胺'], source: 'Firecrawl' })).content[0].text);
  assert.equal(paperHit.results[0].cite, '[P1]');
  const figRes = JSON.parse((await tool('article_figures').execute('7', { number: 1 })).content[0].text);
  assert.equal(figRes.source, 'Firecrawl Research');
  assert.deepEqual(figRes.excerpts, ['Matched pmid:445566']);
});

test('pmcSearch, bioRxiv, and arxivSearch parse records and tag preprints cleanly', async () => {
  const pmcRows = await pmcSearch({ terms: ['神经酰胺'], years: 5 }, undefined, async url => {
    assert.equal(url.hostname, 'www.ebi.ac.uk');
    assert.match(url.searchParams.get('query'), /IN_PMC:Y/);
    return {
      ok: true,
      json: async () => ({
        resultList: {
          result: [{
            id: '42634871', pmid: '42634871', pmcid: 'PMC13818581', isOpenAccess: 'Y',
            title: 'Ceramide barrier recovery', abstractText: 'Ceramide improved barrier recovery.',
            firstPublicationDate: '2026-01-10', pubTypeList: { pubType: ['Journal Article'] },
          }],
        },
      }),
    };
  });
  assert.equal(pmcRows.length, 1);
  assert.equal(pmcRows[0].pmcid, 'PMC13818581');
  assert.equal(pmcRows[0].url, 'https://pmc.ncbi.nlm.nih.gov/articles/PMC13818581/');

  const bioRows = await bioRxiv({ terms: ['角质形成细胞'], years: 5 }, undefined, async url => {
    assert.match(url.searchParams.get('query'), /SRC:PPR AND PUBLISHER:"bioRxiv"/);
    return {
      ok: true,
      json: async () => ({
        resultList: {
          result: [{
            id: 'PPR1392345', source: 'PPR', doi: '10.64898/2026.12.11.771884',
            bookOrReportDetails: { publisher: 'bioRxiv' },
            title: 'Keratinocyte metabolism', abstractText: 'Keratinocyte findings in culture.',
            firstPublicationDate: '2026-12-14', pubTypeList: { pubType: ['Preprint'] },
          }],
        },
      }),
    };
  });
  assert.equal(bioRows.length, 1);
  assert.equal(bioRows[0].preprint, true);
  assert.equal(bioRows[0].url, 'https://doi.org/10.64898/2026.12.11.771884');
  assert.match(evidence(bioRows[0]), /预印本/);

  const year = new Date().getUTCFullYear();
  const arxivXml = `<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
      <entry>
        <id>http://arxiv.org/abs/2610.29703v1</id>
        <title>Diffusion in model skin barrier</title>
        <summary>Local diffusivity in a skin barrier model.</summary>
        <published>${year}-10-21T13:16:33Z</published>
        <arxiv:doi>10.1000/arxiv.test</arxiv:doi>
      </entry>
    </feed>`;
  const arxivRows = await arxivSearch({ terms: ['屏障'], years: 5 }, undefined, async url => {
    assert.equal(url.hostname, 'export.arxiv.org');
    return { ok: true, text: async () => arxivXml };
  });
  assert.equal(arxivRows.length, 1);
  assert.equal(arxivRows[0].id, 'arXiv:2610.29703v1');
  assert.equal(arxivRows[0].url, 'https://arxiv.org/abs/2610.29703v1');
  assert.equal(arxivRows[0].preprint, true);
  assert.match(evidence(arxivRows[0]), /预印本/);

  const r = createResearch({
    question: 'arXiv 屏障 全文',
    arxiv: async () => arxivRows,
    readPaper: async id => ({ url: 'https://arxiv.org/abs/2610.29703v1', excerpts: ['Passage for ' + id], source: 'Firecrawl Research' }),
  });
  const tool = name => r.tools.find(t => t.name === name);
  const res = JSON.parse((await tool('pubmed_search').execute('a1', { terms: ['屏障'], source: 'arXiv' })).content[0].text);
  assert.equal(res.results[0].cite, '[P1]');
  const fig = JSON.parse((await tool('article_figures').execute('a2', { number: 1 })).content[0].text);
  assert.deepEqual(fig.excerpts, ['Passage for arxiv:2610.29703']);
});
import {traceRequest,recordStep} from '../src/performance.mjs';
import {openSession} from '../src/agent.mjs';
test('stable Pi session key with independent sessions and numeric telemetry',async()=>{
 const key=crypto.randomUUID();
 for(let i=0;i<2;i++){
 const session=await openSession([],undefined,key);
 try{assert.equal(session.sessionId,key)}finally{session.dispose()}
 }
 let row;
 await traceRequest(false,x=>row=x,async()=>recordStep({input:5,cacheRead:4,cacheWrite:1},12,true));
 assert.equal(row.steps[0].read,4);
});
test('public protein, citation followup and fixed excerpt question',async()=>{
 const r=createResearch({question:'FLG 全文',protein:async symbol=>({gene:symbol,url:'https://www.uniprot.org/uniprotkb/P20930/entry',title:'Filaggrin'}),
 search:async()=>[{id:'55',title:'Seed'}],researchPapers:async(q,o)=>[{id:'56',title:o.seed}],readPaper:async(id,q)=>({excerpts:[q]})});
 const call=async(name,p)=>JSON.parse((await r.tools.find(t=>t.name===name).execute('',p)).content[0].text);
 await call('pubmed_search',{terms:['皮肤']});
 assert.equal((await call('science_lookup',{mode:'protein',term:'FLG'})).gene,'FLG');
 assert.equal((await call('science_lookup',{mode:'references',number:1})).results[0].title,'pmid:55');
 assert.doesNotMatch((await call('article_figures',{number:1})).excerpts[0],/FLG/);
});
