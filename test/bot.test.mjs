import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Lark from '@larksuiteoapi/node-sdk';
import { handlers } from '../src/events.mjs';
const tick = () => new Promise(resolve => setImmediate(resolve));
const msg = { message_id: 'om_fake', chat_type: 'p2p', message_type: 'text', content: '{"text":"/ping"}' };
const sender = { sender_type: 'user' };
function fixture(reply) {
  const reports = [], requests = [];
  const events = handlers({report: x=>reports.push(x), reply: p => { requests.push(p); return reply?.() ?? {code:0}; }});
  const send = (update={}, from=sender) => events['im.message.receive_v1']({ message:{...msg,...update}, sender:from });
  return { events, reports, requests, send };
}
test('SDK dispatches a test message and returns the verified callback toast', async () => {
  const f=fixture();
  const dispatcher = new Lark.EventDispatcher({ loggerLevel:Lark.LoggerLevel.error }).register(f.events);
  const invoke=(type,event)=>dispatcher.invoke({schema:'2.0',header:{event_type:type,event_id:'fake'+type},event},{needCheck:true});
  await invoke('im.message.receive_v1',{message:msg,sender});
  await tick();
  assert.equal(f.requests.length,1);
  const card=JSON.parse(f.requests[0].data.content);
  assert.equal(card.schema,'2.0');
  const value=card.body.elements[1].behaviors[0].value;
  const res=await invoke('card.action.trigger',{action:{value}});
  assert.equal(res.toast.type,'success');
  assert.deepEqual(f.reports,['test_received','test_replied','callback_verified']);
});
test('same message delivered twice yields one reply',async()=>{
  const f=fixture();
  await Promise.all([f.send(),f.send()]);
  await tick();
  assert.equal(f.requests.length,1);
});
test('no group, user document, bot, ordinary text, bad JSON or unrelated button',async()=>{
  const f=fixture();
  await f.send({chat_type:'group'});
  await f.send({message_type:'file'});
  await f.send({}, {sender_type:'app'});
  await f.send({content:'{"text":"ordinary"}'});
  await f.send({content:'bad'});
  assert.equal(await f.events['card.action.trigger']({action:{}}),undefined);
  await tick();
  assert.equal(f.requests.length,0);
  assert.equal(f.reports.length,0);
});
test('failed send can retry without logging inputs',async()=>{
  const f=fixture(()=>{throw Error('private')});
  await f.send(); await tick(); await f.send(); await tick();
  assert.equal(f.requests.length,2);
  assert.equal(f.requests[0].data.uuid,f.requests[1].data.uuid);
  assert.equal(f.reports.at(-1),'reply_failed');
});
