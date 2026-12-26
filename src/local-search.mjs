import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {statSync} from 'node:fs';
import {foundation,foundationFile} from './foundation.mjs';
import {pmcFile,indexPath} from './pmc-index.mjs';
import {tick} from './performance.mjs';

function lookup(args){
 const db=foundation();
 try{return db.search(...args)}finally{db.close()}
}
if(!isMainThread&&workerData?.purpose==='library'){
 parentPort.on('message',args=>{
  try{parentPort.postMessage({hits:lookup(args)})}
  catch{parentPort.postMessage({failed:true})}
 });
}
let worker,timer;
let tail=Promise.resolve();
function run(args){
 return new Promise((resolve,reject)=>{
  clearTimeout(timer);
  worker??=new Worker(new URL(import.meta.url),{workerData:{purpose:'library'},execArgv:[]});
  const w=worker;
  w.ref();
  const finish=data=>{
   w.off('exit',fail);w.off('error',fail);w.unref();
   timer=setTimeout(()=>{if(worker===w){worker=null;void w.terminate()}},90000);
   timer.unref();
   if(data.failed)reject(Error('local_read'));else resolve(data.hits);
  };
  function fail(){
   if(worker===w)worker=null;
   w.off('message',finish);w.off('exit',fail);w.off('error',fail);
   reject(Error('worker_failed'));
  }
  w.once('error',fail);
  w.once('exit',fail);
  w.once('message',finish);
  w.postMessage(args);
 });
}
const cache=new Map();
export async function localSearch(q,expand=false,scope='all'){
 const args=[q.trim().replace(/\s+/g,' '),expand,scope];
 const stamp=[foundationFile,pmcFile,indexPath(pmcFile)].flatMap(f=>[f,f+'-wal']).map(f=>statSync(f,{throwIfNoEntry:false})?.mtimeMs);
 const key=JSON.stringify([stamp,...args]);
 let item=cache.get(key);
 if(item&&item.until>Date.now())tick('local_cache_hit');
 else{
  // Queue only the public SQLite reads. No session, attachments or citation IDs enter the cache.
  const work=tail.then(()=>run(args)).catch(e=>{
   if(e.message==='local_read')throw e;
   return lookup(args);
  });
  tail=work.catch(()=>{});
  item={work,until:Date.now()+300000};
  cache.set(key,item);
  if(cache.size>64)cache.delete(cache.keys().next().value);
  work.catch(()=>{if(cache.get(key)===item)cache.delete(key)});
 }
 return structuredClone(await item.work);
}
