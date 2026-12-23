import {methods} from '../src/methods.mjs';
import {manifest} from '../src/config.mjs';
import {home,visualSource} from '../src/bridge.mjs';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const dir=join(home,'visuals');mkdirSync(dir,{recursive:true});
for(const d of manifest.sources){
 try{
 const {content,revision_id}=await visualSource(d);
 const items=[];
 for(const m of content.matchAll(/<img\s[^>]*>/g)){
 const get=k=>m[0].match(new RegExp(k+'="([^"]*)"'))?.[1]||'';
 const token=get('src'),ext=get('mime').split('/')[1];
 if(!/^[a-zA-Z0-9]+$/.test(token)||!['png','jpeg','webp','jpg'].includes(ext))continue;
 items.push({key:createHash('sha256').update(token).digest('hex').slice(0,16),token,ext,alt:get('alt').slice(0,280),heading:[...content.slice(0,m.index).matchAll(/^#+ (.+)$/gm)].at(-1)?.[1]?.slice(0,90)});
 }
 for(const x of items){
  // Index captions, not inferred measurements. Never upload image content.
  x.methods=methods.filter(m=>new RegExp(m.pattern,'i').test([x.alt,x.heading].join(' '))).map(m=>m.record.方法);
 }
 const f=join(dir,d.id+'.json');
 try{
  const old=JSON.parse(readFileSync(f,'utf8'));
  const views=new Map(old.items.map(x=>[x.key,{view:x.view,viewSource:x.viewSource,screened:x.screened}]));
  for(const x of items)if(views.has(x.key))Object.assign(x,views.get(x.key));
 }catch(e){if(e.code!=='ENOENT')throw e;}
 writeFileSync(f+'.tmp',JSON.stringify({id:d.id,url:d.url,revision:revision_id,items}));renameSync(f+'.tmp',f);
 console.log(d.id,items.length,content.match(/<img /g)?.length);
 }catch(e){console.log(d.id,'index_failed');process.exitCode=1}
}
