import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createGzip,createGunzip} from 'node:zlib';
import {createReadStream,createWriteStream,mkdirSync,renameSync,existsSync,writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {pipeline} from 'node:stream/promises';
import {dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {foundationFile,foundation} from '../src/foundation.mjs';
import {profile} from '../src/bridge.mjs';
import {rootDir} from '../src/cloud-library.mjs';
const output=join(rootDir,'output');
mkdirSync(output,{recursive:true});
const approved=m=>['开放论文','开放教材章节'].includes(m.kind)&&/^https?:\/\/creativecommons\.org\/licenses\/by\/[234]\.0\/$/.test(m.license);
const hash=createHash('sha256');
const arg=process.argv[2];
if(arg==='--restore'){
 const path=process.argv[3],name=join(output,'restored-foundation-'+Date.now()+'.sqlite');
 const expected=/science-([a-f0-9]{64})\.jsonl\.gz$/.exec(path)?.[1];
 if(!expected)throw Error('保留备份原文件名');
 const db=foundation(name,true);
 let count=0;
 try{
  for await(const line of createInterface({input:createReadStream(path).pipe(createGunzip()),crlfDelay:Infinity})){
   hash.update(line+'\n');
   const row=JSON.parse(line);
   if(!approved(row.meta)||row.blocks.length!==row.meta.count)throw Error('invalid_record');
   db.put(row.meta,row.hash,row.blocks);count++;
  }
  if(!count||hash.digest('hex')!==expected)throw Error('bad_backup');
  console.log('已校验并恢复至独立文件',count,name);
 }finally{db.close()}
}else{
 const db=new DatabaseSync(foundationFile,{readOnly:true});
 db.exec('BEGIN');
 const grouped=new Map();
 for(const r of db.prepare('SELECT id,raw FROM bits ORDER BY rowid').iterate()){
  if(!grouped.has(r.id))grouped.set(r.id,[]);
  grouped.get(r.id).push(JSON.parse(r.raw));
 }
 let count=0;
 function* rows(){
  for(const row of db.prepare('SELECT id,meta,hash FROM docs ORDER BY id').iterate()){
   const meta=JSON.parse(row.meta);
   if(!approved(meta))continue;
   const blocks=grouped.get(row.id)||[];
   if(blocks.length!==meta.count)throw Error('partial');
   const line=JSON.stringify({meta,hash:row.hash,blocks})+'\n';
   hash.update(line);count++;yield line;
  }
 }
 // Scan FTS once for all documents instead of repeating a full scan per document.
 const tmp=join(output,'science-'+process.pid+'.tmp');
 try{await pipeline(rows(),createGzip(),createWriteStream(tmp,{flags:'wx'}))}finally{db.close()}
 if(!count)throw Error('empty');
 const file='science-'+hash.digest('hex')+'.jsonl.gz';
 const path=join(output,file);
 renameSync(tmp,path);
 console.log('开放正文及图注',count,path);
 if(arg==='--upload'){
  const receipt=path+'.receipt.json';
  if(existsSync(receipt))console.log('已有回执或待核对，跳过重复上传');
  else{
   const folder=process.argv[3];
   if(!/^[a-zA-Z0-9]{10,80}$/.test(folder||''))throw Error('请指定已确认的项目云盘文件夹 token');
   const cli=join(dirname(process.execPath),'node_modules','@larksuite','cli','bin','lark-cli.exe');
   const args=['--profile',profile,'drive','+upload','--file',file,'--folder-token',folder,'--as','user','--json'];
   const run=args=>JSON.parse(execFileSync(cli,args,{cwd:output,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:180000}));
   run([...args,'--dry-run']);
   writeFileSync(receipt,'{"pending":true}',{flag:'wx'});
   const r=run(args);
   if(!r.ok||r.identity!=='user'||!r.data)throw Error('核对云盘回执');
   writeFileSync(receipt,JSON.stringify({pending:false,folder,data:r.data}));
   console.log('上传成功');
  }
 }
}
