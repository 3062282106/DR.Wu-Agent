import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eligibleLicense } from './acquire-books.mjs';
import { bookConfig, consolidate, openBooks } from '../src/books.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = join(root, 'local', 'acquisition');
const proxy = process.env.HTTPS_PROXY || 'http://127.0.0.1:7897';
const sourcesFile = join(work, 'sources.json');
const discoveryFile = join(work, 'discovery.json');
const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function getJson(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = spawnSync('curl.exe', ['-x', proxy, '-fsS', '--max-time', '25', '-A',
      'DRWU-Science-Library/1.0', url], { encoding: 'utf8', maxBuffer: 12 * 1024 * 1024 });
    if (result.status === 0) {
      try { return JSON.parse(result.stdout); } catch { throw new Error('返回不是 JSON'); }
    }
    if (attempt < 2) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200 * (attempt + 1));
  }
  throw new Error('公开书目接口未返回结果');
}

export function openAccessCandidate(item) {
  if (!item.title || !item.year) return null;
  const query = encodeURIComponent(`title.search:${item.title}`);
  const data = getJson(`https://api.openalex.org/works?filter=${query}&per_page=5&select=id,doi,title,publication_year,type,open_access,best_oa_location`);
  for (const work of data.results || []) {
    if (normalize(work.title) !== normalize(item.title) || String(work.publication_year || '') !== String(item.year)) continue;
    const location = work.best_oa_location;
    const license = location?.license || '';
    if (!work.open_access?.is_oa || !eligibleLicense(license) || !/^https:\/\//.test(location?.pdf_url || '')) continue;
    return { provider: 'OpenAlex', title: work.title, year: work.publication_year, doi: work.doi,
      license, officialPage: location.landing_page_url, fullTextUrl: location.pdf_url, format: 'pdf', type: work.type };
  }
  return null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = openBooks(bookConfig());
  let catalog;
  try { catalog = consolidate(index.snapshot().rows); } finally { index.close(); }
  const sources = existsSync(sourcesFile) ? JSON.parse(readFileSync(sourcesFile, 'utf8')) : [];
  const prior = existsSync(discoveryFile) ? JSON.parse(readFileSync(discoveryFile, 'utf8')) : {};
  const refresh = process.argv.includes('--refresh');
  for (const item of catalog) {
    if (!refresh && prior[item.id]?.checkedAt) continue;
    try {
      const candidate = openAccessCandidate(item);
      prior[item.id] = candidate ? { ...candidate, checkedAt: new Date().toISOString() } : { status: 'no_auto_candidate', checkedAt: new Date().toISOString() };
      let source = sources.find(entry => entry.id === item.id);
      if (!source) {
        source = { index: catalog.indexOf(item), id: item.id, title: item.title, kind: item.kind,
          status: 'needs_fulltext_review', internalUseOnly: true };
        sources.push(source);
      }
      if (candidate) {
        if (!['ingested', 'needs_permission', 'access_blocked'].includes(source.status)) {
          Object.assign(source, candidate, { status: 'discovered', approved: true, officialPage: candidate.officialPage,
            license: `${candidate.license}（OpenAlex 元数据，需与原文再核对）`, rightsEvidenceUrl: `https://api.openalex.org/works/${candidate.doi || ''}` });
        }
      }
    } catch (error) {
      prior[item.id] = { status: 'lookup_failed', error: error.message, checkedAt: new Date().toISOString() };
    }
  }
  const temporary = `${discoveryFile}.tmp`;
  writeFileSync(temporary, JSON.stringify(prior, null, 2), 'utf8');
  renameSync(temporary, discoveryFile);
  writeFileSync(`${sourcesFile}.tmp`, JSON.stringify(sources, null, 2), 'utf8');
  renameSync(`${sourcesFile}.tmp`, sourcesFile);
  const counts = Object.values(prior).reduce((all, value) => {
    all[value.status || 'candidate'] = (all[value.status || 'candidate'] || 0) + 1;
    return all;
  }, {});
  console.log(JSON.stringify(counts, null, 2));
}
