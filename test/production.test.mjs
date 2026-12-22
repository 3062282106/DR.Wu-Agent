import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {renderSet} from '../src/production.mjs';
import {variants,references,rankIdeas} from '../src/visuals.mjs';
import {program,cap} from '../src/math-scene.mjs';
import {extractArticle,mergePapers} from '../src/articles.mjs';
import {createScience} from '../src/science.mjs';
import {createResearch} from '../src/research.mjs';

test('field programs are bounded and use only math',()=>{
 const f=program('u 2 * t + sin');
 assert.equal(f(0,0,.5),Math.sin(.5));
 for(const p of ['fetch','u +','v t','u '.repeat(50),'constructor','eval'])assert.throws(()=>program(p));
});
test('water cap keeps initial volume over the whole motion',()=>{
 for(let i=0;i<=20;i++){
  const {a,h}=cap(.8,.96,1.72,i/20);
  assert.ok(Math.abs(h*(3*a*a+h*h)-.96*(3*.8*.8+.96*.96))<1e-7);
 }
});
test('variants require explicit count, not an ordinal',()=>{
 assert.equal(variants('就第二张'),1);
 assert.equal(variants('做两张'),2);
 assert.equal(variants('给我三个版本'),3);
 assert.equal(variants('不要两张'),1);
});
const base={brief:'test',question:'做两张',verify:async()=>true,generate:async p=>Buffer.from(p.brief)};
test('one visual revision maximum and quick bypass',async()=>{
 let checks=0;
 const r=await renderSet({...base,review:async()=>checks++===0?'主体悬空':''});
 assert.equal(r.outputs.length,2);assert.match(String(r.outputs[0]),/悬空/);
 assert.equal(checks,3);
 await assert.rejects(renderSet({...base,review:async()=>'不一致'}),/review_failed/);
 await renderSet({...base,question:'快速预览',review:async()=>{checks++}});
 assert.equal(checks,3);
});
test('network failure is visible, verification stops delivery',async()=>{
 assert.match((await renderSet({...base,review:async()=>{throw Error()}})).notice,/未完成/);
 await assert.rejects(renderSet({...base,verify:async()=>false}),/feishu_auth/);
});
test('only matching revisions may supply visual context and no resource token leaks',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dw-ref-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const d={source:{id:'test',url:'a'},revision:3};
 writeFileSync(join(dir,'test.json'),JSON.stringify({url:'a',revision:3,items:[{alt:'毛孔定位',token:'secret'}]}));
 assert.deepEqual(await references('毛孔',[{...d,revision:1}],dir),[]);
 const answer=await references('毛孔',[d],dir);
 assert.equal(answer.length,1);assert.doesNotMatch(JSON.stringify(answer),/secret/);
 assert.match(answer[0].caption,/仅图片说明/);
});
test('similar ideas outside first page are prioritized',()=>{
 const items=Array.from({length:90},()=>({创意标题:'无关'}));
 items.push({创意标题:'底妆积粉'});
 assert.equal(rankIdeas('底妆积粉',items)[0][1],'底妆积粉');
});
test('merge linked DOI PMID sources and extract JATS tables',()=>{
 const results=mergePapers([{id:'1',source:'PM'},{id:'W2',doi:'https://doi.org/10.100/a',source:'OA'},{id:'1',doi:'10.100/A',source:'E'}]);
 assert.equal(results.length,1);assert.equal(results[0].sources.length,3);
 const data=extractArticle('<article><body><p>Imaging was used</p><table-wrap><label>T1</label><tr><td>A</td></tr></table-wrap><fig><caption>Map</caption></fig></body></article>');
 assert.equal(data.excerpts.length,1);assert.equal(data.figures[1].rows[0],'A');
});
test('article tools activate only when needed',()=>{
 assert.ok(!createResearch({question:'你好'}).tools.some(x=>x.name==='article_figures'));
 assert.ok(createResearch({question:'看下研究图注'}).tools.some(x=>x.name==='article_figures'));
});
test('chat never reviews and same topic can revise a specific delivered version',async()=>{
 const delivered=[],input=[];let checks=0;
 const s=createScience({check:async()=>'me',generate:async p=>{input.push(p);return Buffer.from('img'+input.length)},review:async()=>{checks++;return ''},ask:async()=>({answer:'ok'})});
 const run=q=>s('me',q,undefined,async b=>delivered.push(b));
 await run('聊一下');assert.equal(checks,0);
 await run('/生图 生成两张 微距');assert.equal(delivered.length,2);
 await run('/生图 第一张改图，光线更柔和');assert.equal(String(input[2].previous),'img1');
 await run('/new');await run('/生图 基于原图修改');assert.equal(input.length,3);
});
test('transient model failure retries only before tool use or streaming',async()=>{
 let n=0;
 const s=createScience({check:async()=>'me',ask:async()=>{if(!n++)throw Error('pi_failed');return {answer:'ok'}}});
 assert.equal(await s('me','hello'),'ok');assert.equal(n,2);
});
test('long replies preserve paragraphs, emoji and source links without clipping',async()=>{
 const {replyParts}=await import('../src/events.mjs');
 const text=('一行中文💡\n').repeat(2600)+'[1] https://example.com';
 const parts=replyParts(text);
 assert.ok(parts.length>1);
 assert.equal(parts.join(''),text);
 assert.ok(parts.every(x=>x.isWellFormed()&&Buffer.byteLength(JSON.stringify(x))<=14002));
 const run=createScience({check:async()=>'a',ask:async()=>({answer:text})});
 assert.equal(await run('a','hello'),text);
});
test('synthetic relief is repeatable and light comparisons suppress camera motion',async()=>{
 const {replicaMaps}=await import('../src/skin-texture.mjs');
 const a=replicaMaps(64);
 assert.deepEqual(a,replicaMaps(64));
 assert.ok(new Set(a.height).size>50);
 const spec={title:'样板',note:'材料',before:'起点',after:'终点',sweep:true,orbitDegrees:18,objects:[{shape:'slab',finish:'skin',color:'#eeaa88',at:[0,0,0],size:[1,1,1]}]};
 const {sceneData}=await import('../src/scene.mjs');
 assert.equal(sceneData(spec).objects[0].finish,'skin');
 assert.equal(sceneData(spec).orbitDegrees,undefined);
 assert.throws(()=>sceneData({...spec,orbitDegrees:75}),/orbit/);
});
test('scene progress shares counts, repairs one invalid object and validates again',async()=>{
 const {designScene}=await import('../src/scene.mjs');
 const log=[],progress={stage:x=>log.push(x),detail:x=>log.push(x)};
 const obj={shape:'sphere',size:[1,1,1],at:[0,0,0],to:[1,0,0],color:'#ff0022'};
 const scene=await designScene({},async({correction},_,r)=>{
  r.onChunk(123);
  return {answer:JSON.stringify(correction?{repairs:[{index:0,object:obj}]}:
   {title:'private',before:'a',after:'b',note:'c',objects:[{...obj,size:[-1,1,1]}]})};
 },progress);
 assert.equal(scene.objects[0].size[0],1);
 assert.match(log.join(' '),/123.*正在修正位置或尺寸/);
 assert.doesNotMatch(log.join(' '),/private|#ff0022/);
});
test('plate dynamic demo reuses the first generated image across review retry',async()=>{
 const stages=[];let genCalls=0;let reviewCalls=0;
 const plateJson=JSON.stringify({mode:'plate',title:'显微读图',note:'固定位置',left:'视野A',plate:'均匀显微底图',cues:['观察轮廓']});
 const r=await renderSet({
  brief:'细胞轮廓',question:'严格质检 生成动态演示',dynamic:true,verify:async()=>true,
  ask:async()=>({answer:plateJson}),
  generate:async()=>{genCalls++;return Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')},
  review:async()=>{return reviewCalls++===0?'调整观察轨迹':''},
  progress:{stage:x=>stages.push(x)}
 });
 assert.equal(genCalls,1);
 assert.equal(reviewCalls,2);
 assert.equal(r.outputs.length,1);
 assert.ok(stages.includes('复用已有底图，正在调整交互'));
});
