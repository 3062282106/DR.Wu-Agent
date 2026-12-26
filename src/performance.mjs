import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import {appendFileSync,statSync,renameSync} from 'node:fs';
import {join} from 'node:path';
const traces=new AsyncLocalStorage();
export function markConversationTurn(turn){
 const t=traces.getStore();
 if(t&&Number.isSafeInteger(turn)&&turn>0){
  t.conversationTurn=turn;
  t.answerStart=t.steps?.length||0;
 }
}
export function endAnswerSteps(){
 const t=traces.getStore();
 if(t?.conversationTurn)t.answerEnd=t.steps?.length||0;
}
export function followupCache(rows){
 const valid=rows.filter(r=>r.conversationTurn>=2&&r.steps?.length)
  .map(r=>r.steps.slice(r.answerStart??0,r.answerEnd)).filter(s=>s.length);
 const steps=valid.flat();
 function stats(list){
  const sum=k=>list.reduce((n,s)=>n+(s[k]||0),0);
  const read=sum('read'),total=read+sum('input')+sum('write');
  const measured=list.filter(s=>(s.read||0)+(s.input||0)+(s.write||0)>0);
  const hits=measured.filter(s=>s.read>0).length;
  return {calls:list.length,hits,measured:measured.length,hitPercent:measured.length?Number((hits*100/measured.length).toFixed(2)):null,
   read,total,uncached:total-read,percent:total?Number((read*100/total).toFixed(2)):null};
 }
 return {turns:valid.length,initial:stats(steps.filter(s=>s.first)),continuation:stats(steps.filter(s=>!s.first)),all:stats(steps)};
}
export function tick(key,n=1){
 const trace=traces.getStore();
 if(trace && /^[a-z_]{2,40}$/.test(key))trace.counts[key]=(trace.counts[key]||0)+n;
}
export function recordStep(u,ms,first){
 const t=traces.getStore();
 if(t&&u)(t.steps??=[]).push({first,ms:Math.round(ms),input:u.input||0,read:u.cacheRead||0,write:u.cacheWrite||0,output:u.output||0});
}
export function stage(key){
 const trace=traces.getStore();
 if(trace && /^[a-z_]{2,40}$/.test(key))trace.ms[key]??=Math.round(performance.now()-trace.start);
}
export async function timed(key,fn){
 const start=performance.now();
 try{return await fn()}finally{tick(key+'_ms',Math.round(performance.now()-start))}
}
export function record(dir,data){
 const file=join(dir,'requests.jsonl');
 if(statSync(file,{throwIfNoEntry:false})?.size>2_000_000)renameSync(file,file+'.previous');
 appendFileSync(file,JSON.stringify(data)+'\n',{mode:0o600});
}
export function traceRequest(group,save,run){
 const entry={id:randomUUID(),at:new Date().toISOString(),group,ms:{},counts:{},start:performance.now()};
 return traces.run(entry,async()=>{
  try{return await run()}finally{
   stage('end');
   const {start,...data}=entry;
   try{if(save)save(data)}catch{/* diagnostics must never affect delivery */}
  }
 });
}
