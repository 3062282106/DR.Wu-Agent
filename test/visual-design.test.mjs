import test from 'node:test';
import assert from 'node:assert/strict';
import {selectDesign,applyDesign,reviseParameters} from '../src/visual-design.mjs';
import {renderSet} from '../src/production.mjs';
import {createAnswerFeedback} from '../src/feedback.mjs';
import {frameHints} from '../src/review.mjs';
import {createCanvas} from '@napi-rs/canvas';
const brief='拉曼渗透实验，左右同步对照离体人皮，分层信号分布的时间点';
test('retrieve one relevant example; prefer matching medium, preserve explicit direction',()=>{
 const g=selectDesign('three',brief);
 assert.equal(g.id,'section-depth');
 assert.equal(selectDesign('html',brief).id,'signal-timeline');
 assert.ok(selectDesign('image',brief));
 assert.equal(selectDesign('three','植物开花的过程'),undefined);
 assert.equal(selectDesign('three',brief,'不要参考案例'),undefined);
 assert.equal(selectDesign('three',brief,'黑底正面').params,undefined);
});
test('parameter fill cannot change science or explicit choices',()=>{
 const src={objects:[{section:'cellular'}],camera:[1,1,4],signals:[{keys:[[0,0],[1,.5]],opacity:.55}]};
 const result=applyDesign(src,selectDesign('three',brief));
 assert.equal(result.backdrop,'light');assert.deepEqual(src.camera,result.camera);
 assert.equal(result.signals[0].opacity,.55);assert.deepEqual(result.signals[0].keys,src.signals[0].keys);
 assert.equal(reviseParameters(result,'主体悬空'),undefined);
 assert.equal(reviseParameters(result,'关键区域出框').framing,'full');
});
test('strict visual critique can correct geometry-independent parameters without a second design call',async()=>{
 let calls=0,checks=0;
 const r=await renderSet({brief,question:'严格质检',dynamic:true,verify:async()=>true,
 ask:async()=>{calls++;return {answer:JSON.stringify({title:'演示',before:'起点',after:'结束',note:'示意',objects:[{shape:'sheet',section:'cellular',finish:'tissue',color:'#aaaaaa',at:[0,0,0],size:[2,1,1]}],signals:[{size:[2,1,2],at:[0,0,0],opacity:.85,keys:[[0,0],[1,.5]]}]})}},
 review:async()=>checks++?'':'信号遮挡组织'});
 assert.equal(calls,1);assert.equal(checks,2);assert.equal(r.scene.signals[0].opacity,.6);
 assert.equal(r.design.caseId,'section-depth');
});
test('reuse sampled frames for nonblocking signal visibility checks',async()=>{
 const canvas=createCanvas(32,32),ctx=canvas.getContext('2d'),a=canvas.toBuffer('image/png');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,32,32);
 const b=canvas.toBuffer('image/png'),scene={signals:[{}]};
 assert.ok(await frameHints([a,a],scene));assert.equal(await frameHints([a,b],scene),'');
});
test('visual feedback reports design lineage without exposing raw prompt',async t=>{
 const db=createAnswerFeedback({file:':memory:',crypt:async b=>b});t.after(()=>db.close());
 const id=db.id();
 await db.capture({id,kind:'three',requesterId:'a',chatId:'c',cardMessageId:'m',question:'secret',answer:'private',meta:{design:{caseId:'section-depth'}}});
 await db.rate({id,operator:'a',chatId:'c',messageId:'m',vote:'up'});
 const rows=await db.visualCases();assert.equal(rows[0].design.caseId,'section-depth');assert.doesNotMatch(JSON.stringify(rows),/secret|private/);
});
