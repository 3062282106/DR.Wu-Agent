import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {setPriority,constants} from 'node:os';
try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const dir=new URL('../output/science-images/',import.meta.url);
const target=new URL('thumbs/',dir);
await mkdir(target,{recursive:true});
const records=JSON.parse(await readFile(new URL('index.json',dir),'utf8'));
let created=0,failed=0;
for(const {name} of records){
 if(!/^PMC\d+-[\w.-]+\.jpg$/.test(name))continue;
 try{
  const file=new URL(name,dir),out=new URL(name,target);
  const old=await stat(out).catch(()=>null);
  if(old?.size&&old.mtimeMs>=(await stat(file)).mtimeMs)continue;
  const img=await loadImage(await readFile(file));
  const scale=Math.min(1,640/Math.max(img.width,img.height));
  const canvas=createCanvas(Math.max(1,Math.round(img.width*scale)),Math.max(1,Math.round(img.height*scale)));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const jpeg=await canvas.encode('jpeg',80);
  if(jpeg.length>192*1024)throw Error('oversize');
  await writeFile(out,jpeg);created++;
 }catch{failed++}
}
console.log({created,failed});
if(process.argv.includes('--pmc')){
 const {rebuildPmcIndex}=await import('../src/pmc-index.mjs');
 console.log(rebuildPmcIndex());
}
