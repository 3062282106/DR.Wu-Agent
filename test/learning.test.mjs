import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProfiles} from '../src/profiles.mjs';
import {preferenceSignal,reaction} from '../src/learning-signals.mjs';
import {createAnswerFeedback} from '../src/feedback.mjs';
import {createTeam} from '../src/team.mjs';
import {handlers} from '../src/events.mjs';
import {reportingData,syncReport,reportMarkdown} from '../src/feedback-report.mjs';
import {preferences} from '../src/context.mjs';

const crypt=async b=>Buffer.from(b.map(x=>x^0xb7));
const id='FB-000000000001',child='FB-000000000002';
const addr={owner:'ou_a',chatId:'room',scope:'topic-A',messageId:'evt-001'};
const capture={id,requesterId:addr.owner,scope:addr.scope,chatId:addr.chatId,cardMessageId:'card1',question:'测试提问',answer:'测试回答',kind:'three'};
const critique={...addr,text:'这张图塑料感太重，重新做'};
test('trial notes require explicit confirmation in the same scope, including after restart',async t=>{
 const {createScience}=await import('../src/science.mjs');
 const profiles=createProfiles({file:':memory:',crypt}),sent=[];
 t.after(()=>profiles.close());
 const service=()=>createScience({profiles,check:async()=>'ou_a',openLibrary:()=>undefined,
  flow:{command:async q=>q.startsWith('/试拍反馈 ')?'已保存本话题试拍结果 DW-12345678-123':undefined},
  brain:{command:async q=>{sent.push(q);return '待确认';}}});
 const confirm=actor=>service()('ou_a','确认加入团队记忆',null,undefined,{actor});
 assert.match(await service()('ou_a','/试拍反馈 DW-12345678-123 成功 固定机位｜轮廓清晰'),/尚未共享/);
 assert.match(await confirm('ou_b'),/没有你的有效草稿/);
 assert.equal(sent.length,0);
 assert.equal(await confirm('ou_a'),'待确认');
 assert.match(sent[0],/^\/团队记忆 添加 .*固定机位.*轮廓清晰/);
 assert.match(await confirm('ou_a'),/没有你的有效草稿/);
 assert.equal(sent.length,1);
});
test('Windows DPAPI reads SQLite binary snapshots after reopening and can update an existing vote',{skip:process.platform!=='win32'},async t=>{
 const dir=temp(t),file=join(dir,'answers.sqlite');
 let f=createAnswerFeedback({file});
 try{
  await f.capture(capture);
  f.close();f=createAnswerFeedback({file});
  const result=await f.rate({id,operator:addr.owner,chatId:addr.chatId,messageId:'card1',vote:'down'});
  assert.equal(result.status,'ok');
  assert.match(JSON.stringify(result.card),/需改进/);
  assert.equal((await f.detail({id,operator:addr.owner})).snapshot.answer,capture.answer);
 }finally{f.close()}
 assert.ok(!readFileSync(file).includes(capture.answer));
});
function temp(t){
 const dir=mkdtempSync(join(tmpdir(),'dw-learn-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir;
}
test('explicit feedback and inference use different denominators; scoped links survive reopening',async t=>{
 const file=join(temp(t),'fb.sqlite');
 let f=createAnswerFeedback({file,crypt});
 await f.capture(capture);f.close();
 f=createAnswerFeedback({file,crypt});
 try{
  for(const changes of [{owner:'ou_b'},{scope:'topic-B'},{chatId:'other'},{parentId:'unknown'}])assert.equal(await f.observe({...critique,...changes}),undefined);
  const signal=await f.observe({...critique,parentId:'card1'});
  assert.equal(signal.reason,'fake');assert.equal(signal.revision,true);
  assert.equal(await f.observe(critique),undefined);
  const s=await f.summary();
  assert.equal(s.rated,0);assert.equal(s.overview.counts.down,1);
  await f.capture({...capture,id:child,revisionOf:id,cardMessageId:'card2'});
  await f.observe({...addr,messageId:'evt-2',text:'这版好多了'});
  const r=await f.summary();assert.equal(r.overview.edits.up,1);
  const detail=await f.detail({id,operator:addr.owner});
  assert.equal(detail.record.revisions[0].id,child);assert.equal(detail.snapshot.notes.length,1);
  assert.equal(await f.undo({id,operator:'ou_b'}),false);
  assert.equal(await f.undo({id,operator:addr.owner}),true);
  assert.equal((await f.summary()).overview.edits.total,0);
  assert.equal((await f.detail({id,operator:addr.owner})).snapshot.notes.length,0);
 }finally{f.close()}
 assert.ok(!readFileSync(file).includes('塑料感太重'));
});
test('buttons take priority and a follow-up explanation never replaces a deliberate reason',async t=>{
 const f=createAnswerFeedback({file:':memory:',crypt});t.after(()=>f.close());
 await f.capture(capture);
 const base={id,operator:'ou_a',chatId:'room',messageId:'card1'};
 await f.rate({...base,vote:'down'});await f.chooseReason({...base,reason:'motion'});
 await f.observe({...addr,text:'主要是镜头动得太快了'});
 const s=await f.summary();
 assert.equal(s.down,1);assert.equal(s.overview.counts.down,0);
 assert.equal(s.overview.groups[0].code,'motion');
 assert.equal((await f.detail({id,admin:true})).snapshot.notes.length,1);
 await f.undo({id,operator:'ou_a'});assert.equal((await f.summary()).down,1);
});
test('reset, an intervening speaker and an expired window prevent a wrong automatic association',async t=>{
 let ts=0;
 const f=createAnswerFeedback({file:':memory:',crypt,now:()=>ts});t.after(()=>f.close());
 await f.capture(capture);
 await f.capture({...capture,id:child,requesterId:'ou_b',cardMessageId:'card2'});
 assert.equal(await f.observe(critique),undefined);
 await f.observe({...addr,reset:true});assert.equal(await f.observe({...critique,parentId:'card1'}),undefined);
 ts+=1800001;
 assert.equal(await f.observe({...critique,owner:'ou_b'}),undefined);
});
test('examples, secrets, user material, one-off tasks and ambiguous approvals stay out',()=>{
 for(const q of ['好的','可以','怎么避免塑料感？','这次实验看不出区别','论文中说“太基础了”','太基础了，不用记录','太浅了，手机号13812345678','我觉得这篇文献没有依据吗？']){
   assert.equal(reaction(q,'three'),undefined,q);
 }
 for(const q of ['比如以后回答简短','记住密码和文献','这次优先人体证据','以后不要记这些文献','以后优先人体研究吗？','帮我做个图'])assert.equal(preferenceSignal(q),undefined,q);
 assert.ok(preferenceSignal('我不喜欢绿色背景，重做').combined);
});
test('private profile is scoped, correctable, encrypted, opt-in for a room and removable',async t=>{
 const dir=temp(t),file=join(dir,'profiles.sqlite');const me={actor:'a',prefsDir:dir},room={...me,room:'g'};
 let p=createProfiles({file,crypt});
 const first=await p.handle('以后回答少用第一人称',me);assert.match(first.reply,/已更新/);
 await p.handle('以后回答不要第一人称',me);
 await p.handle('我比较喜欢从科学争议切入',me);
 await p.handle('以后优先看人体临床研究',me);
 await p.handle('以后画面背景使用中性色',me);
 p.close();assert.ok(!readFileSync(file).includes('科学争议'));
 p=createProfiles({file,crypt});
 try{
  const view=await p.handle('/偏好',me);
  assert.doesNotMatch(view.suffix,/少用第一人称/);
  assert.ok((await p.recall(me,'制作图片')).视觉色彩);
  assert.equal((await p.recall(me,'选题')).视觉色彩,undefined);
  assert.deepEqual(await p.recall({actor:'b'},'选题'),{});
  assert.deepEqual(await p.recall(room,'选题'),{});
  preferences('local:g:a','沿用=是',dir);
  assert.match((await p.recall(room,'选题')).选题,/科学争议/);
  preferences('local:g:a','清空',dir);
  assert.deepEqual(await p.recall(room,'选题'),{});
  await p.handle('忘掉偏好 '+view.suffix.match(/P-[a-z0-9]+/)[0],me);
  assert.equal((await p.recall(me,'制作图片')).视觉色彩,undefined);
  await p.handle('/偏好 清空',me);assert.deepEqual(await p.recall(me,'选题'),{});
 }finally{p.close()}
});
test('repeat criticism becomes a candidate, not a default; drafts require matching author and topic',async t=>{
 let at=0;const p=createProfiles({file:':memory:',crypt,now:()=>at});t.after(()=>p.close());
 const me={actor:'a'},signal={id,polarity:'down',reason:'too_basic'};
 await p.suggest(me,signal);at+=60000;
 assert.equal(await p.suggest(me,signal),undefined);
 const proposal=await p.suggest(me,{...signal,id:child});
 assert.match(proposal.suffix,/确认偏好/);
 assert.deepEqual(await p.recall(me,'立意'),{});
 await p.handle(proposal.suffix.match(/确认偏好 P-[a-f0-9]+/)[0],me);
 assert.match((await p.recall(me,'立意')).选题,/不同解释/);
 await p.draft('a','topic','同一位置固定光源');
 assert.equal(await p.getDraft('b','topic'),undefined);assert.equal(await p.getDraft('a','other'),undefined);
 assert.equal(await p.getDraft('a','topic'),'同一位置固定光源');
 at+=600001;await p.sweep();assert.equal(await p.getDraft('a','topic'),undefined);
});
test('only deidentified numeric totals and fixed labels may leave the workstation',async t=>{
 const f=createAnswerFeedback({file:':memory:',crypt});t.after(()=>f.close());
 await f.capture(capture);await f.observe(critique);
 const summary=await f.summary(),data=reportingData(summary);
 assert.doesNotMatch(JSON.stringify(data)+reportMarkdown(summary),/FB-|测试提问|测试回答|ou_a|room|重新做/);
 let sent=0;
 await assert.rejects(syncReport(summary,{},async()=>{sent++;return {search:true}}),/unavailable/);
 assert.equal(sent,1);
 const revision=await syncReport(summary,{},async(_,path,body)=>{
  if(path==='capabilities')return {feedbackAccess:'owner',feedbackSummary:true};
  assert.deepEqual(body.data,data);return {ok:true,version:1,feedbackAccess:'owner',revision:body.revision};
 });
 assert.equal(revision.length,64);
});
test('authorized Feishu-like messages pass through team, feedback, follow-up and revision delivery',async t=>{
 const prefsDir=temp(t),ratings=createAnswerFeedback({file:':memory:',crypt}),profiles=createProfiles({file:':memory:',crypt});
 t.after(()=>{ratings.close();profiles.close()});
 const events=[],seen=[];
 const team=createTeam({appId:'app',account:async()=>({openId:'ou_a',tenant:'t'}),check:async()=>'ou_a',ratings,profiles,prefsDir,openLibrary:()=>undefined,
 ask:async p=>{seen.push(p);return {answer:'内容',usage:{steps:1,total:1}}}});
 const h=handlers({appId:'app',ratings,report:event=>events.push(event),respond:team.respond,
 reply:async()=>({code:0,data:{message_id:'answer-'+events.length}}),
 progressFor:()=>({begin(){},stage(){},text(){},meta(info){this.answerMeta=info},finish:async()=>true,receipt:()=>({})})});
 let i=0;
 async function send(text){
   const count=events.filter(e=>e==='answer_replied').length;
   await h['im.message.receive_v1']({app_id:'app',tenant_key:'t',sender:{sender_type:'user',sender_id:{open_id:'ou_a'}},message:{chat_type:'p2p',chat_id:'room',message_id:'msg-'+i++,message_type:'text',content:JSON.stringify({text})}});
   for(let j=0;j<250&&events.filter(e=>e==='answer_replied').length===count;j++)await new Promise(r=>setTimeout(r,12));
   assert.equal(events.filter(e=>e==='answer_replied').length,count+1,events.join(','));
 }
 await send('以后回答少用第一人称');assert.equal(seen.length,0);
 await send('解释一下角质层');assert.match(JSON.stringify(seen[0].preferences),/第一人称/);
 await send('这版太基础了，重新写');await send('现在好多了');
 const result=await ratings.summary();assert.equal(result.overview.edits.up,1);
 assert.equal(result.overview.counts.down,1);assert.equal(seen.length,3);
});
