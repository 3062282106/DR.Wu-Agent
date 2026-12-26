import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {home} from './bridge.mjs';
import {miaodaConfig} from './miaoda.mjs';
import {origin,manifest} from './config.mjs';
import {setTimeout as delay} from 'node:timers/promises';

const state=join(home,'science-api.json');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const clip=(s,n)=>String(s??'').replace(/[\x00-\x1f]/g,' ').trim().slice(0,n);
const key=/^[A-Za-z0-9_.:-]{1,180}$/;
export function enabled(){
 return !process.env.NODE_TEST_CONTEXT&&existsSync(state);
}
export async function callScience(cfg,path,body,signal){
 if(!cfg)throw Error('miaoda_unconfigured');
 const timeout=AbortSignal.timeout(path==='search'?4000:25000);
 const r=await fetch(cfg.baseUrl+'/openapi/science/'+path,{
  method:body?'POST':'GET',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,
  headers:{Authorization:'Bearer '+cfg.apiKey,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined
 });
 if(!r.ok)throw Error('science_http_'+r.status);
 const data=await r.json();
 if(data?.version!==1||data.ok!==true)throw Error('science_contract');
 return data;
}
export function resources(data,brands=manifest.sources){
 const rows=[];
 for(const [type,list] of [['book',data.books],['paper',data.papers],['chapter',data.chapters],['figure',data.figures]]){
  for(const x of list){
   const id=x.资料编号||x.图库编号;
   const title=x.标题||[x.论文标题,x.图号].join(' · ');
   const url=x.原图页||x.原文链接||x.原始入口||x.来源清单链接||'';
   rows.push({id,type,title,url,parentId:x.论文编号||'',fields:x});
  }
 }
 for(const {id,title,url} of brands)rows.push({id:'brand:'+id,type:'brand',title,url,parentId:'',fields:{}});
 const ids=new Set();
 for(const row of rows){
  if(!row.id||!key.test(row.id)||ids.has(row.id)||!row.title)throw Error('science_invalid_id');
  ids.add(row.id);
 }
 return rows.sort((a,b)=>a.id.localeCompare(b.id));
}
export async function sendCatalog(cfg,rows,call=callScience){
 if(!rows.length)throw Error('empty_catalog');
 const revision=hash(rows), total=rows.length;
 const info=await call(cfg,'capabilities');
 if(info.batch!==true||info.search!==true)throw Error('science_api_incomplete');
 if(info.revision===revision&&info.count===total)return {revision,total,skipped:true};
 const parts=Math.ceil(total/50);
 for(let i=0;i<parts;i++){
  const items=rows.slice(i*50,i*50+50);
  let reply;
  for(let attempt=0;;attempt++){
   try{reply=await call(cfg,'batch',{revision,total,part:i+1,parts,items});break}
   catch(e){
    if(e.message!=='science_http_429'||attempt>=4)throw e;
    await delay(2000*(2**attempt));
   }
  }
  if(reply.revision!==revision||reply.part!==i+1||reply.accepted!==items.length)throw Error('science_batch_'+(i+1));
 }
 const done=await call(cfg,'capabilities');
 if(done.revision!==revision||done.count!==total)throw Error('science_not_committed');
 return {revision,total,skipped:false};
}
export async function pushNative(data,cfg){
 const result=await sendCatalog(cfg,resources(data));
 writeFileSync(state+'.tmp',JSON.stringify({...result,baseUrl:cfg.baseUrl}),{mode:0o600});
 renameSync(state+'.tmp',state);
 return result;
}
export function approvedHits(data,cfg){
 if(!Array.isArray(data.items))throw Error('science_search_shape');
 const hits=[];
 for(const x of data.items){
  if(!x||x.visibility!=='team'||x.approved!==true||x.status!=='indexed'||!key.test(x.id||'')||!x.version||!x.title||!x.excerpt)continue;
  let url;
  try{url=new URL(x.url)}catch{continue}
  if(![origin,new URL(cfg.baseUrl).origin].includes(url.origin)||url.username||url.password||url.search)continue;
  hits.push({id:'team:'+x.id,title:clip(x.title,180),url:url.href,version:clip(x.version,40),locator:clip(x.locator,90),excerpt:clip(x.excerpt,750),kind:clip(x.type,40)});
  if(hits.length===3)break;
 }
 return hits;
}
export async function searchTeam(query,signal){
 const cfg=await miaodaConfig();
 if(!cfg||JSON.parse(readFileSync(state,'utf8')).baseUrl!==cfg.baseUrl)throw Error('science_not_ready');
 if(!query.trim()||query.length>80||/https?:|ou_|oc_|密码|密钥|1[3-9]\d{9}/i.test(query))throw Error('invalid_scope');
 return approvedHits(await callScience(cfg,'search',{query,limit:3},signal),cfg);
}
