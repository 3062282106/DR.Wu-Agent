import {setPriority,constants} from 'node:os';
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {foundationFile} from '../src/foundation.mjs';
import {openPmcLibrary,parsePmcXml,importPmcArticles} from '../src/pmc-library.mjs';
import {paperAssets} from '../src/pmc-assets.mjs';
try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const limit=Number(process.argv[2]||300);
if(!Number.isInteger(limit)||limit<1||limit>5000)throw Error('invalid batch limit');
const dir=resolve('local/pmc-open');
fs.mkdirSync(dir,{recursive:true});
const topics=(process.argv.slice(3).length?process.argv.slice(3):
 ('skin barrier|epidermal barrier|stratum corneum|ceramides|filaggrin|transepidermal water loss|skin hydration|skin aging|photoaging|photoprotection|sunscreens|skin pigmentation|melasma|hyperpigmentation|melanogenesis|rosacea|acne vulgaris|sebum|sensitive skin|skin microbiome|contact dermatitis|atopic dermatitis|niacinamide|retinol|retinoids|vitamin C|moisturizers|skin elasticity|skin wrinkles|chemical peels|skin lipids|skin physiology|ultraviolet radiation|skin imaging|dermoscopy|confocal microscopy|skin ultrasound|optical coherence tomography|Raman spectroscopy|skin penetration|topical delivery|skin irritation|cosmetic products|extracellular matrix|skin models|hyaluronic acid|keratinocytes|dermal fibroblasts|skin collagen|epidermal differentiation|spatial transcriptomics|skin inflammation|sebaceous glands|skin thickness|emollients|cutaneous absorption|oxidative stress|skin pH|antioxidants|human skin|epidermis|topical formulations|dermatology clinical trials|skin biomechanics|skin glycation|salicylic acid|fragrance allergy').split('|'));
const db=openPmcLibrary(),old=new DatabaseSync(foundationFile,{readOnly:true});
const ids=new Set(),dois=new Set();
function remember(id,doi){ids.add(id);if(doi)dois.add(doi.trim().toLowerCase())}
for(const {pmcid,doi} of db.prepare('SELECT pmcid,doi FROM articles').all())remember(pmcid,doi);
for(const {meta} of old.prepare('SELECT meta FROM docs').all()){const m=JSON.parse(meta);remember(m.id,m.doi)}
old.close();
let cooldown=0;
async function get(url,max){
 for(let tryNo=0;tryNo<2;tryNo++){
  if(Date.now()<cooldown)await wait(cooldown-Date.now());
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(16000),redirect:'error'});
   if(!r.ok){
    await r.body?.cancel();
    if(r.status===429||r.status===503){cooldown=Date.now()+Math.max(4000,(Number(r.headers.get('retry-after'))||0)*1000);continue}
    return '';
   }
   const chunks=[];let size=0;
   for await(const chunk of r.body){if((size+=chunk.length)>max)return '';chunks.push(chunk)}
   return Buffer.concat(chunks).toString('utf8');
  }catch{await wait(800)}
 }
 return '';
}
const lists=[],pending=[...topics];
let failures=0;
async function discover(){
 while(pending.length){
  const t=pending.shift();
  if(!/^[a-z0-9 -]{2,70}$/i.test(t))throw Error('invalid public topic');
  const url=new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
  url.search=new URLSearchParams({query:'TITLE_ABS:"'+t+'" AND (TITLE:skin OR TITLE:epidermal OR TITLE:dermal OR TITLE:acne OR TITLE:rosacea OR TITLE:cutaneous OR TITLE:melasma OR TITLE:dermatitis OR TITLE:photoaging OR TITLE:dermoscopy OR TITLE:sunscreen) AND OPEN_ACCESS:Y AND LICENSE:"cc by" AND HAS_ABSTRACT:Y AND SRC:MED NOT PUB_TYPE:"Retracted Publication"',format:'json',resultType:'core',pageSize:100});
  try{
   const data=JSON.parse(await get(url,6000000));
   const rows=data.resultList.result.filter(p=>/^PMC\d+$/.test(p.pmcid)&&p.doi&&p.license==='cc by'&&
    !/retract|erratum|withdraw|correction|veterinary|preprint|dog skin|fish skin|poultry|canine|bovine|electronic skin|cancer|tumor|tumour|melanoma|psoriatic arthritis|wound|protocol|burn injury|leishman|carcinoma|infection|vaccin|viral|antibacterial|pathogen|antibiotic|malignan|sarcoma|neoplasm|e-skin|case report|skin prick|food packaging|food waste|ulcer/i.test(p.title))
    .sort((a,b)=>Number(/review|trial|randomi[sz]ed|meta-analysis/i.test(b.title))-Number(/review|trial|randomi[sz]ed|meta-analysis/i.test(a.title)));
   lists.push(rows.map(p=>({id:p.pmcid,doi:p.doi.trim().toLowerCase()})));
  }catch{failures++}
  await wait(200);
 }
}
await Promise.all([discover(),discover()]);
const queue=[];
for(let i=0;i<100;i++)for(const list of lists){
 const x=list[i];if(!x||ids.has(x.id)||dois.has(x.doi))continue;
 remember(x.id,x.doi);queue.push(x);
}
console.log({topics:lists.length,failures,candidates:queue.length});
let added=0,segments=0,skipped=0;
const batch=[];
function commit(){
 if(!batch.length)return;
 const outer='<pmc-articleset>'+batch.map(x=>x.xml).join('\n')+'</pmc-articleset>';
 const file=join(dir,createHash('sha256').update(outer).digest('hex')+'.xml');
 if(!fs.existsSync(file)){fs.writeFileSync(file+'.tmp',outer);fs.renameSync(file+'.tmp',file)}
 const stats=importPmcArticles(db,batch.map(x=>({...x.row,source:file})));
 added+=stats.articles;segments+=stats.passages;batch.length=0;
 if(added%100===0)console.log({added,skipped,segments});
}
async function download(){
 while(queue.length&&added+batch.length<limit){
  const {id,doi}=queue.shift();
  const body=await get('https://pmc-oa-opendata.s3.amazonaws.com/'+id+'.1/'+id+'.1.xml',3000000);
  const xml=body.slice(body.search(/<article[\s>]/),body.lastIndexOf('</article>')+10);
  if(!xml.startsWith('<article')||!xml.includes('</body>')||!xml.includes('creativecommons.org/licenses/by/')||/retracted-article|retraction-of|<article[^>]*article-type="(?:retraction|correction|expression-of-concern)"/i.test(xml)){skipped++;continue}
  let row;
  try{
   const wrapper='<pmc-articleset>'+xml+'</pmc-articleset>';
   const [meta]=paperAssets(wrapper);
   if(meta?.id!==id||!meta.license||meta.doi.toLowerCase()!==doi){skipped++;continue}
   [row]=parsePmcXml(wrapper);
   if(row?.pmcid!==id||row.passages.filter(p=>!/^Abstract|^Historical OCR/.test(p.section)).reduce((n,p)=>n+p.text.length,0)<2000){skipped++;continue}
  }catch{skipped++;continue}
  if(added+batch.length>=limit)return;
  batch.push({xml,row});if(batch.length>=25)commit();
 }
}
try{await Promise.all(Array.from({length:5},download));commit();console.log({added,segments,skipped})}
finally{db.close()}
