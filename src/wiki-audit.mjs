import {join} from 'node:path';
import fs from 'node:fs';
import {wikiDir,readWiki} from './wiki.mjs';
import {save,digest} from './wiki-build.mjs';
import {publicationNotice} from './notices.mjs';
export function delta(next,old){
 const diff=(a,b)=>a.filter(k=>!b.includes(k));
 return {added:old?diff(next.ids,old.ids):[],removed:old?diff(old.ids,next.ids):[],
  compared:!!old,changed:!!old&&digest(next.comparison??null)!==digest(old.comparison??null),
  flagsChanged:!!old&&digest(next.flags??[])!==digest(old.flags??[])};
}
export function audit(sets,dir=wikiDir){
 const file=join(dir,'audit.json');
 const old=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{};
 const next={},report=['# 科学专题核对清单','','候选为主题匹配，未必能支持结论。仅比较上次核对以来的变化。首次运行建立基线。'];
 const updates=[];
 for(const s of sets){
  const id=s.topic.id,p=readWiki(dir).find(x=>x.topic.id===id);
  const refs=p?.refs||[],comparison=p?.analysis.comparison;
  const flags=refs.flatMap(r=>{
   const n=publicationNotice(r);
   return n?[{id:r.id,status:n.status,notices:n.notices}]:[];
  });
  const row=next[id]={ids:s.candidates,flags,comparison,revision:p?.revision,expected:s.revision};
  const d=delta(row,old[id]);
  if(d.changed||d.flagsChanged||d.added.length||d.removed.length||old[id]?.revision!==row.revision){
   updates.push({id,...d,flags,comparison,prior:old[id]?.comparison});
  }
  const links=ids=>ids.slice(0,10).map(x=>'['+x+'](https://pmc.ncbi.nlm.nih.gov/articles/'+x+'/)').join(' · ');
  report.push('','## '+s.topic.title+' · '+(comparison?.kind||'待整理'),
   '匹配 '+row.ids.length+' 篇，选读 '+refs.length+' 篇。'+(row.revision!==row.expected?'选读证据待更新。':'')+
   (d.compared?'新增 '+d.added.length+'，移出 '+d.removed.length+'。':'首次核对。'),
   ...(d.added.length?['新增候选 '+links(d.added)]:[]),
   ...flags.map(f=>'需复核 '+links([f.id])+' · '+f.status+' '+f.notices.filter(n=>n.source==='MED'&&/^\d+$/.test(n.id)).map(n=>'[通知](https://pubmed.ncbi.nlm.nih.gov/'+n.id+'/)').join(' ')),
   ...(d.changed?['上次比较 '+(old[id].comparison?.text||'无')]:[]),
   comparison?.text||'',links((comparison?.refs||[]).map(n=>refs[n-1].id)),p?.analysis.gap||'');
 }
 if(updates.length)fs.appendFileSync(join(dir,'audit-history.jsonl'),JSON.stringify({at:new Date(),updates})+'\n');
 save(file,JSON.stringify(next));
 save(join(dir,'review.md'),report.join('\n\n'));
 return {changes:updates.length,topics:sets.length,flagged:Object.values(next).filter(x=>x.flags.length).length};
}
