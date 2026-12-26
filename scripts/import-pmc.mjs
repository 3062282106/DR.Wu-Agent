import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {openPmcLibrary, parsePmcXml, importPmcArticles} from '../src/pmc-library.mjs';
const files = process.argv.slice(2);
if (!files.length) throw new Error('Usage: node scripts/import-pmc.mjs file.xml [file.xml ...]');
const db = openPmcLibrary();
try {
  for (const file of files) {
    const path = resolve(file);
    const rows = parsePmcXml(readFileSync(path, 'utf8'), path);
    if (!rows.length) throw new Error(`No usable articles: ${path}`);
    console.log(path, importPmcArticles(db, rows));
  }
  console.log('Total unique articles:', db.prepare('SELECT count(*) AS n FROM articles').get().n);
  console.log('Candidate index only; rights and scientific quality require review.');
} finally {
  db.close();
}
