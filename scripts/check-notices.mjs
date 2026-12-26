import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {noticeOf,noticeFile} from '../src/notices.mjs';
import {pmcFile} from '../src/pmc-index.mjs';
const data=fs.existsSync(noticeFile)?JSON.parse(fs.readFileSync(noticeFile)):{};
const published=new URL('../local/wiki/published.json',import.meta.url);
const ids=new Set(fs.existsSync(published)?JSON.parse(fs.readFileSync(published)).pages.flatMap(p=>p.refs.map(r=>r.id)):[]);
const alt=new Map();
if(!process.argv.includes('--wiki-only')){
 for(const [file,sql] of [[pmcFile,'select pmcid id,pmid,doi from articles'],[join(process.env.LOCALAPPDATA,'DWScienceBot','foundation.sqlite'),"select id from docs where id like 'PMC%'"]]){
  const db=new DatabaseSync(file,{readOnly:true});
  for(const {id,pmid,doi} of db.prepare(sql).all())if(/^PMC\d+$/.test(id)){
   ids.add(id);
   if(pmid||doi)alt.set(id,{pmid,doi:doi?.toLowerCase()});
  }
  db.close();
 }
}
const due=[...ids].filter(id=>process.argv.includes('--force')||!(Date.now()-Date.parse(data[id]?.checked)<7*86400000));
const tmp=new URL('../local/publication-status.pending',import.meta.url);
let checked=0,failures=0;
async function batch(list,fallback=false){
 const url=new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
 const query=list.map(id=>{
  const v=alt.get(id);
  if(!fallback)return 'PMCID:'+id;
  if(/^\d+$/.test(v.pmid))return '(SRC:MED AND EXT_ID:'+v.pmid+')';
  if(/^10\.[\w.\/-]+$/.test(v.doi))return 'DOI:"'+v.doi+'"';
  return 'PMCID:'+id;
 }).join(' OR ');
 url.search=new URLSearchParams({query,resultType:'core',format:'json',pageSize:'150'});
 for(let attempt=0;attempt<3;attempt++){
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(25000)});
   if(!r.ok)throw Error('http_'+r.status);
   const rows=(await r.json()).resultList.result;
   const found=new Set();
   for(const row of rows){
    const id=row.pmcid||(fallback&&list.find(k=>{
     const v=alt.get(k);
     return v.doi&&v.doi===row.doi?.toLowerCase()&&(!v.pmid||v.pmid===row.pmid);
    }));
    if(!list.includes(id)||found.has(id))continue;
    found.add(id);
    const next={checked:new Date().toISOString(),pmid:row.pmid,doi:row.doi,...noticeOf(row)};
    const prior=data[id];
    if(prior&&prior.status!==next.status)fs.appendFileSync(new URL('../local/notice-history.jsonl',import.meta.url),JSON.stringify({id,prior,next})+'\n');
    data[id]=next;
   }
   checked+=found.size;
   fs.writeFileSync(tmp,JSON.stringify(data));fs.renameSync(tmp,noticeFile);
   return;
  }catch(e){if(attempt===2){failures++;console.warn('unavailable',list.length,e.message.slice(0,35));return}await wait(1500*(attempt+1))}
 }
}
for(let i=0;i<due.length;i+=65){
 await batch(due.slice(i,i+65));
 if(i%650===0)console.log(checked,'/',due.length);
 await wait(450);
}
const missing=due.filter(id=>!data[id]&&alt.has(id));
for(let i=0;i<missing.length;i+=25){await batch(missing.slice(i,i+25),true);await wait(450)}
console.log({total:ids.size,due:due.length,checked,unknown:[...ids].filter(id=>!data[id]).length,flags:Object.values(data).filter(x=>x.status).length});
if(failures)process.exitCode=1;
