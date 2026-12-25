import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnswerFeedback} from '../src/feedback.mjs';
import {feedbackElements,standaloneFeedbackCard,withFeedbackState} from '../src/feedback-card.mjs';
import {handlers,replyParts} from '../src/events.mjs';
import {createScience} from '../src/science.mjs';
import {createProgress} from '../src/stream-card.mjs';

const xor=async value=>Buffer.from(value.map(byte=>byte^0xa5));
const baseCard=()=>({
  schema:'2.0',config:{update_multi:true,streaming_mode:false},
  body:{elements:[{tag:'markdown',content:'最终回答'}]}
});

test('answer feedback is scoped, idempotent and keeps reasons after a retry',async t=>{
  let clock=1_000_000;
  const ratings=createAnswerFeedback({file:':memory:',crypt:xor,now:()=>clock,model:'test-model',provider:'test'});
  t.after(()=>ratings.close());
  const id=ratings.id();
  assert.match(id,/^FB-[a-f0-9]{12}$/);
  const card=withFeedbackState(baseCard(),{id,kind:'answer',state:'initial'});
  await ratings.capture({
    id,kind:'answer',question:'为什么烟酰胺不耐受？',answer:'最终回答',chatId:'chat-a',requesterId:'ou_a',
    cardMessageId:'msg-a',card,meta:{taskId:'task-a',references:3}
  });
  assert.equal((await ratings.rate({id,operator:'ou_b',chatId:'chat-a',messageId:'msg-a',vote:'down'})).status,'forbidden');
  assert.equal((await ratings.rate({id,operator:'ou_a',chatId:'chat-b',messageId:'msg-a',vote:'down'})).status,'forbidden');
  assert.equal((await ratings.rate({id,operator:'ou_a',chatId:'chat-a',messageId:'other',vote:'down'})).status,'forbidden');
  const down=await ratings.rate({id,operator:'ou_a',chatId:'chat-a',messageId:'msg-a',vote:'down'});
  assert.equal(down.status,'ok');
  assert.match(JSON.stringify(down.card),/已记录：需改进/);
  assert.match(JSON.stringify(down.card),/不选也可以/);
  assert.match(JSON.stringify(down.card),/跳过原因/);
  assert.match(JSON.stringify(down.card),/太基础\/浅/);
  assert.equal((await ratings.chooseReason({id,operator:'ou_a',chatId:'chat-a',messageId:'msg-a',reason:'fake'})).status,'invalid');
  const chosen=await ratings.chooseReason({id,operator:'ou_a',chatId:'chat-a',messageId:'msg-a',reason:'too_basic'});
  assert.equal(chosen.status,'ok');
  assert.match(JSON.stringify(chosen.card),/需改进.*太基础/);
  const retry=await ratings.rate({id,operator:'ou_a',chatId:'chat-a',messageId:'msg-a',vote:'down'});
  assert.match(JSON.stringify(retry.card),/太基础\/浅/,'retry must not clear my selected reason');
  const summary=await ratings.summary();
  assert.equal(summary.rated,1);
  assert.equal(summary.down,1);
  assert.equal(summary.reasons[0].code,'too_basic');
  const up=await ratings.rate({id,operator:'ou_a',chatId:'chat-a',messageId:'msg-a',vote:'up'});
  assert.equal(up.status,'ok');
  assert.match(JSON.stringify(up.card),/已记录：.*有帮助/);
  assert.equal((await ratings.summary()).up,1);
  assert.equal((await ratings.summary()).down,0);
});

