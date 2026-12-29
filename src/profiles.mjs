import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {home} from './bridge.mjs';
import {dpapi} from './sessions.mjs';
import {preferenceSignal,relevantPreference,sensitive} from './learning-signals.mjs';
import {preferences,preferenceIntent} from './context.mjs';

const day=86400000;
const digest=s=>createHash('sha256').update(s).digest('hex');
const uid=()=>randomBytes(4).toString('hex');
const idOf=({room,actor})=>room?'local:'+room+':'+actor:actor;
const candidateKey=s=>s.normalize('NFKC').replace(/[，,。\s！!]/gu,'').toLowerCase();
const slot=({type,text})=>{
 const names=[['人称',/人称/],['长度',/简短|简练|简洁|详细|长短|字数/],['色彩',/色调|配色|背景|颜色/],['播放',/倒放|播放|循环/],['语气',/语气|套话|AI\s*味|口语/i]];
 return type+(names.find(([,re])=>re.test(text))?.[0]||'');
};
export const profileControl=/^(?:确认|忘掉|删除|取消|忽略)偏好\s*(?:P-)?[0-9a-f]{8}[。!！]?$/i;
export function createProfiles({file=join(home,'profiles.sqlite'),crypt=dpapi,now=Date.now}={}){
 const db=new DatabaseSync(file);
 db.exec('PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS profiles(k TEXT PRIMARY KEY,deadline INTEGER,blob BLOB NOT NULL)');
 const locks=new Map(),cache=new Map();
 function queue(key,fn){
  const p=(locks.get(key)||Promise.resolve()).catch(()=>{}).then(fn);
  locks.set(key,p);
  const release=()=>{if(locks.get(key)===p)locks.delete(key)};
  p.then(release,release);
  return p;
 }
 function remember(k,value){
  cache.delete(k);
  if(cache.size>=64)cache.delete(cache.keys().next().value);
  cache.set(k,{at:now(),value});
 }
 async function read(k){
  const hit=cache.get(k);
  let list=hit&&now()-hit.at<300000?hit.value:null;
  if(!list){
   const row=db.prepare('SELECT blob FROM profiles WHERE k=?').get(k);
   if(!row)return [];
   const obj=JSON.parse(Buffer.from(await crypt(row.blob,true)).toString('utf8'));
   if(obj.k!==k||!Array.isArray(obj.list))throw Error('profile_scope');
   list=obj.list;remember(k,list);
  }
  const live=list.filter(r=>!r.until||r.until>now());
  if(live.length!==list.length)await write(k,live);
  return live.map(x=>({...x}));
 }
 async function write(k,list){
  if(!list.length){db.prepare('DELETE FROM profiles WHERE k=?').run(k);cache.delete(k);return}
  const cipher=await crypt(Buffer.from(JSON.stringify({k,list})),false);
  const deadline=Math.min(...list.map(r=>r.until||Number.MAX_SAFE_INTEGER));
  db.prepare('INSERT OR REPLACE INTO profiles VALUES(?,?,?)').run(k,deadline,cipher);
  remember(k,list);
 }
 function change(key,fn){
  const k=digest(key);
  return queue(k,async()=>{
   const rows=await read(k);
   const answer=await fn(rows);
   if(answer?.dirty)await write(k,rows);
   return answer?.value;
  });
 }
 function activate(rows,item){
  const old=rows.findIndex(x=>!x.pending&&slot(x)===slot(item));
  if(old>=0)rows.splice(old,1);
  rows.unshift({type:item.type,id:item.id,text:item.text});
  const keep=new Set(rows.filter(x=>!x.pending).slice(0,12));
  for(let i=rows.length-1;i>=0;i--)if(!rows[i].pending&&!keep.has(rows[i]))rows.splice(i,1);
 }
 function show(rows,room){
  return rows.map(x=>'P-'+x.id+' · '+x.type+(x.pending?'（候选 '+x.count+' 次）':'')+(!room?'　'+x.text:'')).join('\n');
 }
 async function handle(q,who,proposal){
  const key=idOf(who);
  const cmd=q.match(/^\/(群内偏好|偏好|prefs)(?:\s+(.+))?$/);
  if(cmd&&Boolean(who.room)!==(cmd[1]==='群内偏好'))return;
  const args=cmd?.[2]?.trim();
  const intent=preferenceIntent(q);
  if((cmd&&args==='清空')||intent==='清空'){
   const k=digest(key);
   await queue(k,()=>write(k,[]));
   return;
  }
  if((cmd&&!args)||/^(我的偏好|查看偏好|你记住了哪些偏好)[？?。]*$/.test(q)&&!who.room){
   return change(key,rows=>({value:rows.length?{suffix:'\n补充偏好\n'+show(rows,who.room)+'\n发送「忘掉偏好 P-编号」删除，候选可用「确认偏好 P-编号」。'}:undefined}));
  }
  if(profileControl.test(q))return change(key,rows=>{
   const id=q.match(/[a-f0-9]{8}/i)[0].toLowerCase();
   const i=rows.findIndex(x=>x.id===id);
   if(i<0)return {value:{reply:'没有找到此范围内的偏好。'}};
   const [item]=rows.splice(i,1);
   const yes=q.startsWith('确认');
   if(yes)activate(rows,item);
   return {dirty:true,value:{reply:yes?'已确认偏好 P-'+id:'已删除偏好 P-'+id}};
  });
  if(intent&&!/引用|证据|回答|文献|三维|动画|写实|语气|切入|深入|优先看|偏好.*研究/.test(q))return;
  const item=proposal||preferenceSignal(q);
  if(!item)return;
  return change(key,rows=>{
   const current=rows.find(r=>candidateKey(r.text)===candidateKey(item.text));
   if(current&&!current.pending)return {value:item.explicit&&!item.combined?{reply:'已保存过这条偏好。'}:undefined};
   const id=current?.id||uid(),same=rows.filter(r=>r.pending&&slot(r)===slot(item));
   if(item.explicit){
    for(const c of same)rows.splice(rows.indexOf(c),1);
    activate(rows,{...item,id});
    const note='已更新'+(who.room?'你在本群的':'个人')+item.type+'偏好 P-'+id+'。可发送「忘掉偏好 P-'+id+'」。';
    return {dirty:true,value:item.combined?{suffix:'\n'+note,handled:true}:{reply:note}};
   }
   if(current&&(current.at+30000>now()||(proposal&&proposal.from===current.from)))return;
   if(proposal&&rows.some(r=>!r.pending&&slot(r)===slot(item)))return;
   if(current){current.count++;current.at=now();current.from=item.from;}
   else{
    if(same.length)rows.splice(rows.indexOf(same[0]),1);
    if(rows.filter(x=>x.pending).length>=6)rows.splice(rows.findLastIndex(r=>r.pending),1);
    rows.unshift({...item,id,pending:true,count:1,at:now(),until:now()+14*day});
   }
   return {dirty:true,value:current?.count===2?{suffix:'\n偏好候选「'+item.text+'」。如需长期保留，发送「确认偏好 P-'+id+'」。'}:undefined};
  });
 }
 async function recall(who,question){
  const key=idOf(who);
  const inherit=who.room&&preferences(key,undefined,who.prefsDir).沿用==='是';
  const rows=await change(key,items=>({value:items}));
  const base=inherit?await change(who.actor,items=>({value:items})):[];
  const notes={},used=new Set();let left=180;
  for(const item of [...rows,...base]){
   if(item.pending||!relevantPreference(item.type,question)||used.has(slot(item))||item.text.length>left)continue;
   used.add(slot(item));left-=item.text.length;
   notes[slot(item)]=item.text;
   if(used.size>=4)break;
  }
  return notes;
 }
 // Only the original author in the originating conversation can submit a
 // suggested experience. Pending suggestions never enter retrieval.
 const draftKey=(actor,scope)=>'draft:'+JSON.stringify([actor,scope]);
 async function draft(actor,scope,text){
  if(!text||text.length<4||text.length>180||sensitive(text))return false;
  const k=digest(draftKey(actor,scope));
  await queue(k,()=>write(k,[{text,until:now()+600000}]));
  return true;
 }
 async function sweep(){
  for(const {k} of db.prepare('SELECT k FROM profiles WHERE deadline<=?').all(now()))await queue(k,()=>read(k));
 }
 async function suggest(who,signal){
  if(signal?.polarity!=='down')return;
  const hint={
   too_basic:['选题','选题优先讨论能区分不同解释的科学问题'],
   style:['表达','少用第一人称、套话和自述，直接给出判断'],
   evidence:['证据','优先给出可核查的原文和适用条件'],
   fake:['视觉','视觉优先参考真实样本，减少塑料感'],
   unclear:['表达','先说明关键变化和观察位置，再解释原因']
  }[signal.reason];
  if(!hint)return;
  return handle('',who,{type:hint[0],text:hint[1],from:signal.id,explicit:false});
 }
 return {handle,recall,draft,sweep,suggest,
  getDraft:(a,s)=>change(draftKey(a,s),rows=>({value:rows[0]?.text})),
  discardDraft:(a,s)=>{const k=digest(draftKey(a,s));return queue(k,()=>write(k,[]))},
  close(){db.close();cache.clear()}
 };
}
