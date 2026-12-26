import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {home} from './bridge.mjs';
import {methodHints} from './methods.mjs';
import {pmcHits} from './pmc-search.mjs';
import {pmcFile} from './pmc-index.mjs';
export const foundationFile=join(home,'foundation.sqlite');
import {existsSync} from 'node:fs';
function cachedFigure(url){
 const m=/^https:\/\/pmc\.ncbi\.nlm\.nih\.gov\/articles\/(PMC\d+)\/figure\/([\w.-]+)\/$/.exec(url);
 return !!m&&existsSync(new URL('../output/science-images/'+m[1]+'-'+m[2]+'.jpg',import.meta.url))
}
const groups=['香精|香料|fragrance|fragrances','香料过敏|fragrance allergy|fragrance allergens','精油|essential oils','乳液|乳化|emulsions|emulsion','胶体|colloids','表面活性剂|surfactants','皮肤镜|dermoscopy|dermoscopic','共聚焦|confocal','超声|ultrasound','显微镜|显微|microscopy|micrographs','皮肤测量|skin measurements','蛋白质|proteins|protein','脂质|lipids','细胞信号|cell signaling|cell communication','代谢|metabolism','酶|enzymes|enzyme','糖化|glycation','皮肤生理|skin physiology','临床试验|clinical trials','回归分析|linear regression','置信区间|confidence intervals','假设检验|hypothesis testing','药代动力学|药动学|pharmacokinetics','皮炎|dermatitis','瘙痒|pruritus','黄褐斑|melasma','玫瑰痤疮|rosacea','皮肤结构|skin structure|layers of the skin','细胞膜|plasma membrane|cell membrane','结缔组织|connective tissue','上皮组织|epithelial tissue','黑素细胞|melanocytes|melanocyte','敏感肌|敏感性皮肤|sensitive skin','烟酰胺|niacinamide','防晒霜|sunscreens','皮肤微生态|skin microbiome','角质细胞|corneocytes','成纤维细胞|fibroblasts|fibroblast','胶原纤维|collagen fibers','皮肤屏障|屏障|skin barrier|epidermal barrier','丝聚蛋白|聚丝蛋白|flg|filaggrin','神经酰胺|ceramide|ceramides','角质层|stratum corneum','保湿|补水|skin hydration|moisturizer|moisturizers','防晒|sunscreen|sunscreens|photoprotection','光老化|photoaging|photoageing','抗衰|皮肤老化|skin aging|skin ageing','皮肤弹性|弹性|skin elasticity','渗透|经皮渗透|skin penetration|permeation','皮肤成像|成像|skin imaging|dermoscopy','经皮水分流失|经表皮水分流失|tewl|transepidermal water loss','胶原蛋白|胶原|collagen','拉曼|raman','痤疮|粉刺|acne','皮脂|sebum','红斑|erythema','黑色素|melanin','透明质酸|玻尿酸|hyaluronic acid','皮肤|skin','角质形成细胞|keratinocyte|keratinocytes','图注|figure','临床|clinical','随机对照|randomized','表皮|epidermis','真皮|dermis'].map(s=>s.split('|'));
// Direct commands skip the planning model. Reuse search synonyms for specific subjects.
export function directFigureQuery(brief){
 const text=brief.toLowerCase();
 const terms=groups.flat().filter(t=>!['皮肤','skin','弹性','临床','clinical','图注','figure','成像','显微','屏障','保湿','补水','渗透'].includes(t)
  && (/^[a-z]/.test(t)?(' '+text.replace(/[^a-z0-9]+/g,' ')+' ').includes(' '+t+' '):text.includes(t)));
 return terms.sort((a,b)=>b.length-a.length)[0];
}
export function alternatives(q){
 return [...new Set(q.trim().toLowerCase().split(/\s+/).flatMap(t=>groups.find(g=>g.includes(t))||[]))].filter(x=>x!==q.toLowerCase()).slice(0,5)
}
const words=s=>(s.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]|[a-z0-9]+/gu)||[]).join(' ');
export function expression(q){
 const parts=q.trim().toLowerCase().split(/\s+/).slice(0,6);
 return parts.map(t=>[...new Set((groups.find(g=>g.includes(t))||[t]).map(words).filter(Boolean))])
 .filter(g=>g.length).map(g=>'('+g.map(w=>'"'+w+'"').join(' OR ')+')').join(' AND ');
}
// BM25 scores are not comparable across SQLite indexes. Combine within-index
// position and matched terms, then deduplicate before limiting the context.
export function mergeHits(query,original,candidates){
 const terms=query.trim().toLowerCase().split(/\s+/).slice(0,6).map(t=>
  (groups.find(g=>g.includes(t))||[t]).map(words).filter(Boolean));
 const rank=(hit,i)=>{
  const title=' '+words(hit.title)+' ',body=' '+words(hit.text)+' ';
  const contains=(s,group)=>group.some(t=>s.includes(' '+t+' '));
  let score=2/(i+2);
  for(const g of terms){
   if(contains(title,g))score+=1.25;
   if(contains(body,g))score+=1;
  }
  if(/^Abstract(?:$| · )/.test(hit.chapter))score-=0.35;
  if(/^Historical OCR/.test(hit.chapter))score-=3;
  return {hit,score};
 };
 const ids=new Set(),dois=new Set(),out=[];
 const sorted=[...original.map(rank),...candidates.map(rank)].sort((a,b)=>b.score-a.score);
 for(const {hit} of sorted){
  const doi=hit.doi?.trim().toLowerCase();
  if(ids.has(hit.id)||(doi&&dois.has(doi)))continue;
  ids.add(hit.id);if(doi)dois.add(doi);
  out.push(hit);
  if(out.length===3)break;
 }
 return out;
}

