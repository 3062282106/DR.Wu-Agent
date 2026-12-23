import {serialize,deserialize} from 'node:v8';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const day=86400000;

// The task's delivered flag is the gate. A crash before delivery never publishes a draft.
export function outbox(db,crypt,{publish,report=()=>{},now=Date.now}={}){
 const run=(sql,...args)=>db.prepare(sql).run(...args);
 db.exec(`CREATE TABLE IF NOT EXISTS deliveries(
   id TEXT PRIMARY KEY,actor TEXT,payload BLOB,sent INTEGER DEFAULT 0,total INTEGER,
   state TEXT DEFAULT '等待交付',attempt INTEGER DEFAULT 0,due INTEGER DEFAULT 0,work TEXT);
   UPDATE deliveries SET state='需核对' WHERE state='提交中';
   UPDATE tasks SET stage='待补发' WHERE stage='中断' AND id IN
     (SELECT id FROM deliveries WHERE state='等待交付');
   CREATE TRIGGER IF NOT EXISTS delivered AFTER UPDATE OF stage ON tasks WHEN NEW.stage='已交付'
   BEGIN UPDATE deliveries SET state='待同步' WHERE id=NEW.id AND state='等待交付'; END;`);
 let busy=false,timer,closed=false,nextPrune=0;
 function prune(){
  run("UPDATE tasks SET stage='补发已过期' WHERE stage='待补发' AND stamp<?",now()-day);
  run("UPDATE deliveries SET payload=NULL,state='已过期' WHERE payload IS NOT NULL AND id IN (SELECT id FROM tasks WHERE stamp<? OR (stage='补发已过期')) AND state!='提交中'",now()-3*day);
 }
 async function save(actor,job){
  const payload=await crypt(serialize(job),false);
  run('INSERT INTO deliveries(id,actor,payload,total) VALUES(?,?,?,?)',job.task,hash(actor),payload,job.outputs.length);
 }
 function sent(id){
  run("UPDATE deliveries SET sent=sent+1 WHERE id=? AND state='等待交付'",id);
  run("UPDATE tasks SET stage='已交付' WHERE id IN (SELECT id FROM deliveries WHERE id=? AND sent>=total)",id);
 }
 async function restore(room,actor,kind,id){
  const row=db.prepare(`SELECT d.id,d.payload,d.sent FROM deliveries d JOIN tasks t USING(id)
    WHERE t.room=? AND d.actor=? AND t.stage='待补发' AND t.stamp>? AND d.state='等待交付'
    AND (?='' OR t.kind=?) AND (?='' OR d.id=?) ORDER BY stamp DESC LIMIT 1`)
    .get(hash(room),hash(actor),now()-day,kind,kind,id,id);
  if(!row)return;
  const job=deserialize(await crypt(Buffer.from(row.payload),true));
  return {task:row.id,actor,sources:job.useDocs,durable:true,...(job.dynamic?{html:job.outputs[0]}:{files:job.outputs.slice(row.sent)})};
 }
 async function drain(){
  if(busy||closed||!publish)return;
  busy=true;
  try{
   if(now()>=nextPrune){prune();nextPrune=now()+3600000;}
   const row=db.prepare("SELECT id,payload,attempt FROM deliveries WHERE state='待同步' AND due<=? ORDER BY due LIMIT 1").get(now());
   if(!row)return;
   const start=now();
   let creating=false;
   try{
    const job=deserialize(await crypt(Buffer.from(row.payload),true));
    const result=await publish({...job,beforeCreate(){
     // Without a server-side uniqueness guarantee a lost POST response is ambiguous.
     if(!run("UPDATE deliveries SET state='提交中' WHERE id=? AND state='待同步'",row.id).changes)throw Error('cancelled');
     creating=true;
    }});
    if(result?.skipped){
     run("UPDATE deliveries SET state='未配置',payload=NULL WHERE id=?",row.id);
     return;
    }
    if(!result?.id)throw Error('missing_work');
    run("UPDATE deliveries SET state='已同步',payload=NULL,work=? WHERE id=?",String(result.id),row.id);
    report('miaoda_synced',now()-start);
   }catch(e){
    const uncertain=creating&&!/^miaoda_work_4\d\d$/.test(e.message);
    const state=uncertain?'需核对':row.attempt>=5||/miaoda_file_(size|type)/.test(e.message)?'同步失败':'待同步';
    run('UPDATE deliveries SET state=?,attempt=attempt+1,due=? WHERE id=?',state,now()+Math.min(3600000,30000*4**row.attempt),row.id);
    report(uncertain?'miaoda_uncertain':'miaoda_failed',now()-start);
   }
  }finally{busy=false}
 }
 function start(){
  if(timer||!publish)return;
  const poll=()=>void drain().catch(()=>report('queue_error'));
  timer=setInterval(poll,5000);timer.unref();poll();
 }
 function retry(room,actor,id){
  return !!run("UPDATE deliveries SET state='待同步',attempt=0,due=0 WHERE id=? AND actor=? AND state='同步失败' AND payload IS NOT NULL AND id IN (SELECT id FROM tasks WHERE room=?)",id,hash(actor),hash(room)).changes;
 }
 function forget(room){
  run("DELETE FROM deliveries WHERE state='等待交付' AND id IN (SELECT id FROM tasks WHERE room=?)",hash(room));
  run("UPDATE tasks SET stage='已清除' WHERE room=? AND stage='待补发'",hash(room));
 }
 return {save,sent,restore,start,drain,retry,forget,close(){closed=true;clearInterval(timer)}};
}
