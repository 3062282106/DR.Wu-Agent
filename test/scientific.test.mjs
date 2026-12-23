import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupPaper,paperInput,queryFor,rankPapers} from '../src/literature.mjs';
import {createResearch,selectSources} from '../src/research.mjs';
import {createScience} from '../src/science.mjs';
import {system} from '../src/agent.mjs';
import {preferenceIntent} from '../src/context.mjs';

test('science is the default audience and saved view is a preference, not a source filter',()=>{
 for(const s of ['基础科学','应用科学','临床科学','品牌来源','机制假说'])assert.ok(system.includes(s));
 assert.doesNotMatch(system,/李程碑|修丽可|小红书|抖音|博主|投流/);
 assert.equal(preferenceIntent('以后默认从临床科学视角回答'),'视角=临床科学');
 assert.equal(preferenceIntent('请比较基础科学和临床科学视角'),undefined);
 assert.match(queryFor(['角质层含水量','经皮水分流失'],60),/transepidermal water loss/);
 assert.match(queryFor(['表皮','角质形成细胞'],50),/keratinocyte/);
 assert.match(queryFor(['成膜','重复性'],10),/repeatability/);
});
test('paper lookup verifies DOI and PMID, excludes retractions and unsupported links',async()=>{
 const id='10.1234/abc.35';
 const ref='请核查 https://doi.org/10.1234/ABC.35。PMID: 12345';
 assert.deepEqual(paperInput(ref).ids,[id,'12345']);
 assert.deepEqual(selectSources('读 https://pubmed.ncbi.nlm.nih.gov/12345/'),[]);
 assert.throws(()=>selectSources('https://pubmed.ncbi.nlm.nih.gov.invalid/12345/'),/unsupported_link/);
 const data='PMID- 12345\nTI  - Test paper\nAB  - test abstract\nAID - '+id+' [doi]\nPT  - Journal Article';
 const call=async name=>name==='esearch'?JSON.stringify({esearchresult:{idlist:['12345']}}):data;
 assert.equal((await lookupPaper(id,null,call)).id,'12345');
 assert.equal(await lookupPaper('10.1234/other',null,call),undefined);
 assert.equal(await lookupPaper('12346',null,call),undefined);
 assert.equal(await lookupPaper('12345',null,async()=>data+'\nPT  - Retracted Publication'),undefined);
 assert.equal(await lookupPaper('12345',null,async()=>data.replace('AB  - test abstract','')),undefined);
 assert.ok(!createResearch({question:'基础机制'}).tools.some(x=>x.name==='paper_lookup'));
});
test('combined answer identifies separate brand and paper sources, suppresses legacy channel for scientific questions',async()=>{
 let calls=0;
 const service=createScience({check:async()=>'me',read:async()=>({content:'表格样例',revision:3}),
  brain:{get:()=>({local:{平台:'抖音',视角:'基础科学'}})},
  lookup:async id=>{calls++;return {id,title:'Study',journal:'Journal',doi:'10.1234/abc',abstract:'test',url:'https://pubmed.ncbi.nlm.nih.gov/12345/'}},
  ask:async(payload,_,r)=>{
   assert.equal(payload.preferences.平台,undefined);
   assert.equal(payload.preferences.视角,'基础科学');
   assert.match(payload.question,/PMID 12345/);
   const tool=name=>r.tools.find(t=>t.name===name);
   await tool('paper_lookup').execute('a',{id:'54321'});
   await tool('paper_lookup').execute('b',{id:'12345'});
   await tool('feishu_search').execute('c',{doc:'toner',keywords:['观察']});
   return {answer:'品牌资料 [1] 与研究 [P1] 的比较条件不同。'};
  }});
 const reply=await service('me','请比较抛光水与 https://pubmed.ncbi.nlm.nih.gov/12345/ 的临床终点');
 assert.equal(calls,1);
 assert.match(reply,/引用文献[\s\S]*DOI 10.1234\/abc · 摘要[\s\S]*品牌内部资料（飞书）[\s\S]*r3/);
});

test('study ranking follows the question without excluding other designs',()=>{
 const papers=[{title:'Skin in a clinical trial'},{title:'Skin measurement repeatability'},{title:'Skin in vitro mechanism'}];
 for(const [q,match] of [['基础科学',/mechanism/],['应用科学',/repeatability/],['临床科学',/trial/]]){
  const ranked=rankPapers([...papers],['皮肤'],q);
  assert.match(ranked[0].title,match);
  assert.equal(ranked.length,3);
 }
});