export function foundation(file=foundationFile,write=false,pmcPath=file===foundationFile&&!write?pmcFile:null){
 const db=new DatabaseSync(file,{readOnly:!write});
 if(write)db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY,hash TEXT UNIQUE,meta TEXT); CREATE VIRTUAL TABLE IF NOT EXISTS bits USING fts5(id UNINDEXED,n UNINDEXED,title,heading,body,raw UNINDEXED);");
 const relevant=t=>!/· Preface$|dietary limonene|glove resistance|marfan syn|in the central nervous system|insect repellent|food preservation|plant disease|fish fillet|meat quality|edible coating|glioma treatment|insecticidal delivery|schizophrenia|in wheat|pâtés|in textiles|wastewater|food packaging|canine|dog skin|bovine|retracted article|alzheimer|ulcerative colitis|masld|in pets|glioblastoma|amphibian|tactile e-skin|selenium yeast|fish skin|porcine meat|broiler|poultry/i.test(t);
 const display=x=>({...x,title:x.title.replace(/(?:&lt;|<)\/?(?:i|b|sup|sub)(?:&gt;|>)/gi,'').replaceAll('&amp;','&')});
 const list=()=>db.prepare('SELECT meta FROM docs').all().map(x=>JSON.parse(x.meta)).filter(x=>relevant(x.title)).map(display);
 function put(meta,hash,blocks){
  if(!blocks.length||!meta.id||!hash)throw Error('empty');
  const prior=db.prepare('SELECT id FROM docs WHERE hash=?').get(hash);
  if(prior&&prior.id!==meta.id)throw Error('duplicate');
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare('DELETE FROM bits WHERE id=?').run(meta.id);
   db.prepare('INSERT OR REPLACE INTO docs VALUES(?,?,?)').run(meta.id,hash,JSON.stringify({...meta,count:blocks.length}));
   const insert=db.prepare('INSERT INTO bits VALUES(?,?,?,?,?,?)');
   blocks.forEach((b,n)=>insert.run(meta.id,n,words([meta.title,meta.doi,meta.id].join(' ')),words(b.chapter),words(b.text),JSON.stringify(b)));
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function search(q,expand=false,scope="all"){
  const match=expression(q);if(!match)return [];
  const filter=scope==='textbook'?" AND id GLOB 'OS-*'":scope==='review'?" AND id IN (SELECT id FROM docs WHERE json_extract(meta,'$.review')=1)":(scope==='figure'||scope==='image')?" AND json_extract(raw,'$.figure') IS NOT NULL":"";
  const rows=db.prepare('SELECT rowid,id,n,raw FROM bits WHERE bits MATCH ?'+filter+' ORDER BY bm25(bits,0,0,1,4,2,0) LIMIT 30').all(match);
  const hits=[],seen=new Set();
  for(const r of rows){
   if(seen.has(r.id))continue;
   const b=JSON.parse(r.raw);
   if(scope==='image'&&!cachedFigure(b.figure))continue;
   if(scope==='image')b.localImage=true;
   seen.add(r.id);
   const meta=JSON.parse(db.prepare('SELECT meta FROM docs WHERE id=?').get(r.id).meta);
   if(!relevant(meta.title))continue;
   const adjacent=expand?db.prepare('SELECT raw FROM bits WHERE rowid BETWEEN ? AND ? AND id=? AND n<>? ORDER BY n').all(r.rowid-1,r.rowid+1,r.id,r.n).map(x=>JSON.parse(x.raw)):undefined;
   hits.push({...display(meta),...b,adjacent,status:'正文摘录，未人工核实'});
   if(hits.length===8)break
  }
  let candidates=[];
  try{candidates=pmcHits(pmcPath,q,match,scope,expand)}
  catch{ /* A missing or locked secondary index should not disable the original library. */ }
  candidates=candidates.filter(hit=>{
   if(!relevant(hit.title))return false;
   if(scope==='image'){
    if(!cachedFigure(hit.figure))return false;
    hit.localImage=true;
   }
   return true;
  });
  return mergeHits(q,hits,candidates).map(hit=>{
   if(/mouse|murine|mice|rat model|zebrafish|in vivo in rats/i.test(hit.title))hit.warning='动物研究，不可直接推断人体效果';
   else if(/in vitro|ex vivo|reconstructed human|cell culture|cultured human/i.test(hit.title))hit.warning='标题提示离体或模型研究，需核对是否有人体数据';
   hit.methods=methodHints(q+' '+hit.chapter+' '+hit.text).slice(0,2).map(x=>x.方法);
   return hit;
  })
 }
 return {list,put,search,known:(id,hash)=>!!db.prepare('SELECT 1 FROM docs WHERE id=? AND hash=?').get(id,hash),close:()=>db.close()}
}
