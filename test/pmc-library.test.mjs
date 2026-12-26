import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parsePmcXml,openPmcLibrary,importPmcArticles,searchPmc} from '../src/pmc-library.mjs';
const xml=`<pmc-articleset><article><front><journal-meta><journal-title-group><journal-title>Test Journal</journal-title></journal-title-group></journal-meta><article-meta><article-id pub-id-type="pmcid">PMC12345</article-id><article-id pub-id-type="pmid">9876</article-id><article-id pub-id-type="doi">10.1234/test</article-id><title-group><article-title>Skin test article</article-title></title-group><pub-date><year>2024</year></pub-date><permissions><license xlink:href="https://example.org/license"><license-p>Test license</license-p></license></permissions><abstract><p>Atopic dermatitis is discussed in this synthetic abstract for testing retrieval.</p></abstract></article-meta></front><body><sec><title>Results</title><p>Skin barrier treatment was assessed in this synthetic test paragraph.</p></sec></body></article></pmc-articleset>`;
test('PMC parsing, idempotent import and retrieval',()=>{
  const rows=parsePmcXml(xml,'fixture');
  assert.equal(rows.length,1);
  assert.equal(rows[0].pmcid,'PMC12345');
  assert.equal(rows[0].licenseUrl,'https://example.org/license');
  assert.ok(rows[0].passages.length>=2);
  const dir=mkdtempSync(join(tmpdir(),'pmc-test-')), path=join(dir,'index.sqlite');
  try {
    const db=openPmcLibrary(path);
    importPmcArticles(db,rows);
    importPmcArticles(db,rows);
    assert.equal(db.prepare('SELECT count(*) n FROM articles').get().n,1);
    assert.equal(db.prepare('SELECT count(*) n FROM passages').get().n,rows[0].passages.length);
    db.close();
    const hits=searchPmc('dermatitis',8,path);
    assert.equal(hits.length,1);
    assert.equal(hits[0].pmcid,'PMC12345');
    assert.equal(hits[0].licenseUrl,'https://example.org/license');
    assert.match(hits[0].text,/dermatitis/);
    assert.deepEqual(searchPmc('!@#',8,path),[]);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test('rejects non-article XML',()=>assert.throws(()=>parsePmcXml('<bad/>')));
test('historical OCR fallback is labeled and bounded', () => {
  const doc = (body) => `<pmc-articleset><article><front><article-meta><article-id pub-id-type="pmcid">PMC987654</article-id><title-group><article-title>Historical skin paper</article-title></title-group></article-meta></front><body>${body}</body></article></pmc-articleset>`;
  const rows = parsePmcXml(doc(`<preformat preformat-type="pmc-ocr-text">${'x'.repeat(1801)}</preformat>`), 'fixture');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].passages.length, 2);
  assert.match(rows[0].passages[0].section, /Historical OCR.*unverified.*not treatment guidance/i);
  assert.equal(rows[0].passages[0].text.length, 1800);
  assert.equal(rows[0].passages[1].text.length, 1);
  const normal = parsePmcXml(doc('<p>Normal paragraph</p><preformat preformat-type="pmc-ocr-text">Duplicate OCR</preformat>'), 'fixture');
  assert.equal(normal[0].passages.length, 1);
  assert.equal(normal[0].passages[0].text, 'Normal paragraph');
  assert.equal(parsePmcXml(doc('<preformat>Not identified as OCR</preformat>'), 'fixture').length, 0);
  const withAbstract = parsePmcXml(doc('<preformat preformat-type="pmc-ocr-text">Historical text</preformat>').replace('</article-meta>', '<abstract><p>Brief summary</p></abstract></article-meta>'), 'fixture');
  assert.equal(withAbstract[0].passages.length, 2);
  assert.match(withAbstract[0].passages[1].section, /Historical OCR/);
});
test('catalog aliases return stored passages', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pmc-alias-')), path = join(dir, 'index.sqlite');
  try {
    const db = openPmcLibrary(path);
    const rows = parsePmcXml(xml.replace('PMC12345', 'PMC12023719'), 'fixture');
    importPmcArticles(db, rows);
    db.close();
    for (const query of ['功效性护肤品在痤疮中的应用国际专家共识', 'PMC12023719', '10.1111/jdv.20145']) {
      const hits = searchPmc(query, 1, path);
      assert.equal(hits.length, 1);
      assert.equal(hits[0].pmcid, 'PMC12023719');
      assert.equal(hits[0].text, rows[0].passages[0].text);
      assert.equal(hits[0].licenseUrl, 'https://example.org/license');
    }
    assert.equal(searchPmc('dermatitis', 8, path)[0].pmcid, 'PMC12023719');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
