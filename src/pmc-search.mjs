import {DatabaseSync} from 'node:sqlite';
import {existsSync} from 'node:fs';
import {openIndex} from './pmc-index.mjs';

// A catalog alias only resolves a paper ID. Quotes always come from the actual record.
export function resolvePmc(db,query){
 const q=query.trim().toLowerCase();
 if(q.includes('功效性护肤品在痤疮中的应用')||q==='10.1111/jdv.20145')return 'PMC12023719';
 if(/^pmc\d+$/.test(q))return q.toUpperCase();
 const doi=q.replace(/^(?:doi:\s*|https?:\/\/doi\.org\/)/,'');
 if(/^10\.\d{4,9}\/\S+$/.test(doi))return db.prepare('SELECT pmcid FROM articles WHERE doi=? COLLATE NOCASE').get(doi)?.pmcid||'missing';
}

const articleUrl=id=>'https://pmc.ncbi.nlm.nih.gov/articles/'+id+'/';
const isAbstract=(row,m)=>/^Abstract(?:$| · )/.test(row.section)||
 (!/^Historical OCR/.test(row.section)&&row.ordinal<m?.abstractEnd);
const block=(row,m)=>({chapter:isAbstract(row,m)&&!row.section.startsWith('Abstract')?'Abstract · '+row.section:row.section,
 page:'原文段 '+(Number(row.ordinal)+1),text:row.text.slice(0,1250)});
function exactRows(db,info,id){
 const row=info?.get(id);
 // A re-import can move SQLite rowids. Always check the article ID too.
 if(row){
  const found=db.prepare('SELECT rowid,* FROM passages WHERE rowid BETWEEN ? AND ? AND pmcid=? ORDER BY rowid LIMIT 1').all(row.first,row.last,id);
  if(found.length)return found;
 }
 return db.prepare('SELECT rowid,* FROM passages WHERE pmcid=? ORDER BY rowid LIMIT 1').all(id);
}

export function pmcHits(file,query,match,scope,expand){
 if(!file||!existsSync(file)||scope==='textbook')return [];
 const db=new DatabaseSync(file,{readOnly:true});
 let index;
 try{
  index=openIndex(file);
  const info=index?.prepare('SELECT * FROM info WHERE id=?');
  const id=resolvePmc(db,query),picture=scope==='figure'||scope==='image';
  if(id==='missing'||(picture&&!index))return [];
  let rows;
  if(picture){
   rows=id?index.prepare('SELECT * FROM pictures WHERE pmcid=? LIMIT 3').all(id):
    index.prepare('SELECT * FROM pictures WHERE pictures MATCH ? ORDER BY rank LIMIT 24').all(match);
  }else if(id)rows=exactRows(db,info,id);
  else rows=db.prepare('SELECT rowid,* FROM passages WHERE passages MATCH ? ORDER BY rank LIMIT 48').all(match);
  const select=db.prepare('SELECT pmcid,pmid,doi,title,year,licenseUrl,journal FROM articles WHERE pmcid=?');
  const adjacent=expand&&!picture?db.prepare('SELECT * FROM passages WHERE rowid BETWEEN ? AND ? AND rowid<>? AND pmcid=? ORDER BY rowid'):null;
  const seen=new Set(),hits=[];
  for(const row of rows){
   if(seen.has(row.pmcid))continue;
   seen.add(row.pmcid);
   const m=info?.get(row.pmcid);
   if(scope==='review'&&!m?.review)continue;
   const a=select.get(row.pmcid);
   if(!a||/^(?:retracted|withdrawn|retraction[: ])/i.test(a.title))continue;
   const ocr=/^Historical OCR/.test(row.section),abstract=isAbstract(row,m);
   const hit={id:a.pmcid,pmid:a.pmid,doi:a.doi,title:a.title,year:a.year,url:articleUrl(a.pmcid),
    kind:'PMC 候选论文',review:m?.review===1,license:m?.license||a.licenseUrl||'待核对',
    status:picture?'论文图注，未读图':ocr?'历史 OCR，未核实，不用于治疗指导':abstract?'摘要片段，未核实正文':'候选正文摘录，未人工核实'};
   if(picture){
    Object.assign(hit,{chapter:'图注',page:row.label,caption:true,figure:row.figure,text:row.caption.slice(0,1250)});
   }else{
    Object.assign(hit,block(row,m));
    if(adjacent)hit.adjacent=adjacent.all(row.rowid-1,row.rowid+1,row.rowid,a.pmcid).map(r=>block(r,m));
   }
   hits.push(hit);
   if(hits.length===8)break;
  }
  return hits;
 }finally{index?.close();db.close()}
}