test('an unsatisfactory rating can skip reasons and keep the result recorded',async t=>{
  const ratings=createAnswerFeedback({file:':memory:',crypt:xor});
  t.after(()=>ratings.close());
  const id=ratings.id();
  await ratings.capture({
    id,kind:'image',question:'生成一张皮肤屏障图',answer:'图已发送',chatId:'chat',requesterId:'ou_a',
    cardMessageId:'msg',card:standaloneFeedbackCard({id,kind:'image'})
  });
  const down=await ratings.rate({id,operator:'ou_a',chatId:'chat',messageId:'msg',vote:'down'});
  assert.match(JSON.stringify(down.card),/跳过原因/);
  const skipped=await ratings.skipReason({id,operator:'ou_a',chatId:'chat',messageId:'msg'});
  assert.equal(skipped.status,'ok');
  assert.match(JSON.stringify(skipped.card),/原因不是必填/);
  assert.doesNotMatch(JSON.stringify(skipped.card),/塑料感\/不写实/);
  assert.equal((await ratings.summary()).down,1);
  assert.equal((await ratings.detail({id,operator:'ou_a',admin:true})).record.reason,null);
});

test('visual kinds use visual reasons and notes remain encrypted until an authorized read',async t=>{
  let clock=1_000_000,encrypted=0,decrypted=0;
  const crypt=async(value,decrypt)=>{if(decrypt)decrypted++;else encrypted++;return xor(value)};
  const ratings=createAnswerFeedback({file:':memory:',crypt,now:()=>clock,model:'test-model'});
  t.after(()=>ratings.close());
  const id=ratings.id();
  const card=standaloneFeedbackCard({id,kind:'three'});
  await ratings.capture({
    id,kind:'three',question:'做一个透皮吸收动效',answer:'已发送三维动效',chatId:'chat',requesterId:'ou_a',
    card,meta:{taskId:'task'}
  });
  const reasons=feedbackElements({id,kind:'three',state:'reasons'});
  assert.match(JSON.stringify(reasons),/塑料感\/不写实/);
  assert.doesNotMatch(JSON.stringify(feedbackElements({id,kind:'answer',state:'reasons'})),/塑料感/);
  await ratings.rate({id,operator:'ou_a',chatId:'chat',messageId:'',vote:'down'});
  const chosen=await ratings.chooseReason({id,operator:'ou_a',chatId:'chat',messageId:'',reason:'fake'});
  assert.match(JSON.stringify(chosen.card),/塑料感\/不写实/);
  assert.equal((await ratings.note({id,operator:'ou_a',text:'镜头没有显示吸收过程'})).status,'ok');
  assert.equal((await ratings.note({id,operator:'ou_a',text:'x'})).status,'invalid');
  assert.equal((await ratings.detail({id,operator:'ou_b',admin:false})).status,'forbidden');
  const details=await ratings.detail({id,operator:'ou_b',admin:true});
  assert.equal(details.snapshot.notes[0].text,'镜头没有显示吸收过程');
  assert.equal(details.snapshot.answer,'已发送三维动效');
  assert.equal(encrypted,2,'capture and note are the only content writes');
  assert.ok(decrypted>=3,'rating, detail and note verification decrypt as needed');
  clock+=181*24*60*60*1000;
  assert.equal((await ratings.rate({id,operator:'ou_a',chatId:'chat',messageId:'',vote:'up'})).status,'expired');
  await ratings.summary();
  assert.equal((await ratings.summary()).total,0);
});

test('feedback callback returns an updated card only for the requester and original chat',async t=>{
  const ratings=createAnswerFeedback({file:':memory:',crypt:xor});
  t.after(()=>ratings.close());
  const id=ratings.id();
  await ratings.capture({
    id,kind:'image',question:'画一个皮肤屏障示意',answer:'已生成并发送一张示意图',chatId:'chat',
    requesterId:'ou_a',cardMessageId:'msg',card:standaloneFeedbackCard({id,kind:'image'})
  });
  const h=handlers({
    appId:'cli_app',ratings,report:()=>{},reply:async()=>({code:0,data:{message_id:'x'}}),
    respond:async()=>{throw Error('model must not run for feedback callbacks')}
  });
  const wrong=await h['card.action.trigger']({
    action:{value:{action:'feedback',id,v:'up'}},operator:{open_id:'ou_b'},
    context:{open_chat_id:'chat',open_message_id:'msg'}
  });
  assert.equal(wrong.toast.type,'warning');
  assert.equal(wrong.card,undefined);
  const down=await h['card.action.trigger']({
    action:{value:{action:'feedback',id,v:'down'}},operator:{open_id:'ou_a'},
    context:{open_chat_id:'chat',open_message_id:'msg'}
  });
  assert.equal(down.toast.type,'success');
  assert.equal(down.card.type,'raw');
  assert.match(JSON.stringify(down.card.data),/科学性可疑/);
  const skipped=await h['card.action.trigger']({
    action:{value:{action:'feedback',id,v:'skip'}},operator:{open_id:'ou_a'},
    context:{open_chat_id:'chat',open_message_id:'msg'}
  });
  assert.equal(skipped.toast.type,'success');
  assert.match(JSON.stringify(skipped.card.data),/原因不是必填/);
  const saved=await h['card.action.trigger']({
    action:{value:{action:'feedback',id,v:'reason',r:'science'}},operator:{open_id:'ou_a'},
    context:{open_chat_id:'chat',open_message_id:'msg'}
  });
  assert.equal(saved.toast.type,'success');
  assert.match(JSON.stringify(saved.card.data),/已记录.*科学性可疑/);
});

