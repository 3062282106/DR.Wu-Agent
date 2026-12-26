import {DatabaseSync} from 'node:sqlite';
import {existsSync, mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {pmcFile} from './pmc-index.mjs';
import {resolvePmc} from './pmc-search.mjs';
import {load} from 'cheerio';

export const defaultDb = pmcFile;
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
// Candidate index; rights and scientific quality are not reviewed.
export function parsePmcXml(xml, source = '') {
  const $ = load(xml, {xmlMode: true});
  const nodes = $('pmc-articleset > article').toArray();
  if (!nodes.length) throw new Error('No articles in PMC article set');
  return nodes.map(node => {
    const article = $(node), meta = article.children('front').children('article-meta');
    const id = type => clean(meta.children(`article-id[pub-id-type="${type}"]`).first().text());
    const number = (id('pmcid') || id('pmc') || id('pmcaid')).replace(/^PMC/i, '');
    if (!/^\d+$/.test(number)) return null;
    const pmcid = 'PMC' + number, pmid = id('pmid'), doi = id('doi');
    const title = clean(meta.find('title-group > article-title').first().text());
    if (!title) return null;
    const journal = clean(article.children('front').find('journal-meta journal-title').first().text());
    const year = clean(meta.find('pub-date > year').first().text());
    const license = meta.children('permissions').find('license').first();
    const licenseUrl = license.attr('xlink:href') || '';
    const licenseText = clean(license.text()).slice(0, 4000);
    const passages = [];
    let hasBodyParagraph = false;
    article.find('front > article-meta > abstract p, body p').each((i, p) => {
      const para = $(p);
      if (para.closest('fig, table-wrap, ref-list, supplementary-material').length) return;
      const body = clean(para.text());
      if (!body) return;
      if (para.closest('body').length) hasBodyParagraph = true;
      const headings = para.parentsUntil('body', 'sec').toArray().reverse().map(s => clean($(s).children('title').first().text())).filter(Boolean);
      const section = para.closest('abstract').length ? ['Abstract',...headings].join(' · ') : headings.join(' / ') || 'Body';
      for (let start = 0; start < body.length; start += 1800) passages.push({section, text: body.slice(start, start + 1800), ordinal: i});
    });
    if (!hasBodyParagraph) {
      article.find('body preformat[preformat-type="pmc-ocr-text"]').each((i, node) => {
        const ocr = $(node);
        if (ocr.closest('fig, table-wrap, ref-list, supplementary-material').length) return;
        const body = clean(ocr.text());
        for (let start = 0; start < body.length; start += 1800) passages.push({section: 'Historical OCR / unverified / not treatment guidance', text: body.slice(start, start + 1800), ordinal: i});
      });
    }
    return {pmcid, pmid, doi, title, journal, year, licenseUrl, licenseText, source, passages};
  }).filter(row => row && row.passages.length);
}

export function openPmcLibrary(path = defaultDb) {
  if (path !== ':memory:') mkdirSync(dirname(path), {recursive: true});
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS articles (pmcid TEXT PRIMARY KEY, pmid TEXT, doi TEXT, title TEXT, journal TEXT, year TEXT, licenseUrl TEXT, licenseText TEXT, source TEXT);
    CREATE VIRTUAL TABLE IF NOT EXISTS passages USING fts5(pmcid UNINDEXED, section, text, ordinal UNINDEXED);`);
  return db;
}

export function importPmcArticles(db, rows) {
  const put = db.prepare('INSERT OR REPLACE INTO articles VALUES (?,?,?,?,?,?,?,?,?)');
  const exists=db.prepare('SELECT 1 FROM articles WHERE pmcid=?');
  const del = db.prepare('DELETE FROM passages WHERE pmcid = ?');
  const add = db.prepare('INSERT INTO passages (pmcid, section, text, ordinal) VALUES (?,?,?,?)');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const r of rows) {
      if(exists.get(r.pmcid))del.run(r.pmcid);
      put.run(r.pmcid, r.pmid, r.doi, r.title, r.journal, r.year, r.licenseUrl, r.licenseText, r.source);
      for (const p of r.passages) add.run(r.pmcid, p.section, p.text, p.ordinal);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return {articles: rows.length, passages: rows.reduce((n, r) => n + r.passages.length, 0)};
}

export function searchPmc(query, limit = 8, path = defaultDb) {
  if (!existsSync(path)) return [];
  const tokens = (String(query || '').match(/[\p{L}\p{N}]+/gu) || []).slice(0, 12);
  if (!tokens.length) return [];
  const match = tokens.map(t => `"${t}"`).join(' OR ');
  const db = new DatabaseSync(path, {readOnly: true});
  try {
    // Catalog crosswalk: return stored source passages, not the alias as evidence.
    const catalogId = resolvePmc(db,String(query));
    if (catalogId) return db.prepare('SELECT a.*, p.section, p.text, p.ordinal FROM passages p JOIN articles a ON a.pmcid = p.pmcid WHERE a.pmcid = ? ORDER BY CAST(p.ordinal AS INTEGER) LIMIT ?').all(catalogId, Math.max(1, Math.min(20, Math.floor(Number(limit) || 8))));
    return db.prepare('SELECT a.*, p.section, p.text, p.ordinal FROM passages p JOIN articles a ON a.pmcid = p.pmcid WHERE passages MATCH ? ORDER BY bm25(passages) LIMIT ?').all(match, Math.max(1, Math.min(20, Math.floor(Number(limit) || 8))));
  } finally {
    db.close();
  }
}
