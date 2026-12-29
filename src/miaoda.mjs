import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {home} from './bridge.mjs';

const allowedMime=new Set(['image/png','image/jpeg','image/webp','image/gif','text/html']);
const maxFileBytes=8*1024*1024;
const defaultBaseUrl='https://yatsen2016.feishuapp.com/app/app_17mdtgs7nd2';
const credFile=join(home,'miaoda.xml');
let cachedConfig,cachedAt=0;

function safeBaseUrl(raw){
 const u=new URL(String(raw||'').trim());
 if(u.protocol!=='https:'||u.username||u.password||!/\.feishuapp\.com$/i.test(u.hostname))throw Error('miaoda_url');
 return u.origin+u.pathname.replace(/\/+$/,'');
}
function safeFileUrl(raw){
 if(typeof raw!=='string')throw Error('miaoda_file_url');
 const s=raw.trim();
 if(s.startsWith('/')&&!s.startsWith('//'))return s;
 const u=new URL(s);
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('miaoda_file_url');
 return u.href;
}
function powershellExe(){
 return [
  process.env.DW_POWERSHELL,
  process.env.ProgramFiles&&join(process.env.ProgramFiles,'PowerShell','7','pwsh.exe'),
  process.env.USERPROFILE&&join(process.env.USERPROFILE,'.cache','codex-runtimes','codex-primary-runtime','dependencies','native','powershell','pwsh.exe'),
  process.env.SystemRoot&&join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 ].find(p=>p&&existsSync(p));
}
function readCredentialFile(file=credFile){
 if(!existsSync(file))return Promise.resolve(null);
 const exe=powershellExe();
 if(!exe)return Promise.resolve(null);
 const script="$ErrorActionPreference='Stop';$c=Import-Clixml -LiteralPath $env:DW_MIAODA_FILE;@{baseUrl=[string]$c.UserName;apiKey=$c.GetNetworkCredential().Password}|ConvertTo-Json -Compress";
 return new Promise((resolve,reject)=>{
  execFile(exe,['-NoProfile','-NonInteractive','-Command',script],
   {windowsHide:true,timeout:10000,maxBuffer:64*1024,env:{...process.env,DW_MIAODA_FILE:file}},
   (err,out)=>{
    if(err||!out.trim())return reject(Error('miaoda_crypto'));
    try{
     const parsed=JSON.parse(out.trim());
     const apiKey=String(parsed.apiKey||'').trim();
     if(!apiKey)return resolve(null);
     resolve({baseUrl:safeBaseUrl(parsed.baseUrl||defaultBaseUrl),apiKey});
    }catch{reject(Error('miaoda_crypto'))}
   });
 });
}
export async function miaodaConfig({force=false,file=credFile,env=process.env}={}){
 if(env.MIAODA_API_KEY?.trim()){
  return {baseUrl:safeBaseUrl(env.MIAODA_OPENAPI_URL||defaultBaseUrl),apiKey:env.MIAODA_API_KEY.trim()};
 }
 if(env.NODE_TEST_CONTEXT)return null;
 if(!force&&cachedConfig!==undefined&&Date.now()-cachedAt<60000)return cachedConfig;
 const loaded=await readCredentialFile(file);
 cachedConfig=loaded;cachedAt=Date.now();
 return loaded;
}
export function clearMiaodaCache(){cachedConfig=undefined;cachedAt=0;}
function sanitizeError(err,apiKey){
 const msg=String(err?.message||'miaoda_failed');
 return Error(apiKey?msg.replaceAll(apiKey,'[redacted]'):msg);
}
function cleanText(v,max){
 return typeof v==='string'?v.replace(/\x00/g,'').trim().slice(0,max):'';
}
function cleanName(name,fallback){
 const s=String(name||fallback).replace(/[^\w.\-\u4e00-\u9fa5]+/g,'-').replace(/^-+|-+$/g,'');
 return (s||fallback).slice(0,80);
}
export async function uploadFile(buffer,fileName,contentType,config,fetcher=fetch){
 if(!config?.baseUrl||!config?.apiKey)throw Error('miaoda_unconfigured');
 if(!Buffer.isBuffer(buffer)||!buffer.length||buffer.length>maxFileBytes)throw Error('miaoda_file_size');
 if(!allowedMime.has(contentType))throw Error('miaoda_file_type');
 try{
  const res=await fetcher(config.baseUrl+'/openapi/files',{
   method:'POST',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+config.apiKey},
   body:JSON.stringify({fileName:cleanName(fileName,'asset'),contentType,contentBase64:buffer.toString('base64')}),
   signal:AbortSignal.timeout(30000)
  });
  if(!res.ok)throw Error('miaoda_upload_'+res.status);
  const data=await res.json();
  return {fileUrl:safeFileUrl(data.fileUrl),fileName:data.fileName,contentType:data.contentType,size:data.size};
 }catch(e){throw sanitizeError(e,config.apiKey)}
}
export async function createWork(payload,config,fetcher=fetch){
 if(!config?.baseUrl||!config?.apiKey)throw Error('miaoda_unconfigured');
 const title=cleanText(payload?.title,120);
 if(!title)throw Error('miaoda_title');
 const body={title};
 for(const k of ['sourceIdeaId','type','summary','coverUrl','htmlUrl','previewVideoUrl','experimentPlan','feedback','agentRunId','sourceType','createdAt']){
  const v=cleanText(payload[k],k==='experimentPlan'||k==='summary'||k==='feedback'?2000:500);
  if(v)body[k]=v;
 }
 for(const k of ['assetUrls','references']){
  if(Array.isArray(payload[k])&&payload[k].length){
   const list=payload[k].map(x=>cleanText(x,500)).filter(Boolean).slice(0,20);
   if(list.length)body[k]=list;
  }
 }
 try{
  const res=await fetcher(config.baseUrl+'/openapi/works',{
   method:'POST',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+config.apiKey},
   body:JSON.stringify(body),
   signal:AbortSignal.timeout(20000)
  });
  if(!res.ok)throw Error('miaoda_work_'+res.status);
  return await res.json();
 }catch(e){throw sanitizeError(e,config.apiKey)}
}
function formatReferences(useDocs=[]){
 if(!Array.isArray(useDocs))return [];
 const out=[];
 for(const doc of useDocs){
  const src=doc?.source||doc;
  const title=cleanText(src?.title||src?.id||'',120);
  const url=cleanText(src?.url||'',300);
  const item=[title,url].filter(Boolean).join(' · ');
  if(item)out.push(item);
 }
 return out;
}
function detectMime(buffer){
 if(buffer?.[0]===0xff&&buffer?.[1]===0xd8)return ['image/jpeg','.jpg'];
 if(buffer?.slice(0,4).toString()==='RIFF'&&buffer?.slice(8,12).toString()==='WEBP')return ['image/webp','.webp'];
 if(buffer?.slice(0,3).toString()==='GIF')return ['image/gif','.gif'];
 return ['image/png','.png'];
}
export async function publishWork({task,demo,scene,outputs=[],dynamic=false,brief='',useDocs=[],qa='',cover,title,summary,experimentPlan,references,sourceType='bot',config,fetcher=fetch,loadConfig=miaodaConfig,beforeCreate}){
 const cfg=config??await loadConfig();
 if(!cfg)return {skipped:true};
 const slug=cleanName(task||demo||'work-'+Date.now(),'work');
 let coverUrl='',htmlUrl='';
 const assetUrls=[];
 if(dynamic){
  const html=outputs[0];
  if(html)htmlUrl=(await uploadFile(html,slug+'.html','text/html',cfg,fetcher)).fileUrl;
  if(cover){
   const [mime,ext]=detectMime(cover);
   coverUrl=(await uploadFile(cover,slug+'-cover'+ext,mime,cfg,fetcher)).fileUrl;
  }
 }else{
  for(let i=0;i<outputs.length;i++){
   const buf=outputs[i];
   const [mime,ext]=detectMime(buf);
   const uploaded=await uploadFile(buf,slug+'-'+(i+1)+ext,mime,cfg,fetcher);
   assetUrls.push(uploaded.fileUrl);
   if(!i)coverUrl=uploaded.fileUrl;
  }
 }
 const workType=dynamic?(scene?.mode==='html'?'HTML 二维动效':scene?.mode==='plate'||scene?.mode==='plug-pair'?'WebGL 观察演示':'Three.js 交互演示'):'静态效果图';
 const workTitle=cleanText(title||(dynamic&&scene?.title?scene.title:brief.slice(0,48))||'达尔肤可视化演示',120);
 const workSummary=cleanText(summary||(dynamic&&scene?[scene.before&&scene.after?scene.before+' → '+scene.after:'',scene.note].filter(Boolean).join('。'):brief),1800);
 const refs=Array.isArray(references)&&references.length?references:formatReferences(useDocs);
 beforeCreate?.();
 const created=await createWork({
  sourceIdeaId:demo||'',
  title:workTitle,
  type:workType,
  summary:workSummary,
  coverUrl,
  assetUrls,
  htmlUrl,
  experimentPlan:experimentPlan||'',
  references:refs,
  feedback:qa?'质检状态 '+qa:'',
  agentRunId:task||'',
  sourceType,
  createdAt:new Date().toISOString()
 },cfg,fetcher);
 return {skipped:false,id:created.id,coverUrl,htmlUrl,assetUrls};
}