test('feedback commands stay out of Pi and expose private aggregate/detail to the owner',async t=>{
  const ratings=createAnswerFeedback({file:':memory:',crypt:xor});
  t.after(()=>ratings.close());
  const id=ratings.id();
  await ratings.capture({
    id,kind:'research',question:'原问题',answer:'公开回答正文',chatId:'chat',requesterId:'ou_me',
    cardMessageId:'msg',card:baseCard()
  });
  await ratings.rate({id,operator:'ou_me',chatId:'chat',messageId:'msg',vote:'down'});
  await ratings.chooseReason({id,operator:'ou_me',chatId:'chat',messageId:'msg',reason:'evidence'});
  let called=0;
  const service=createScience({
    ratings,check:async()=> 'ou_me',ask:async()=>{called++;return {answer:'unexpected'}}
  });
  assert.match(await service('ou_me','/反馈 '+id+' 引用页码不一致',null,undefined,{actor:'ou_me',admin:true}),/已补充到反馈/);
  const detail=await service('ou_me','/反馈 '+id,null,undefined,{actor:'ou_me',admin:true});
  assert.match(detail,/原问题/);
  assert.match(detail,/引用页码不一致/);
  const summary=await service('ou_me','/反馈 统计',null,undefined,{actor:'ou_me',admin:true});
  assert.match(summary,/需改进 1/);
  assert.match(summary,/依据可疑/);
  assert.doesNotMatch(summary,/原问题/);
  assert.equal(called,0);
});

