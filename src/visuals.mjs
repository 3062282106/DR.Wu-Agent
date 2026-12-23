import {localJson as readCases} from './config.mjs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {home} from './bridge.mjs';
const bigrams=s=>new Set(Array.from(s.replace(/帮我|给我|图片|设计|素材|选题|创意|展示|方案|画面|进行|一个|两个|这个|几个|看看|提供|相关|可视化|参考|拍摄|分析|测试|实验|仪器|检测/g,' ').toLowerCase().matchAll(/(?=([\p{L}\p{N}]{2}))/gu),m=>m[1]));
// Normalize common equivalents for retrieval. Pi weighs analogous mechanisms in context.
const features=text=>bigrams(text.normalize('NFKC')
 .replace(/光泽度?|亮泽|反射光|反光/g,'高光').replace(/光带|灯带|条形灯/g,'条灯')
 .replace(/粗糙度?|凹凸|起伏/g,'纹理').replace(/润湿|洇开|摊开/g,'铺展')
 .replace(/液滴|水珠/g,'水滴').replace(/特写|放大镜头/g,'微距'));
export function similarIdea(a,b){
 const similarity=k=>{
  const x=features(String(a[k]||'')),y=features(String(b[k]||''));
  if(!x.size||!y.size)return 0;
  return 2*[...x].filter(g=>y.has(g)).length/(x.size+y.size);
 };
 return similarity('可见现象')>=.7&&similarity('拍摄方法')>=.72&&(!a.适用产品||!b.适用产品||a.适用产品===b.适用产品);
}
export function ideaIndex(){
 let prior=new Map();
 return function rank(query,items,limit=32){
  const keys=features(query),next=new Map();
  const pool=items.map(x=>{
   const cols=[x.使用状态,x.创意标题,x.功效主题,x.可见现象,x.拍摄方法,x.适用产品].map(t=>String(t||''));
   const id=JSON.stringify(cols.slice(1));
   const grams=prior.get(id)||features(cols.slice(1).join(' '));
   next.set(id,grams);
   const hits=[...keys].filter(k=>grams.has(k)).length;
   return {cols,score:hits/Math.sqrt(grams.size||1)+(x.使用状态==='已使用'?.15:0)};
  });
  prior=next;
  return pool.sort((a,b)=>b.score-a.score).slice(0,limit).map(({cols})=>cols.slice(0,5).map((s,i)=>s.slice(0,[12,60,25,50,60][i])));
 };
}
export const rankIdeas=ideaIndex();
export async function references(query,docs,dir=join(home,'visuals')){
 const keys=features(query);
 if(!keys.size)return [];
 const cases=dir===join(home,'visuals')?readCases('method-cases',[]):[];
 const hits=await Promise.all(docs.map(async({source,revision})=>{
  if(!/^[a-z0-9_-]+$/i.test(source.id)||!revision)return [];
  try{
   const index=JSON.parse(await readFile(join(dir,source.id+'.json'),'utf8'));
   if(index.url!==source.url||index.revision!==revision)return [];
   const checked=cases.filter(c=>c.source===source.id&&c.revision===revision)
    .map(c=>({...c,score:[...features(c.caption)].filter(k=>keys.has(k)).length*3,key:index.items[c.position-1]?.key}));
   return checked.concat(index.items.map((x,i)=>{
    if(!x.view&&(x.screened||/文件夹|论坛|会议现场|活动现场|目录截图|聊天记录|二维码/.test(x.alt)))return {score:0};
    if(/柱状图|折线图|饼图|统计图/.test(x.view)&&!/实拍|微距|特写|照片|显微|图表|数据图/.test(query+' '+x.view))return {score:0};
    const words=features([x.alt,x.view,x.heading,...(x.methods||[])].filter(Boolean).join(" "));
    const score=[...keys].filter(k=>words.has(k)).length*(x.view?1.35:1);
    return {score,source:source.id,position:i+1,caption:(x.view?(x.viewSource==='preview'?'预览图构图记录 ':'原图构图记录 ')+x.view:'仅图片说明 '+(x.alt||x.heading||'')).replace(/https?:\/\/\S+|\d+(?:\.\d+)?%?/g,'…').slice(0,108),key:x.key};
   }));
  }catch{return []}
 }));
 const out=[];
 for(const x of hits.flat().filter(x=>x.score>0).sort((a,b)=>b.score-a.score)){
  const a=bigrams(x.caption);
  if(x.key&&out.some(y=>y.key===x.key))continue;
  if(out.some(y=>{const b=bigrams(y.caption);return [...a].filter(k=>b.has(k)).length/Math.min(a.size,b.size)>.65}))continue;
  out.push(x);
  if(out.length===3)break;
 }
 return out.map(({source,position,caption})=>({source,position,caption}));
}
export function variants(text){
 if(/(?:不用|不要|先不|别)(?:再)?(?:给我|来|出|生成|做|画)?[两二三23](?:张|版|幅)/.test(text))return 1;
 const m=text.match(/(?:给我|来|要|出|生成|做|画|生|再|共|^|\s|[，,])\s*([两二三23])(?:个版本|张|版|幅|套图)/);
 return m?('三3'.includes(m[1])?3:2):1;
}
