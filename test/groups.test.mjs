import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import * as Lark from '@larksuiteoapi/node-sdk';
import {createTeam} from '../src/team.mjs';
import {handlers} from '../src/events.mjs';
import {conversationStore,retention} from '../src/sessions.mjs';

const tick=()=>new Promise(r=>setImmediate(r));
const a='ou_alice',b='ou_bob',bot='ou_bot',tenant='org',appId='cli_test';
const meta={tenant,senderTenant:tenant,appId};
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'dw-group-'));
  let time=Date.now(),seq=0;
  const store=conversationStore({dir,crypt:async v=>v,now:()=>time});
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  const data={calls:[],images:[],sent:[],events:[],info:{external:false},classify:async()=>-1,
    advance:n=>time+=n,report:k=>data.events.push(k)};
  data.build=()=>createTeam({appId,account:async()=>({openId:a,tenant}),check:async()=>a,
    report:data.report,prefsDir:dir,store,openLibrary:()=>undefined,
    groups:{getBot:async()=>bot,getChat:async()=>data.info,now:()=>time,classify:(...args)=>data.classify(...args)},
    ask:async payload=>{data.calls.push(payload);return {answer:'答案 '+payload.question,usage:{}};},
    generate:async input=>{data.images.push(input);return Buffer.from('test');}});
  data.team=data.build();
  data.message=(text,opts={})=>({chat_type:'group',chat_id:'oc_one',message_type:'text',message_id:'om_'+(++seq),
    mentions:[{key:'@_user_1',id:{open_id:bot}}],content:JSON.stringify({text:'@_user_1 '+text}),...opts});
  data.route=(text,user=a,opts={})=>data.team.routeGroup(data.message(text,opts),user,meta);
  data.run=async(text,user=a,opts={})=>{
    const route=await data.route(text,user,opts);
    return route?.notice||await data.team.respond(user,route.text,undefined,async()=>{}, {...meta,topic:route.key});
  };
  data.reply=async p=>{data.sent.push(p);return {code:0,data:{message_id:'om_bot'+data.sent.length}};};
  return data;
}
test('group SDK dispatch requires actual bot mention; external groups, other tenants and missing scope fail closed',async t=>{
  const s=fixture(t);
  const sdk=new Lark.EventDispatcher({loggerLevel:Lark.LoggerLevel.error}).register(handlers({...s.team,report:s.report,reply:s.reply}));
  const send=async(opts={},who=tenant)=>{
    const message=s.message('杏仁酸选题',opts);
    await sdk.invoke({schema:'2.0',header:{event_type:'im.message.receive_v1',tenant_key:tenant,app_id:appId,event_id:'e'+message.message_id},
      event:{sender:{sender_type:'user',tenant_key:who,sender_id:{open_id:b}},message}},{needCheck:true});
    await tick();
  };
  await send({mentions:[]});await send({mentions:[{id:{open_id:'ou_other'}}]});
  await send({},'external');s.info={external:true};await send();s.info={external:false,tenant_key:'other'};await send();
  assert.equal(s.sent.length,0);
  s.info=undefined;await send();assert.match(s.sent[0].data.content,/核验/);
  assert.equal(s.calls.length,0);
  s.info={external:false};await send({message_id:'om_start'});await send({message_id:'om_start'});
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].question,'杏仁酸选题');
  assert.equal(s.sent.at(-1).path.message_id,'om_start');
  await send({parent_id:'om_bot2'});
  assert.equal(s.calls.at(-1).history.length,1);
});
test('topic threads, root and parent aliases share history across users, not across chats or private sessions',async t=>{
  const s=fixture(t);
  await s.team.respond(a,'/偏好 平台=抖音',undefined,undefined,meta);
  await s.team.respond(a,'我的私事',undefined,undefined,meta);
  await s.run('杏仁酸',a,{message_id:'om_root'});
  assert.deepEqual(s.calls.at(-1).history,[]);
  assert.deepEqual(s.calls.at(-1).preferences,{});
  await s.run('换一个角度',b,{root_id:'om_root',thread_id:'omt_x'});
  assert.equal(s.calls.at(-1).history[0].question,'杏仁酸');
  await s.run('继续',a,{thread_id:'omt_x'});
  assert.equal(s.calls.at(-1).history.length,2);
  assert.match(await s.run('https://example.feishu.cn/wiki/Outside',a,{thread_id:'omt_x'}),/团队模式/);
  assert.match(await s.run('/偏好',a),/私聊/);
  await s.run('完全独立的需求',a,{chat_id:'oc_two',thread_id:'omt_x'});
  assert.deepEqual(s.calls.at(-1).history,[]);
  s.team=s.build();
  await s.run('继续',b,{parent_id:'om_root'});
  assert.equal(s.calls.at(-1).history.length,3);
  await s.team.respond(a,'继续',undefined,undefined,meta);
  assert.equal(s.calls.at(-1).history[0].question,'我的私事');
  assert.equal(s.calls.at(-1).preferences.平台,'抖音');
});
test('ambiguous generation is held for the sender, selection runs once and uses the correct topic',async t=>{
  const s=fixture(t);
  await s.run('杏仁酸方向');s.advance(100);await s.run('PDRN方向');
  const menu=await s.route('就第二个吧，帮我生图');
  assert.match(menu.notice,/1. PDRN方向.*\n2. 杏仁酸方向/s);
  menu.bind('om_menu');
  assert.match((await s.route('2',b,{parent_id:'om_menu'})).notice,/待选列表/);
  assert.equal(s.images.length,0);
  assert.match(await s.run('2',a,{parent_id:'om_menu'}),/已生成/);
  assert.equal(s.images.length,1);
  assert.match(s.images[0].context,/杏仁酸/);assert.doesNotMatch(s.images[0].context,/PDRN/);
  assert.deepEqual(s.images[0].preferences,{});
  assert.match((await s.route('2')).notice,/待选列表/);
  assert.equal(s.images.length,1);
});
test('explicit new discussion, semantic follow-up, uncertain choice expiration and 14-day retention',async t=>{
  const s=fixture(t);
  const first=await s.route('抗衰',a,{message_id:'om_root'});
  s.advance(100);
  const second=await s.route('新开一个话题 美白',a,{parent_id:'om_root'});
  assert.notEqual(first.key,second.key);
  assert.equal(second.text,'美白');
  s.classify=async(msg,titles)=>{assert.deepEqual(titles,['美白','抗衰']);return 2;};
  assert.equal((await s.route('能不能把抗衰的改得更短？')).key,first.key);
  assert.match((await s.route('继续')).notice,/哪个话题/);
  s.advance(600001);
  assert.match((await s.route('1')).notice,/待选列表/);
  assert.match((await s.route('继续',b)).notice,/没有找到/);
  s.advance(retention);
  assert.match((await s.route('继续',a,{root_id:'om_root'})).notice,/没有找到/);
});
test('one thread queues across participants, different topics can answer concurrently',async t=>{
  const s=fixture(t),gate=Promise.withResolvers(),start=[];
  const run=async(msg,user,thread_id)=>{
    const r=await s.route(msg,user,{thread_id});
    return s.team.schedule(r.key,r.text,undefined,async()=>{start.push(msg);if(msg==='甲') await gate.promise;});
  };
  const tasks=[run('甲',a,'omt_1'),run('乙',b,'omt_1'),run('丙',a,'omt_2')];
  await tick();assert.deepEqual(start,['甲','丙']);
  gate.resolve();await Promise.all(tasks);assert.deepEqual(start,['甲','丙','乙']);
});
test('a changed topic invalidates pending generation and an explicit new need never reuses a selection',async t=>{
  const s=fixture(t);
  await s.run('方向甲',a,{message_id:'om_a'});
  s.advance(100);
  await s.run('方向乙');
  assert.match(await s.run('帮我生图'),/哪个话题/);
  await s.run('换一种拍法',b,{parent_id:'om_a'});
  assert.match(await s.run('2'),/未执行/);
  assert.equal(s.images.length,0);
  assert.match(await s.run('新开一个话题，帮我生图'),/没有找到/);
  assert.equal(s.images.length,0);
});
test('native topic replies stay in thread and reply to the streaming card continues its exact topic',async t=>{
  const s=fixture(t);
  const progressFor=send=>{
    let opening;
    return {stage(){},begin(){opening??=send({schema:'2.0'});},async finish(){await opening;return !!opening;}};
  };
  const events=handlers({...s.team,report:s.report,reply:s.reply,progressFor});
  const send=async(user,text,opts)=>{
    await events['im.message.receive_v1']({tenant_key:tenant,app_id:appId,
      sender:{sender_type:'user',sender_id:{open_id:user},tenant_key:tenant},message:s.message(text,opts)});
    await tick();
  };
  await send(a,'抗衰',{thread_id:'omt_example'});
  assert.equal(s.sent[0].data.reply_in_thread,true);
  await send(b,'继续',{parent_id:'om_bot1'});
  assert.equal(s.calls.at(-1).history[0].question,'抗衰');
  assert.equal(s.sent.length,2);
});
