import {readFileSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {publicationNotice} from './notices.mjs';
export function annotateWiki(pages,lookup=publicationNotice){
 return pages.flatMap(page=>{
  const refs=page.refs.map(r=>{
   const notice=lookup(r);
   return notice?{...r,notice,loc:r.loc+' · '+notice.status+'，'+notice.warning}:r;
  });
  if(refs.some(r=>/撤稿|关注声明/.test(r.notice?.status)))return [];
  return [{...page,refs,figures:page.figures.filter(f=>!lookup(f))}];
 });
}
export const wikiDir=fileURLToPath(new URL('../local/wiki/',import.meta.url));
export const validSlug=id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,59}$/.test(id);
export function wikiLink(dir=wikiDir){
 try{
  const entry=JSON.parse(readFileSync(join(dir,'miaoda.json'),'utf8'));
  const u=new URL(entry.htmlUrl),site=new URL(entry.site);
  if(!entry.id||u.protocol!=='https:'||u.origin!==site.origin||!u.hostname.endsWith('.feishuapp.com')||
     u.search||u.hash||u.username||u.password||!u.pathname.endsWith('.html'))return '';
  return u.href;
 }catch{return ''}
}
let cache;
export function readWiki(dir=wikiDir){
 const file=join(dir,'published.json');
 const stamp=statSync(file,{throwIfNoEntry:false})?.mtimeMs;
 if(!stamp)return [];
 if(cache?.stamp===stamp&&cache.file===file)return cache.pages;
 const {version,pages}=JSON.parse(readFileSync(file,'utf8'));
 if(version!==1||!Array.isArray(pages))throw Error('wiki_index');
 cache={file,stamp,pages};
 return pages;
}
export function wikiSearch(query,pages=readWiki()){
 const q=query.trim().toLowerCase();
 if(!q)return [];
 const ranked=annotateWiki(pages).map(p=>{
  const names=[p.topic.id,p.topic.title,...p.topic.keywords,...p.topic.aliases];
  const score=Math.max(0,...names.map(v=>{
   const s=v.toLowerCase();
   return q===s?100:s.length>1&&q.includes(s)?20+s.length:q.length>1&&s.includes(q)?10:0;
  }),p.refs.some(r=>r.id.toLowerCase()===q||r.doi.toLowerCase()===q)?90:0,
   q.length>=2&&JSON.stringify(p.analysis).toLowerCase().includes(q)?3:0);
  return {p,score};
 }).filter(x=>x.score).sort((a,b)=>b.score-a.score);
 const threshold=ranked[0]?.score>=90?90:ranked[0]?.score>=10?10:1;
 return ranked.filter(x=>x.score>=threshold).slice(0,2).map(x=>x.p);
}
export function wikiBrief(p,cite){
 const ref=new Map();
 const view=c=>({text:c.text,cites:c.refs.map(n=>{
  if(!ref.has(n))ref.set(n,cite(p.refs[n-1]));
  return ref.get(n);
 })});
 const a=p.analysis;
 return {topic:p.topic.title,date:p.updated,findings:a.findings.map(view),
  comparison:{kind:a.comparison.kind,...view(a.comparison)},gap:a.gap,
  related:p.related.map(x=>x.title),sources:[...ref].map(([n,cite])=>({cite,id:p.refs[n-1].id,locator:p.refs[n-1].loc}))};
}
