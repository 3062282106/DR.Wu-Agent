import test from 'node:test';
import assert from 'node:assert/strict';
import {resources,sendCatalog,approvedHits} from '../src/workbench.mjs';
import {createScience} from '../src/science.mjs';
import {createResearch} from '../src/research.mjs';

test('catalog commits a revision only after full acknowledgment and skips replay',async()=>{
 const rows=resources({books:[],figures:[],chapters:[],papers:Array.from({length:51},(_,n)=>({资料编号:'PMC'+n,标题:'Study'}))},[]);
 let current={},sizes=[];
 const mock=async(cfg,path,p)=>{
  if(path==='capabilities')return {batch:true,search:true,...current};
  sizes.push(p.items.length);
  if(p.part===p.parts)current={revision:p.revision,count:p.total};
  return {part:p.part,revision:p.revision,accepted:p.items.length};
 };
 await sendCatalog({},rows,mock);
 assert.equal((await sendCatalog({},rows,mock)).skipped,true);
 assert.deepEqual(sizes,[50,1]);
 await assert.rejects(sendCatalog({},rows,async()=>({batch:true,search:true})),/batch/);
});
test('team hits exclude withdrawn, unapproved and foreign sources',()=>{
 const cfg={baseUrl:'https://test.feishuapp.com/app/x'};
 const good={title:'title',url:cfg.baseUrl,version:'v1',status:'indexed',visibility:'team',approved:true,id:'abc',excerpt:'x'.repeat(900)};
 const hits=approvedHits({items:[{...good,approved:false},{...good,visibility:'personal'},{...good,url:'https://other.com'},{...good,status:'revoked'},good]},cfg);
 assert.equal(hits.length,1);assert.equal(hits[0].excerpt.length,750);
});
test('a vague natural request reaches Pi and an unrelated OK cannot generate',async()=>{
 let count=0;
 const s=createScience({planCommands:true,check:async()=>'me',generate:async()=>{count++;return Buffer.from('png')},
 ask:async(p,cb,r)=>{
  const tool=r.tools.find(t=>t.name==='visual_demo');
  if(p.question==='OK'){
   if(p.pendingVisual)await tool.execute('a',{format:'image',brief:'观察同一区域纹理'});
   else assert.equal(tool,undefined);
  }
  return {answer:p.question==='OK'?'好':'同一区域做纹理对照，可以吗？确认后生成',usage:{}};
 }});
 const run=q=>s('me',q,null,async()=>{});
 await run('OK');await run('/生图 抗衰');await run('先改成动态再讨论');await run('帮我画一张抗衰');assert.equal(count,0);
 await run('OK');await run('OK');assert.equal(count,1);
});
test('three research methods remain lazy and repeat loading is cheap',async()=>{
 const r=createResearch({}),t=r.tools.find(t=>t.name==='load_skill');
 assert.equal(r.stats.skills.length,0);
 for(const name of ['research-angles','hypothesis','study-synthesis']){
  const res=await t.execute('s',{name});
  assert.ok(JSON.parse(res.content[0].text).method.length>90);
 }
 assert.equal(r.stats.skills.length,3);
});
