// Offline enrichment only. Never re-import or overwrite the source passages.
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {setPriority,constants} from 'node:os';
import {paperAssets} from '../src/pmc-assets.mjs';
import {defaultDb} from '../src/pmc-library.mjs';
import {foundationFile} from '../src/foundation.mjs';

try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const db=new DatabaseSync(defaultDb,{readOnly:true});
const old=new DatabaseSync(foundationFile,{readOnly:true});
const existing=new Set(old.prepare('SELECT id FROM docs').all().map(x=>x.id));
old.close();
const sources=new Map();
for(const {pmcid,source} of db.prepare('SELECT pmcid,source FROM articles').all()){
 if(!sources.has(source))sources.set(source,new Set());
 sources.get(source).add(pmcid);
}
db.close();
const info=[],choices=[];
let missing=0,licensed=0;
for(const [source,ids] of sources){
 if(!/\.xml$/i.test(source)||!fs.existsSync(source)){missing+=ids.size;continue}
 const rows=paperAssets(fs.readFileSync(source,'utf8'));
 for(const {figures,...meta} of rows){
  if(!ids.delete(meta.id))continue;
  info.push(meta);
  if(meta.license)licensed++;
  if(existing.has(meta.id))continue;
  // Cover different studies before taking multiple views of a single study.
  const priority=['显微与仪器','指标与结果','机制与结构'];
  const candidates=priority.map(k=>figures.find(x=>x.type===k)).filter(Boolean);
  choices.push(...candidates.slice(0,2));
 }
 missing+=ids.size;
}
if(missing)throw Error('Missing source metadata for '+missing+' records, leaving prior index intact');
const output=new URL('../local/pmc-assets.json',import.meta.url),tmp=new URL(output.href+'.tmp');
fs.writeFileSync(tmp,JSON.stringify({info,choices}));
fs.renameSync(tmp,output);
console.log({articles:info.length,licensed,images:choices.length,studies:new Set(choices.map(x=>x.id)).size});
