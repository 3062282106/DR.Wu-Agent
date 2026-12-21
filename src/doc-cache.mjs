import {tick,timed} from './performance.mjs';
// Process-local, project documents only. Never serve cached data on a failed access check.
export function fragmentCache(fetch,{budget=12*1024*1024}={}){
 const fragments=new Map(),pending=new Map();
 let bytes=0;
 function drop(k){bytes-=fragments.get(k).bytes;fragments.delete(k)}
 return async function read(source,opts){
  const {signal,...params}=opts;
  signal?.throwIfAborted();
  const key=JSON.stringify([source.url,params]);
  const prior=pending.get(key);
  const task=async()=>{
   const live=async options=>timed('doc',()=>fetch(source,options));
   const saved=fragments.get(key);
   if(saved){
    const head=await live({scope:'outline'});
    if(head.revision===saved.doc.revision){
     tick('fragment_hit');
     return saved.doc;
    }
    for(const [k,v] of fragments)if(v.url===source.url&&v.doc.revision!==head.revision)drop(k);
   }
   const doc=await live(params);
   const size=Buffer.byteLength(doc.content);
   if(opts.scope!=='outline' && doc.revision!=null && doc.revision!=='' && size<=budget){
    if(fragments.has(key))drop(key);
    while(bytes+size>budget || fragments.size>=256)drop(fragments.keys().next().value);
    fragments.set(key,{doc,bytes:size,url:source.url});bytes+=size;
   }
   return doc;
  };
  if(prior)tick('doc_join');
  const promise=prior||task().finally(()=>pending.delete(key));
  pending.set(key,promise);
  if(!signal)return promise;
  // One cancelled request must not cancel another user's read.
  let cancel;
  const stopped=new Promise((_,reject)=>{cancel=()=>reject(signal.reason);signal.addEventListener('abort',cancel,{once:true})});
  try{return await Promise.race([promise,stopped])}finally{signal.removeEventListener('abort',cancel)}
 };
}
