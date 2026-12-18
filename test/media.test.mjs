import test from 'node:test';
import assert from 'node:assert/strict';
import {europePMC} from '../src/literature.mjs';
import {sendGloss} from '../src/media.mjs';
import {createScience} from '../src/science.mjs';
import {handlers} from '../src/events.mjs';

test('Europe PMC filters non-topic matches and rejects arbitrary search text',async()=>{
 const paper={source:'MED',id:'123',title:'Acne study',abstractText:'Topical mandelic acid for acne'};
 const get=async url=>{
  assert.equal(url.hostname,'www.ebi.ac.uk');
  return {ok:true,json:async()=>({resultList:{result:[paper,{...paper,title:'Extraction with ionic liquids'},{...paper,source:'PPR'},{...paper,abstractText:'something else'}]}})};
 };
 assert.deepEqual((await europePMC({terms:['杏仁酸','粉刺']},undefined,get)).map(p=>p.id),['123']);
 await assert.rejects(europePMC({terms:['项目隐私']},undefined,get),/invalid_terms/);
});
test('gloss delivers the bundled file and checks reply',async()=>{
 const client={im:{file:{create:async({data})=>{
  assert.equal(data.file_type,'stream');
  assert.ok(data.file.includes('<canvas>'));
  return {file_key:'key'};
 }}}};
 await sendGloss(client,async(k,t,d)=>{assert.equal(t,'file');assert.equal(d.file_key,'key');return {code:0}});
 await assert.rejects(sendGloss(client,async()=>({code:1})),/delivery/);
});
test('video stays behind identity checks and isolated image-only analysis',async()=>{
 let called=0;
 const video=async()=>{called++;return {times:[0],seconds:1,images:[{}]}};
 const s=createScience({check:async()=>'user',ask:async(p,cb,r)=>{
  assert.deepEqual(r.tools,[]);assert.equal(r.images.length,1);return {answer:'镜头一'};
 }});
 await s('other','视频',undefined,undefined,{video});
 assert.equal(called,0);
 assert.match(await s('user','视频',undefined,undefined,{video}),/镜头一/);
 assert.equal(called,1);
});
test('private media resolves only its own resource',async()=>{
 const done=Promise.withResolvers();
 const h=handlers({report:()=>{},schedule:(_k,_t,_p,run)=>run(),video:(id,k)=>[id,k],
  respond:async(a,b,c,d,meta)=>{done.resolve(meta.video());return 'ok'},reply:async()=>({code:0})});
 await h['im.message.receive_v1']({message:{chat_type:'p2p',message_type:'media',message_id:'m',content:'{"file_key":"key"}'},sender:{sender_type:'user',sender_id:{open_id:'u'}}});
 assert.deepEqual(await done.promise,['m','key']);
});
