import {test} from 'node:test';
import assert from 'node:assert/strict';
import {model,provider} from '../src/bridge.mjs';
import {piStream} from '../src/agent.mjs';
import {createProgress,display,cardJson} from '../src/stream-card.mjs';
import {handlers} from '../src/events.mjs';
import {createScience} from '../src/science.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const start={type:'message_start',message:{role:'assistant',provider,model}};
const delta=(text,type='text_delta')=>({type:'message_update',assistantMessageEvent:{type,contentIndex:1,delta:text}});
test('Pi SDK forwards only public answer text and preserves Unicode separators',()=>{
  const answers=[],parse=piStream(x=>answers.push(x));
  const events=[delta('ignored'),start,delta('private','thinking_delta'),delta('工具','toolcall_delta'),
    delta('第'),delta('一\u2028行'),{type:'message_end'},delta('ignored'),
    {...start,message:{...start.message,model:'unrequested'}},delta('no')];
  for(const e of events) parse(e);
  assert.deepEqual(answers,['第','第一\u2028行']);
});

function setup(overrides={}){
  const calls=[],reports=[];
  const ok={code:0};
  const api={card:{
    create:async p=>{calls.push(['create',JSON.parse(p.data.data)]);return {code:0,data:{card_id:'test'}}},
    settings:async p=>{calls.push(['settings',p.data]);return ok},
    update:async p=>{calls.push(['update',p.data]);return ok}
  },cardElement:{content:async p=>{calls.push(['content',p.data]);return ok}}};
  const send=async p=>{calls.push(['send',p]);return {code:0,data:{message_id:'test'}}};
  const patch=async p=>{calls.push(['patch',p]);return ok};
  const report=name=>reports.push(name);
  const progress=createProgress({api,send,patch,report,interval:0,...overrides});
  return {progress,calls,reports,api,report,patch};
}
test('a short answer finalized before a delayed refresh counts its first successful delivery once',async()=>{
 const {progress:p,reports}=setup({interval:10000});
 p.begin();p.stage('正在分析');await tick();
 p.stage('核对');p.text('简短结论');
 assert.equal(await p.finish('简短结论'),true);
 assert.equal(reports.filter(x=>x==='first_text_sent').length,1);
});
test('initial acknowledgement, cumulative text, links and finalized stream are ordered',async()=>{
  const {progress:p,calls}=setup();
  p.begin();p.stage('正在分析');await tick();
  assert.equal(calls[0][1].header.template,'green');
  assert.match(calls[0][1].header.title.content,/达尔肤思考中 - 0s/);
  assert.equal(calls[1][1].type,'card');
  p.text('光');await tick();p.text('光泽');await tick();
  await p.finish('光泽\n\n本轮读取的飞书资料\n[1] 资料\nhttps://example.feishu.cn/wiki/ab');
  const writes=calls.slice(2);
  assert.deepEqual(writes.map(x=>x[1].sequence),[1,2,3,4,5,6]);
  const card=i=>JSON.parse(writes.at(i)[1].card.data);
  assert.equal(card(1).body.elements.at(-1).content,'光');
  assert.equal(card(2).body.elements.at(-1).content,'光泽');
  assert.match(card(3).body.elements.at(-1).content,/\[1\. 资料\]\(https:/);
  assert.equal(JSON.parse(writes.at(-2)[1].settings).config.streaming_mode,false);
  assert.equal(card(-1).header,undefined);
  assert.equal(card(-1).config.streaming_mode,false);
  assert.doesNotMatch(display('<at id=all>all</at> ![img](https://example.com)'),/<at|!\[/);
});
test('pending writes cannot replace final content or race finalization',async()=>{
  const {api,progress:p,calls}=setup();
  let unblock;
  const original=api.card.update;
  api.card.update=async value=>{
    api.card.update=original;
    await new Promise(r=>{unblock=r});
    return original(value);
  };
  p.begin();await tick();p.text('first');p.text('later');
  const closing=p.finish('final');
  assert.equal(calls.length,2);
  unblock();assert.equal(await closing,true);
  assert.deepEqual(calls.map(x=>x[0]),['create','send','update','update','settings','update']);
  assert.equal(JSON.parse(calls.at(-1)[1].card.data).body.elements[0].content,'final');
});
test('CardKit failures degrade to regular edits, then text if delivery is unavailable',async()=>{
  const f=setup();
  f.api.card.create=async()=>{throw Error()};
  f.progress.begin();await tick();
  assert.equal(await f.progress.finish('done'),true);
  assert.equal(f.calls.at(-1)[0],'patch');
  const g=setup({send:async()=>({code:404})});
  g.progress.begin();
  assert.equal(await g.progress.finish('done'),false);
  const h=setup();
  h.api.card.settings=async()=>{throw Error()};
  h.progress.begin();
  assert.equal(await h.progress.finish('done'),true);
  assert.equal(h.calls.at(-1)[0],'update');
});
test('no progress for a different account, one live reply for the authorized user',async()=>{
  const f=setup(),sent=[];
  let release;
  const respond=createScience({appId:'app',check:async()=>'me',
    ask:async(payload,onText)=>{onText('正文');await new Promise(r=>{release=r});return {answer:'正文完成',usage:{}}}});
  const h=handlers({respond,report:f.report,reply:async p=>{sent.push(p);return {code:0,data:{message_id:'id'}}},
    progressFor:send=>createProgress({api:f.api,patch:f.patch,report:f.report,send,interval:0})});
  const send=id=>h['im.message.receive_v1']({
    message:{message_id:id,chat_type:'p2p',message_type:'text',content:'{"text":"你好"}'},
    sender:{sender_type:'user',sender_id:{open_id:id}}
  });
  await send('other');await tick();assert.equal(sent.length,0);
  await send('me');await tick();assert.equal(sent.length,1);
  assert.equal(sent[0].data.msg_type,'interactive');
  assert.ok(f.reports.includes('first_text_sent'));
  release();await tick();assert.equal(sent.length,1);
  assert.ok(f.reports.includes('progress_finished'));
});
test('plan button opens a live card and streams before the final document link',async()=>{
 const tickMs=()=>new Promise(resolve=>setTimeout(resolve,5));
 async function until(check,limit=200){
  for(let i=0;i<limit;i++){const value=check();if(value)return value;await tickMs();}
  throw Error('timed out');
 }
 const sent=[],updates=[],created=[];
 let nextId=0;
 const api={card:{
  create:async p=>{
   const card=JSON.parse(p.data.data);created.push(card);
   return {code:0,data:{card_id:'card-'+(++nextId)}};
  },
  settings:async()=>({code:0}),
  update:async p=>{updates.push(JSON.parse(p.data.card.data));return {code:0};}
 }};
 let releaseStream,streamStarted,calls=0;
 const started=new Promise(resolve=>{streamStarted=resolve;});
 const respond=async(id,text,progress)=>{
  calls++;
  if(calls===1){progress.begin();progress.actions(['生成试拍方案'],'DW-plan');return '已生成图片';}
  assert.equal(text,'生成试拍方案');
  progress.text('第一段');
  streamStarted();
  await new Promise(resolve=>{releaseStream=resolve;});
  return '试拍文档已创建\nhttps://example.feishu.cn/docx/demo\n\n第一段\n第二段';
 };
 const h=handlers({respond,report:()=>{},reply:async params=>{
  sent.push(params);return {code:0,data:{message_id:'msg-'+sent.length}};
 },progressFor:send=>createProgress({api,send,patch:async()=>({code:0}),report:()=>{},interval:0})});
 h['im.message.receive_v1']({
  message:{message_id:'in-1',chat_id:'chat-1',chat_type:'p2p',message_type:'text',content:'{"text":"生成效果图"}'},
  sender:{sender_type:'user',sender_id:{open_id:'ou_user'}}
 });
 const button=await until(()=>{
  for(const card of updates){
   const group=card.body?.elements?.find(e=>e.tag==='column_set');
   const value=group?.columns?.[0]?.elements?.[0]?.behaviors?.[0]?.value;
   if(value?.action==='workflow')return value.token;
  }
 });
 const before=sent.length;
 const reply=await h['card.action.trigger']({action:{value:{action:'workflow',token:button}},
  operator:{open_id:'ou_user'},context:{open_chat_id:'chat-1'}});
 assert.equal(reply.toast.type,'success');
 await started;
 const live=await until(()=>updates.find(card=>card.header&&card.body.elements.at(-1)?.content==='第一段'));
 assert.match(live.header.title.content,/达尔肤思考中/);
 assert.ok(sent.length>before);
 assert.equal(sent.at(-1).data.msg_type,'interactive');
 releaseStream();
 const final=await until(()=>updates.find(card=>card.config?.streaming_mode===false&&
  card.body.elements.at(-1)?.content?.includes('https://example.feishu.cn/docx/demo')));
 assert.match(final.body.elements.at(-1).content,/第一段\n第二段/);
});
test('public steps collapse, answers remain open, and the header disappears when finished',()=>{
  const long='中间步骤'.repeat(160);
  const card=cardJson({steps:[long],text:'最终答复',live:false});
  assert.equal(card.body.elements[0].tag,'collapsible_panel');
  assert.equal(card.body.elements[0].expanded,false);
  assert.equal(card.body.elements[1].content,'最终答复');
  assert.equal(card.header,undefined);
  const many=cardJson({steps:Array(70).fill(long),text:'结果',seconds:61});
  assert.ok(Buffer.byteLength(JSON.stringify(many))<30000);
  assert.match(many.header.title.content,/61s/);
  assert.match(display('[P1] 研究\nhttps://pubmed.ncbi.nlm.nih.gov/1234/'),/\[P1\. 研究\]\(https:/);
});
