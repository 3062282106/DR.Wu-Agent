import {createHash} from 'node:crypto';
import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {miaodaConfig,uploadFile} from '../src/miaoda.mjs';
import {setTimeout as delay} from 'node:timers/promises';

const root=fileURLToPath(new URL('..',import.meta.url));
const imageDir=join(root,'output','science-images');
const thumbDir=join(imageDir,'thumbs');
const indexFile=join(imageDir,'index.json');
const mapFile=join(imageDir,'miaoda-urls.json');
const args=new Set(process.argv.slice(2));
const all=args.has('--all');
const limitArg=process.argv.find(x=>x.startsWith('--limit='));
let limit=Infinity;
if(limitArg){
 limit=Number(limitArg.slice('--limit='.length));
 if(!Number.isInteger(limit)||limit<1)throw Error('invalid_limit');
}

function readMapping(){
 try{
  const value=JSON.parse(readFileSync(mapFile,'utf8'));
  if(value?.version===1&&value.items&&typeof value.items==='object')return value;
 }catch{}
 return {version:1,items:{}};
}
function saveMapping(mapping){
 mapping.updatedAt=new Date().toISOString();
 const tmp=mapFile+'.tmp';
 writeFileSync(tmp,JSON.stringify(mapping,null,2),{mode:0o600});
 renameSync(tmp,mapFile);
}
function imageType(bytes){
 if(bytes[0]===0xff&&bytes[1]===0xd8)return ['image/jpeg','.jpg'];
 if(bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])))return ['image/png','.png'];
 if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return ['image/webp','.webp'];
 if(bytes.subarray(0,3).toString()==='GIF')return ['image/gif','.gif'];
 return null;
}

const index=JSON.parse(readFileSync(indexFile,'utf8'));
if(!Array.isArray(index))throw Error('image_index_shape');
const mapping=readMapping();
const allowedLicense=/^https?:\/\/creativecommons\.org\/licenses\/by\/[234]\.0\/$/;
const jobs=index.filter(x=>{
 const key=String(x?.name||'');
 return key&&allowedLicense.test(String(x?.license||''))&&existsSync(join(thumbDir,key))&&(all||!mapping.items[key]?.url);
}).slice(0,limit);
const cfg=await miaodaConfig();
if(!cfg)throw Error('miaoda_unconfigured');
let normalized=0;
for(const entry of Object.values(mapping.items)){
 if(typeof entry?.url==='string'&&entry.url.startsWith('/')){
  entry.url=new URL(entry.url,cfg.baseUrl+'/').href;
  normalized++;
 }
}
if(normalized)saveMapping(mapping);
if(!jobs.length){
 console.log(JSON.stringify({total:index.length,mapped:Object.keys(mapping.items).length,uploaded:0,errors:0}));
 process.exit(0);
}

let uploaded=0,errors=0,cursor=0,retryAfter=0;
async function worker(){
 for(;;){
  const at=cursor++;
  if(at>=jobs.length)return;
  const row=jobs[at],key=String(row.name),file=join(thumbDir,key);
  try{
   const bytes=readFileSync(file),kind=imageType(bytes);
   if(!kind||bytes.length>8*1024*1024)throw Error('unsupported_image');
   const safeName='science-'+createHash('sha256').update(key).digest('hex').slice(0,20)+kind[1];
   let result;
   for(let attempt=0;;attempt++){
    if(retryAfter>Date.now())await delay(retryAfter-Date.now());
    try{result=await uploadFile(bytes,safeName,kind[0],cfg);break}
    catch(e){
     if(e.message!=='miaoda_upload_429'||attempt>=4)throw e;
     retryAfter=Date.now()+2000*(2**attempt);
    }
   }
   mapping.items[key]={
    url:new URL(result.fileUrl,cfg.baseUrl+'/').href,
    fileName:result.fileName,
    contentType:result.contentType,
    size:result.size,
    sha256:createHash('sha256').update(bytes).digest('hex')
   };
   saveMapping(mapping);
   uploaded++;
  }catch(error){
   errors++;
   console.error(JSON.stringify({failed:key,reason:String(error?.message||error)}));
  }
 }
}
await Promise.all(Array.from({length:Math.min(2,jobs.length)},worker));
const result={total:index.length,mapped:Object.keys(mapping.items).length,uploaded,errors};
console.log(JSON.stringify(result));
if(errors)process.exitCode=1;
