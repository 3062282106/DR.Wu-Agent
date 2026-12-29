import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';

export function readPost(type,data){
 if(type==='image')return {keys:[data.image_key],text:''};
 const post=data.zh_cn||data.en_us||data,keys=[];
 const lines=(post.content||[]).map(row=>row.map(x=>{
  if(x.tag==='img')keys.push(x.image_key);
  if(x.tag==='text'||x.tag==='a')return x.text||x.href||'';
  return '';
 }).join(''));
 return {keys,text:[post.title,...lines].filter(Boolean).join('\n').trim()};
}

export async function messageImage(client,message,keys){
 if(keys.length!==1)throw Error('image_count');
 const file_key=keys[0];
 if(!/^img_[\w-]{1,240}$/.test(file_key))throw Error('image_key');
 const res=await client.im.messageResource.get({path:{message_id:message,file_key},params:{type:'image'}},{timeout:15000});
 const chunks=[];let size=0;
 await pipeline(res.getReadableStream(),async stream=>{
  for await(const b of stream){
   if((size+=b.length)>12*1024**2)throw Error('image_size');
   chunks.push(b);
  }
 },{signal:AbortSignal.timeout(20000)});
 const input=Buffer.concat(chunks);
 const fmt=input.readUInt16BE()===0xffd8?'jpeg_pipe':input.readUInt32BE()===0x89504e47?'png_pipe':
  input.toString('ascii',8,12)==='WEBP'?'webp_pipe':null;
 if(!fmt)throw Error('image_format');
 return new Promise((resolve,reject)=>{
  const child=execFile('ffmpeg',['-v','error','-protocol_whitelist','pipe','-max_pixels','36000000','-f',fmt,'-i','pipe:0','-frames:v','1','-vf','scale=min(1920\\,iw):min(1920\\,ih):force_original_aspect_ratio=decrease','-q:v','2','-c:v','mjpeg','-f','image2pipe','pipe:1'],
   {windowsHide:true,timeout:12000,maxBuffer:6*1024**2,encoding:'buffer'},(err,out)=>err||!out.length?reject(Error('image_decode')):resolve(out));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}

const run=promisify(execFile);
export async function sampleVideo(client,message,file_key){
 const dir=await mkdtemp(join(tmpdir(),'dw-video-'));
 try{
  const path=join(dir,'clip');
  const res=await client.im.messageResource.get({path:{message_id:message,file_key},params:{type:'file'}});
  let bytes=0;
  await pipeline(res.getReadableStream(),async function*(stream){
   for await(const chunk of stream){
    if((bytes+=chunk.length)>100*1024**2)throw Error('size');
    yield chunk;
   }
  },createWriteStream(path),{signal:AbortSignal.timeout(90000)});
  const input=['-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-threads','2','-i',path];
  const opts={windowsHide:true,timeout:15000,maxBuffer:2**20,encoding:'buffer'};
  const {stdout}=await run('ffprobe',['-v','error',...input,'-show_entries','format=duration','-of','csv=p=0'],opts);
  const seconds=Number(stdout);
  if(!(seconds>0&&seconds<=600))throw Error('duration');
  const n=Math.min(12,Math.max(1,Math.ceil(seconds*2))),times=[],images=[];
  for(let i=0;i<n;i++){
   const t=+(i*seconds/n).toFixed(3);
   const frame=await run('ffmpeg',['-nostdin','-v','error','-ss',String(t),...input,'-map','0:V:0','-frames:v','1','-vf','scale=640:640:force_original_aspect_ratio=decrease','-c:v','mjpeg','-f','image2pipe','pipe:1'],opts);
   if(!frame.stdout.length)continue;
   times.push(t);
   images.push({type:'image',mimeType:'image/jpeg',data:frame.stdout.toString('base64')});
  }
  if(!images.length)throw Error('frames');
  return {images,times,seconds};
 }finally{await rm(dir,{recursive:true,force:true});}
}
export async function sendGloss(client,send,scene){
 const file=scene??await readFile(new URL('../output/gloss.html',import.meta.url));
 const result=await client.im.file.create({data:{file_type:'stream',file_name:scene?'DR-WU-scene.html':'DR-WU-gloss.html',file}});
 const file_key=result?.file_key||result?.data?.file_key;
 if(!file_key||result?.code||(await send('gloss','file',{file_key}))?.code!==0)throw Error('delivery');
}
