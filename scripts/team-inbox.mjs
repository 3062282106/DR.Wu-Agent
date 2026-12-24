import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {miaodaConfig} from '../src/miaoda.mjs';
import {callScience} from '../src/workbench.mjs';
import {parseFile} from './acquire-books.mjs';
const cfg=await miaodaConfig();
const call=(name,payload)=>callScience(cfg,name,payload);
const info=await call('capabilities');
if(info.inbox!==true)throw Error('妙搭未开启人工批准的资料解析接口');
const seen=new Set();
for(let i=0;i<25;i++){
 const {item}=await call('pending',{limit:1});
 if(!item)break;
 const {id,version,format,sha256,contentBase64}=item;
 if(!/^[a-zA-Z0-9_.:-]{1,160}$/.test(id||'')||!version||item.visibility!=='team'||item.approved!==true||seen.has(id))throw Error('inbox_contract');
 seen.add(id);
 const token={id,version,sha256};
 let blocks=[];
 try{
  if(!['pdf','txt','docx'].includes(format)||typeof contentBase64!=='string'||contentBase64.length>11200000)throw Error();
  const bytes=Buffer.from(contentBase64,'base64');
  if(!bytes.length||bytes.length>8388608||createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error();
  if(format==='pdf'&&bytes.subarray(0,4).toString()!=='%PDF')throw Error();
  const dir=mkdtempSync(join(tmpdir(),'dw-inbox-')),file=join(dir,'input.'+format);
  let pages;
  writeFileSync(file,bytes,{flag:'wx'});
  try{
   if(format==='txt')pages=[bytes.toString('utf8')];
   else{
    const parsed=await parseFile(file,format,'');
    pages=parsed.pages?.map(p=>p.lines.join('\n'))||parsed.blocks.map(b=>b.text);
   }
  }finally{unlinkSync(file);rmdirSync(dir)}
  if(pages.join('').trim().length<80||pages.join('').length>1200000)throw Error();
  for(const [n,page] of pages.entries()){
   for(let j=0;j<page.length;j+=1000){
    const text=page.slice(j,j+1000).trim();
    if(text)blocks.push({locator:(format==='pdf'?'页':'段')+(n+1)+'-'+(1+j/1000),text});
   }
  }
  if(!blocks.length||blocks.length>3000)throw Error();
 }catch{
  await call('index',{...token,status:'review',reason:'格式、文件校验、文字层或篇幅需复核'});
  console.log(id,'待复核');continue;
 }
 const parts=Math.ceil(blocks.length/40);
 for(let n=0;n<parts;n++){
  const r=await call('index',{...token,status:'indexing',part:n+1,parts,blocks:blocks.slice(n*40,n*40+40)});
  if(r.id!==id||r.itemVersion!==version||r.part!==n+1||n+1===parts&&r.status!=='indexed')throw Error('index_not_confirmed');
 }
 console.log(id,blocks.length,'段已入库');
}
