import test from 'node:test';
import assert from 'node:assert/strict';
import {createScience} from '../src/science.mjs';
import {handlers} from '../src/events.mjs';

test('ordinary selection uses the correct library entry with automatic format',async()=>{
 const marks=[],sent=[];
 const db={table:'ideas',base:'base',flush:async()=>false,
  list:async()=>['水滴','底妆'].map((brief,i)=>({id:i,brief,signature:brief})),
  ready:async ref=>({id:ref.id,brief:ref.signature}),mark:async(id,r)=>marks.push(r.id)};
 const s=createScience({openLibrary:()=>db,check:async()=>'me',generate:async p=>Buffer.from(p.context),
  ask:async(p,cb,r)=>{
   const tool=r.tools.find(t=>t.name==='visual_demo');
   if(tool)await tool.execute('call',{format:'image',brief:'底妆卡粉微距'});
   return {answer:'讨论',usage:{}};
  }});
 const run=q=>s('me',q,undefined,async b=>sent.push(b.toString()));
 assert.match(await run('看看灵感库'),/底妆/);
 assert.match(await run('就第二个，做个Demo'),/GPT Image/);
 assert.deepEqual(marks,[1]);assert.deepEqual(sent,['底妆']);
 await run('先不生成，聊聊依据');
 assert.equal(sent.length,1);
});
test('natural scene delivery uses generated design',async()=>{
 const sent=[];
 const s=createScience({check:async()=>'me',ask:async(p,cb,r)=>{
  if(p.brief)return {answer:JSON.stringify({title:'润湿',before:'初始',after:'展开',note:'示意',objects:[{shape:'drop',color:'#23abcd',at:[0,0,0],size:[1,1,1],endSize:[2,1,2]}]})};
  await r.tools.find(t=>t.name==='visual_demo').execute('demo',{format:'three',brief:'水滴铺展'});
  return {answer:'提交',usage:{}};
 }});
 const answer=await s('me','帮我做个能拖动的水滴铺展过程',undefined,undefined,{actor:'me',gloss:async b=>sent.push(b)});
 assert.match(answer,/Three.js/);assert.ok(sent[0].includes('canvas'));
});
test('menu responds to known clicks and only to the operator',async()=>{
 const sent=[];
 const click=handlers({appId:'app',menuReply:async p=>{sent.push(p);return {code:0}},report:()=>{}})['application.bot.menu_v6'];
 const e={app_id:'app',event_id:'abc',operator:{operator_id:{open_id:'ou_x'}},event_key:'dw_topics'};
 await click({...e,event_key:'other'});await click({...e,app_id:'x'});await click(e);
 assert.equal(sent.length,1);assert.equal(sent[0].data.receive_id,'ou_x');
});

test('internal selection and copy review do not expose the demo tool',async()=>{
 const tools=[];
 const s=createScience({check:async()=>'me',ask:async(p,cb,r)=>{
   tools.push(r.tools.some(t=>t.name==='visual_demo'));
   return {answer:'同一区域复拍，先核对定位误差。',usage:{}};
 }});
 for(const q of ['选第二个','就第 2 个吧','确认方向，只写文案','选第二个，做个Demo']){
  await s('me',q,undefined,async()=>assert.fail('unexpected delivery'));
 }
 assert.deepEqual(tools,[false,false,false,true]);
});