test('final streamed delivery attaches feedback once without an extra model path',async t=>{
  const ratings=createAnswerFeedback({file:':memory:',crypt:xor});
  t.after(()=>ratings.close());
  const sent=[],updates=[],patches=[];
  const api={card:{
    create:async()=>({code:0,data:{card_id:'card-1'}}),
    settings:async()=>({code:0}),
    update:async params=>{updates.push(JSON.parse(params.data.card.data));return {code:0}}
  }};
  const h=handlers({
    appId:'cli_app',ratings,report:()=>{},
    respond:async(id,text,progress)=>{
      progress.begin();
      progress.meta({kind:'image',taskId:'DW-task',qa:'passed'});
      return '已生成并发送 1 张 AI 示意图。';
    },
    reply:async params=>{
      sent.push(params);
      if(params.data.msg_type==='text')patches.push(JSON.parse(params.data.content));
      return {code:0,data:{message_id:'answer-msg'}};
    },
    progressFor:send=>createProgress({api,send,patch:async p=>{patches.push(JSON.parse(p.data.content));return {code:0}},report:()=>{},interval:0})
  });
  await h['im.message.receive_v1']({
    message:{message_id:'in-1',chat_id:'chat-1',chat_type:'p2p',message_type:'text',content:'{"text":"/生图 皮肤屏障示意"}'},
    sender:{sender_type:'user',sender_id:{open_id:'ou_user'}}
  });
  let summary;
  for(let i=0;i<100;i++){
    summary=await ratings.summary();
    if(summary.total)break;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(summary.total,1);
  const final=updates.find(card=>card.config?.streaming_mode===false);
  const feedback=final.body.elements.filter(el=>String(el.element_id||'').startsWith('feedback_'));
  assert.equal(feedback.length,2);
  assert.equal(feedback.flatMap(el=>el.columns||[]).flatMap(col=>col.elements||[]).filter(el=>el.behaviors?.[0]?.value?.action==='feedback').length,2);
  assert.equal(sent.filter(x=>x.data.msg_type==='interactive').length,1,'embedded controls do not send a second card');
  const id=feedback.find(el=>el.tag==='column_set').columns[0].elements[0].behaviors[0].value.id;
  const result=await h['card.action.trigger']({
    action:{value:{action:'feedback',id,v:'down'}},operator:{open_id:'ou_user'},
    context:{open_chat_id:'chat-1',open_message_id:'answer-msg'}
  });
  assert.equal(result.toast.type,'success');
  assert.match(JSON.stringify(result.card.data),/科学性可疑/);
});

test('a multi-message answer receives one feedback card only after every part is sent',async t=>{
  const ratings=createAnswerFeedback({file:':memory:',crypt:xor});
  t.after(()=>ratings.close());
  const sent=[],updates=[],text=[];
  const api={card:{
    create:async()=>({code:0,data:{card_id:'card-long'}}),
    settings:async()=>({code:0}),
    update:async params=>{updates.push(JSON.parse(params.data.card.data));return {code:0}}
  }};
  const answer='长回答内容。'.repeat(4000);
  const h=handlers({
    appId:'cli_app',ratings,report:()=>{},
    respond:async(id,question,progress)=>{
      progress.begin();
      progress.meta({kind:'research'});
      return answer;
    },
    reply:async params=>{
      sent.push(params);
      if(params.data.msg_type==='text')text.push(JSON.parse(params.data.content).text);
      return {code:0,data:{message_id:'answer-long'}};
    },
    progressFor:send=>createProgress({api,send,patch:async()=>({code:0}),report:()=>{},interval:0})
  });
  await h['im.message.receive_v1']({
    message:{message_id:'in-long',chat_id:'chat-long',chat_type:'p2p',message_type:'text',content:'{"text":"解释皮肤屏障"}'},
    sender:{sender_type:'user',sender_id:{open_id:'ou_user'}}
  });
  for(let i=0;i<100;i++){
    if((await ratings.summary()).total)break;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  const final=updates.find(card=>card.config?.streaming_mode===false);
  assert.equal(final.body.elements.some(el=>String(el.element_id||'').startsWith('feedback_')),false);
  assert.equal(text.length,replyParts(answer).length-1,'only the remaining long-answer text is sent outside the live card');
  const standaloneAt=sent.findLastIndex(x=>x.data.msg_type==='interactive'&&x.data.content.includes('"action":"feedback"'));
  const standalone=standaloneAt>=0?JSON.parse(sent[standaloneAt].data.content):null;
  assert.ok(standalone,'feedback follows the complete long answer');
  const lastTextAt=sent.findLastIndex(x=>x.data.msg_type==='text');
  assert.ok(standaloneAt>lastTextAt,'feedback is sent after every text part');
  assert.equal((await ratings.summary()).total,1);
});

test('science marks research and generated results for the outer delivery layer',async()=>{
  let meta={};
  const progress={begin(){},stage(){},detail(){},text(){},fail(){},meta(value){Object.assign(meta,value)}};
  const science=createScience({check:async()=> 'me',ask:async()=>({answer:'皮肤屏障由角质形成细胞和脂质共同构成。',usage:{}})});
  await science('me','解释皮肤屏障',progress,async()=>{}, {actor:'me'});
  assert.equal(meta.kind,'research');
  meta={};
  const image=createScience({check:async()=> 'me',generate:async()=>Buffer.from('png'),review:async()=>''});
  await image('me','/生图 一个屏障示意',progress,async()=>{}, {actor:'me'});
  assert.equal(meta.kind,'image');
  assert.equal(meta.format,'image');
});
