import test from 'node:test';
import assert from 'node:assert/strict';
import {handlers} from '../src/events.mjs';
import {createTeam} from '../src/team.mjs';
import {messageImage} from '../src/media.mjs';

test('group post routes its question and only loads the attached image for this turn',async()=>{
 const calls=[],downloads=[];
 const team=createTeam({appId:'app',account:async()=>({openId:'ou_a',tenant:'t'}),check:async()=>'ou_a',openLibrary:()=>undefined,
 ask:async(p,cb,r)=>{calls.push([p.question,r.images?.[0]?.data]);return {answer:'内容',usage:{steps:1,total:1}}}});
 const events=[];
 const h=handlers({appId:'app',report:e=>events.push(e),respond:team.respond,
 routeGroup:async m=>({key:'group:app:t:oc_room:one',text:JSON.parse(m.content).text}),
 image:async(id,keys)=>{downloads.push([id,keys]);return Buffer.from('jpeg')},
 reply:async()=>({code:0,data:{message_id:'answer'}}),
 progressFor:()=>({begin(){},stage(){},text(){},meta(){},finish:async()=>true,receipt:()=>({})})});
 await h['im.message.receive_v1']({app_id:'app',tenant_key:'t',sender:{sender_type:'user',sender_id:{open_id:'ou_a'}},message:{
 chat_type:'group',chat_id:'oc_room',mentions:[{key:'@bot'}],message_id:'msg',message_type:'post',
 content:JSON.stringify({content:[[{tag:'img',image_key:'img_a'}],[{tag:'at',user_id:'@bot'},{tag:'text',text:'分析两组拉曼实验'}]]})}});
 for(let i=0;i<200&&!calls.length;i++)await new Promise(r=>setTimeout(r,12));
 assert.deepEqual(downloads,[['msg',['img_a']]],events.join(','));
 assert.deepEqual(calls,[['分析两组拉曼实验',Buffer.from('jpeg').toString('base64')]]);
 await assert.rejects(messageImage(null,'msg',['img_a','img_b']),/image_count/);
});
