import test from 'node:test';
import assert from 'node:assert/strict';
import {newMemory,remember,boundedMemory,memoryPlan,estimate,historyLookup,contextText,imageReferences} from '../src/context.mjs';
import {createResearch} from '../src/research.mjs';
import {createScience} from '../src/science.mjs';
import {conversationStore} from '../src/sessions.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const add=(m,question,answer)=>remember(m,{question,answer,sources:[],specified:[]});
const bundle=(m,q,w)=>boundedMemory(m,{},{},[],q,w);
function scenario(){
  let m=add(newMemory(),'请列出三个方向','一、道具。二、玻片侧光。'+'规划'.repeat(1300)+'三、灰卡参照。');
  m=add(m,'选第二个，先拍横版。否决第一个因为太吸水。','保留玻片侧光。');
  for(let i=0;i<30;i++)m=add(m,'换编号'+i,'序号'+i+(i===5?'：照明架蓝色刻度':''));
  return add(m,'取消横版，改为竖版。','已改为竖版。');
}
test('short greetings stay small; decisions and the original alternatives survive a long revision thread',()=>{
  const m=scenario(),recap=bundle(m,'从头复盘所有方案');
  assert.equal(bundle(m,'你好').history.length,2);
  assert.equal(recap.history.length,33);
  assert.match(recap.history[0].answer,/灰卡参照/);
  const b=bundle(m,'继续修改第二个');
  assert.equal(b.history[0].turn,1);
  assert.equal(b.history.at(-1).turn,33);
  assert.ok(b.timeline.some(t=>t.quote.includes('太吸水')));
  assert.match(b.timeline.at(-1).quote,/改为竖版/);
  const refs=imageReferences(b,'按刚才选定的方案');
  assert.match(refs,/玻片侧光/);
  assert.match(refs,/改为竖版/);
  assert.deepEqual(b.history.map(r=>r.turn),b.history.map(r=>r.turn).sort((a,b)=>a-b));
  assert.ok(bundle(m,'照明架的颜色').history.some(t=>t.turn===8));
  assert.match(contextText(m,{contextWindow:272000}),/本地可查历史 33/);
});
test('keyword recall can recover the middle of an omitted long response',()=>{
  const m=add(newMemory(),'历史','角度'.repeat(2600)+'独特检索词'+'角度'.repeat(2700));
  const lookup=historyLookup(m,{history:[]});
  const hits=lookup({query:'独特检索词'});
  assert.match(hits[0].answer,/独特检索词/);
  assert.ok(estimate(hits)<=4000);
});
test('history_search returns only omitted topic turns, checks authorization and enforces a two-call budget',async()=>{
  const m=scenario(),recall=historyLookup(m,bundle(m,'请继续'));
  assert.equal(recall({query:'照明架'})[0].turn,8);
  assert.equal(recall({turn:33}).length,0);
  const research=createResearch({recall});
  const search=research.tools.find(t=>t.name==='history_search');
  const send=async params=>(await search.execute('x',params)).content[0].text;
  assert.match(await send({turn:8}),/蓝色刻度/);
  assert.doesNotMatch(await send({query:'另一群的秘密'}),/蓝色刻度/);
  assert.match(await send({turn:8}),/最多回查两次/);
  assert.ok(research.stats.recallTokens>0 && research.stats.recallTokens<=8000);
  const blocked=createResearch({recall,verify:async()=>false});
  await assert.rejects(blocked.tools.find(t=>t.name==='history_search').execute('x',{turn:8}),/source_blocked/);
  assert.equal(historyLookup(newMemory(),{history:[]}),undefined);
});
test('adaptive budget scales down on smaller models and preserves the newest answer',()=>{
  let m=newMemory();
  for(let i=0;i<60;i++) m=add(m,'玻片'.repeat(2000),'角度'.repeat(1500)+'结束'+i);
  assert.ok(m.history.length<48);
  assert.ok(Buffer.byteLength(JSON.stringify(m.history))<500*1024);
  for(const msg of ['你好','杏仁酸方向','继续第二种','从头复盘']){
    const b=bundle(m,msg);
    assert.ok(estimate(b)<=memoryPlan(msg).limit);
    assert.match(b.history.at(-1).answer,/结束59/);
  }
  const small=bundle(m,'复盘',32000);
  assert.ok(estimate(small)<=6400);
  assert.match(small.history.at(-1).answer,/结束59/);
});
test('legacy sessions can resume, recall is unavailable after reset and selected history stays bounded on disk',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'dw-adaptive-'));
  const store=conversationStore({dir,crypt:async x=>x});
  t.after(()=>{store.close();rmSync(dir,{force:true,recursive:true});});
  const m=scenario();
  delete m.timeline;
  for(const row of m.history)delete row.turn;
  await store.save('owner',m,Date.now());
  const requests=[];
  const service=createScience({store,prefsDir:dir,check:async()=>'owner',ask:async(p,_text,r)=>{
    requests.push({p,tools:r.tools.map(t=>t.name)});
    return {answer:'好',usage:{window:272000,steps:1}};
  }});
  await service('owner','继续');
  assert.ok(requests[0].tools.includes('history_search'));
  assert.match(await service('owner','/context'),/36,000/);
  await service('owner','/new');
  await service('owner','继续');
  assert.deepEqual(requests[1].p.history,[]);
  assert.ok(!requests[1].tools.includes('history_search'));
});
