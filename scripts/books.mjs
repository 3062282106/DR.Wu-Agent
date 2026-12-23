import {readFileSync} from 'node:fs';
import {bookConfig,openBooks,passageHash} from '../src/books.mjs';

const [action='status',arg]=process.argv.slice(2);
const cfg=bookConfig();
if(!cfg)throw Error('books_config');
const index=openBooks(cfg);
try{
 if(action==='sync'){
  const previous=index.stats()?.revision;
  const {revision,changes}=await index.sync(true);
  console.log(index.stats());
  if(previous!==revision)console.log('变动',Object.fromEntries(['新增','修改','移出'].map(t=>[t,changes.filter(x=>x.type===t).length])));
  else console.log('版本未变');
 }else if(action==='status')console.log(index.stats()||'尚未同步');
 else if(action==='changes')console.table(index.snapshot(arg?Number(arg):undefined)?.changes||[]);
 else if(action==='search')console.log(JSON.stringify(index.search(arg,30),null,2));
 else if(action==='history')console.table(index.snapshot(Number(arg))?.rows||[]);
 else if(action==='import'||action==='hash'||action==='link'){
  const passages=JSON.parse(readFileSync(arg,'utf8').replace(/^\uFEFF/,''));
  if(action==='hash')console.table(passages.map(p=>({book:p.book,page:p.page,hash:passageHash(p)})));
  else if(action==='link'){index.link(passages);console.log('已更新关联书目数',passages.length)}
  else {index.importPassages(passages);console.log(index.stats())}
 }else throw Error('unknown_command');
}finally{index.close()}
