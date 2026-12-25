import {createHash,randomBytes} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {home} from './bridge.mjs';
import {dpapi} from './sessions.mjs';
import {feedbackReasonLabel,validFeedbackReason,withFeedbackState} from './feedback-card.mjs';

export const feedbackRetention={
  pending:14*24*60*60*1000,
  helpful:30*24*60*60*1000,
  improve:180*24*60*60*1000
};
const idPattern=/^FB-[a-f0-9]{12}$/;
const sha=value=>createHash('sha256').update(String(value)).digest('hex');
const clip=(value,max)=>{
  const text=String(value??'').replace(/\x00/g,'');
  return text.length>max?text.slice(0,max):text;
};
const kindPattern=/^(?:answer|research|topic|image|three|video|shoot_plan)$/;

export function createAnswerFeedback({
  file=join(home,'feedback.sqlite'),crypt=dpapi,now=Date.now,report=()=>{},
  model='',provider='',id=()=> 'FB-'+randomBytes(6).toString('hex')
}={}){
  if(file!==':memory:')mkdirSync(dirname(file),{recursive:true});
  const db=new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=5000');
  db.exec(`
    CREATE TABLE IF NOT EXISTS answers(
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      owner_hash TEXT NOT NULL,
      chat_hash TEXT NOT NULL,
      message_hash TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL,
      model TEXT NOT NULL DEFAULT '',
      provider TEXT NOT NULL DEFAULT '',
      vote TEXT,
      reason TEXT,
      note_count INTEGER NOT NULL DEFAULT 0,
      snapshot BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS feedback_vote_time ON answers(vote,updated_at);
    CREATE INDEX IF NOT EXISTS feedback_expiry ON answers(expires_at);
  `);
  let chain=Promise.resolve(),closed=false;
  const serial=fn=>{
    const next=chain.catch(()=>{}).then(fn);
    chain=next.catch(()=>{});
    return next;
  };
  const prune=()=>{
    try{
      const changed=db.prepare('DELETE FROM answers WHERE expires_at<=?').run(now()).changes;
      if(changed)report('feedback_expired');
    }catch{report('feedback_prune_failed');}
  };
  prune();
  const timer=setInterval(prune,60*60*1000);
  timer.unref();
  const get=id=>db.prepare('SELECT * FROM answers WHERE id=?').get(id);
  async function seal(value){
    const buffer=Buffer.from(JSON.stringify(value));
    const sealed=await crypt(buffer,false);
    if(!Buffer.isBuffer(sealed))throw Error('feedback_crypto');
    return sealed;
  }
  async function open(row){
    const raw=await crypt(row.snapshot,true);
    const value=JSON.parse(Buffer.isBuffer(raw)?raw.toString('utf8'):Buffer.from(raw).toString('utf8'));
    if(value?.version!==1||value?.answerId!==row?.id)throw Error('feedback_snapshot');
    return value;
  }
  const extend=(row,ms)=>Math.max(Number(row.expires_at)||0,now()+ms);
  function nextExpiry(row){
    return extend(row,row.vote==='down'?feedbackRetention.improve:row.vote==='up'?feedbackRetention.helpful:feedbackRetention.pending);
  }
  function cardFor(row,snapshot,state,reason=''){
    try{
      return withFeedbackState(snapshot.card||{}, {id:row.id,kind:row.kind,state,reason});
    }catch{return null;}
  }

  async function capture(input){
    const answerId=String(input?.id||'');
    if(!idPattern.test(answerId))throw Error('feedback_id');
    const kind=kindPattern.test(input?.kind)?input.kind:'answer';
    const chatId=String(input?.chatId||''),owner=String(input?.requesterId||'');
    if(!chatId||!owner)throw Error('feedback_scope');
    const timestamp=now();
    const snapshot={
      version:1,answerId,
      question:clip(input.question,5000),
      answer:clip(input.answer,40000),
      card:input.card&&typeof input.card==='object'?input.card:null,
      notes:[],
      meta:{
        ...(input.meta&&typeof input.meta==='object'?input.meta:{}),
        taskId:clip(input.meta?.taskId||'',120),
        threadId:clip(input.meta?.threadId||'',180),
        cardId:clip(input.meta?.cardId||'',160),
        elapsedMs:Math.max(0,Number(input.meta?.elapsedMs)||0)
      }
    };
    const sealed=await seal(snapshot);
    db.prepare(`INSERT INTO answers(
      id,created_at,updated_at,expires_at,owner_hash,chat_hash,message_hash,kind,model,provider,snapshot
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(
      answerId,timestamp,timestamp,timestamp+feedbackRetention.pending,
      sha(owner),sha(chatId),input.cardMessageId?sha(input.cardMessageId):'',
      kind,clip(input.model||model,80),clip(input.provider||provider,40),sealed
    );
    return {id:answerId,kind};
  }

  async function bindMessage(answerId,messageId){
    if(!idPattern.test(String(answerId||''))||!messageId)return false;
    const result=db.prepare(
      'UPDATE answers SET message_hash=?,updated_at=? WHERE id=? AND message_hash=?'
    ).run(sha(messageId),now(),answerId,'');
    return result.changes>0;
  }

  async function rate(input){
    const answerId=String(input?.id||'');
    if(!idPattern.test(answerId))return {status:'invalid'};
    const row=get(answerId);
    if(!row||row.expires_at<=now())return {status:'expired'};
    if(row.owner_hash!==sha(input.operator||'')||row.chat_hash!==sha(input.chatId||'')||
       (row.message_hash&&row.message_hash!==sha(input.messageId||'')))return {status:'forbidden'};
    const choice=input.vote;
    if(!['up','down'].includes(choice))return {status:'invalid'};
    const timestamp=now();
    if(choice==='up'){
      db.prepare('UPDATE answers SET vote=?,reason=NULL,updated_at=?,expires_at=? WHERE id=?')
        .run('up',timestamp,extend(row,feedbackRetention.helpful),row.id);
      const updated=get(answerId),snapshot=await open(updated);
      report('feedback_up');
      return {status:'ok',card:cardFor(updated,snapshot,'saved_up')};
    }
    if(row.vote==='down'&&row.reason){
      const snapshot=await open(row);
      return {status:'ok',card:cardFor(row,snapshot,'saved_down',row.reason)};
    }
    db.prepare('UPDATE answers SET vote=?,reason=NULL,updated_at=?,expires_at=? WHERE id=?')
      .run('down',timestamp,extend(row,feedbackRetention.improve),row.id);
    const updated=get(row.id),snapshot=await open(updated);
    report('feedback_down');
    return {status:'ok',card:cardFor(updated,snapshot,'reasons')};
  }

  async function chooseReason(input){
    const answerId=String(input?.id||'');
    if(!idPattern.test(answerId))return {status:'invalid'};
    const row=get(answerId);
    if(!row||row.expires_at<=now())return {status:'expired'};
    if(row.owner_hash!==sha(input.operator||'')||row.chat_hash!==sha(input.chatId||'')||
       (row.message_hash&&row.message_hash!==sha(input.messageId||'')))return {status:'forbidden'};
    if(row.vote!=='down'||!validFeedbackReason(row.kind,input.reason))return {status:'invalid'};
    db.prepare('UPDATE answers SET reason=?,updated_at=?,expires_at=? WHERE id=?')
      .run(input.reason,now(),extend(row,feedbackRetention.improve),row.id);
    const updated=get(row.id),snapshot=await open(updated);
    report('feedback_reason');
    return {status:'ok',card:cardFor(updated,snapshot,'saved_down',updated.reason)};
  }

  async function skipReason(input){
    const answerId=String(input?.id||'');
    if(!idPattern.test(answerId))return {status:'invalid'};
    const row=get(answerId);
    if(!row||row.expires_at<=now())return {status:'expired'};
    if(row.owner_hash!==sha(input.operator||'')||row.chat_hash!==sha(input.chatId||'')||
       (row.message_hash&&row.message_hash!==sha(input.messageId||'')))return {status:'forbidden'};
    if(row.vote!=='down')return {status:'invalid'};
    db.prepare('UPDATE answers SET updated_at=?,expires_at=? WHERE id=?')
      .run(now(),extend(row,feedbackRetention.improve),row.id);
    const updated=get(row.id),snapshot=await open(updated);
    report('feedback_reason_skipped');
    return {status:'ok',card:cardFor(updated,snapshot,'saved_down',updated.reason)};
  }

  async function addNote(input){
    const answerId=String(input?.id||'');
    if(!idPattern.test(answerId))return {status:'invalid'};
    const row=get(answerId);
    if(!row||row.expires_at<=now())return {status:'expired'};
    if(row.owner_hash!==sha(input.operator||''))return {status:'forbidden'};
    const note=clip(String(input.text||'').trim(),800);
    if(note.length<2)return {status:'invalid'};
    const snapshot=await open(row);
    if((snapshot.notes?.length||0)>=5)return {status:'full'};
    snapshot.notes=[...(snapshot.notes||[]),{at:new Date(now()).toISOString(),text:note}];
    const sealed=await seal(snapshot);
    db.prepare('UPDATE answers SET snapshot=?,note_count=?,updated_at=?,expires_at=? WHERE id=?')
      .run(sealed,snapshot.notes.length,now(),nextExpiry(row),row.id);
    report('feedback_note');
    return {status:'ok'};
  }

  function aggregate(){
    const rows=db.prepare('SELECT kind,vote,reason,count(*) AS n FROM answers WHERE expires_at>? GROUP BY kind,vote,reason').all(now());
    const out={total:0,rated:0,up:0,down:0,byKind:{},reasons:[]};
    for(const row of rows){
      const n=Number(row.n)||0;
      out.total+=n;
      if(!['up','down'].includes(row.vote))continue;
      out.rated+=n;
      out[row.vote]+=n;
      out.byKind[row.kind]=out.byKind[row.kind]||{up:0,down:0};
      out.byKind[row.kind][row.vote]+=n;
      if(row.vote==='down'&&row.reason){
        out.reasons.push({kind:row.kind,code:row.reason,label:feedbackReasonLabel(row.kind,row.reason),n});
      }
    }
    out.reasons.sort((a,b)=>b.n-a.n||a.label.localeCompare(b.label));
    return out;
  }

  async function recentBadcases(limit=5){
    return db.prepare(`SELECT id,kind,reason,created_at,updated_at,note_count
      FROM answers WHERE vote='down' AND expires_at>? ORDER BY updated_at DESC LIMIT ?`)
      .all(now(),Math.max(1,Math.min(20,Number(limit)||5)));
  }

  async function detail(input){
    const row=get(String(input?.id||''));
    if(!row||row.expires_at<=now())return {status:'expired'};
    if(!input.admin&&row.owner_hash!==sha(input.operator||''))return {status:'forbidden'};
    return {status:'ok',record:{id:row.id,kind:row.kind,vote:row.vote,reason:row.reason,
      model:row.model,provider:row.provider,createdAt:row.created_at,updatedAt:row.updated_at},snapshot:await open(row)};
  }

  return {
    id,
    capture:input=>serial(()=>capture(input)),
    bindMessage:(answerId,messageId)=>serial(()=>bindMessage(answerId,messageId)),
    rate:input=>serial(()=>rate(input)),
    chooseReason:input=>serial(()=>chooseReason(input)),
    skipReason:input=>serial(()=>skipReason(input)),
    note:input=>serial(()=>addNote(input)),
    summary:()=>serial(async()=>({...aggregate(),recent:await recentBadcases(5)})),
    detail:input=>serial(()=>detail(input)),
    close(){
      if(closed)return;
      closed=true;clearInterval(timer);db.close();
    }
  };
}
