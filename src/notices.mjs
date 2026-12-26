import fs from 'node:fs';
export const noticeFile=new URL('../local/publication-status.json',import.meta.url);
export function noticeOf(row){
 const notices=(row.commentCorrectionList?.commentCorrection||[]).filter(c=>/^(?:retraction|erratum|expression of concern|update|corrected and republished) in$/i.test(c.type))
  .map(c=>({type:c.type,id:c.id,source:c.source}));
 const kinds=[...row.pubTypeList?.pubType||[],...notices.map(x=>x.type)].join(' ');
 const status=/retracted publication|retraction in/i.test(kinds)?'撤稿':/expression of concern in/i.test(kinds)?'关注声明':/erratum in|corrected and republished in/i.test(kinds)?'勘误':/update in/i.test(kinds)?'更新':null;
 return {status,notices};
}
let stamp,byKey=new Map();
export function publicationNotice(p){
 const m=fs.statSync(noticeFile,{throwIfNoEntry:false})?.mtimeMs;
 if(!m)return;
 if(m!==stamp){
  try{
   const map=new Map();
   for(const [id,v] of Object.entries(JSON.parse(fs.readFileSync(noticeFile)))){
    if(!v.status)continue;
    const entry={status:v.status,checked:v.checked,notices:v.notices,warning:/撤稿|关注声明/.test(v.status)?'暂停作为支持证据':'先核对更正内容'};
    for(const key of [id,v.pmid&&'PMID:'+v.pmid,v.doi?.toLowerCase()])if(key)map.set(key,entry);
   }
   byKey=map;stamp=m;
  }catch{/* keep last good index */}
 }
 return byKey.get(p.pmcid||p.id)||byKey.get('PMID:'+(p.pmid||p.id))||byKey.get(p.doi?.toLowerCase());
}
