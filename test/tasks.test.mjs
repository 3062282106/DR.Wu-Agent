import test from 'node:test';
import assert from 'node:assert/strict';
import {workflow,handoff,planIntent} from '../src/workflow.mjs';
import {createScience} from '../src/science.mjs';
import {similarIdea} from '../src/visuals.mjs';
test('private demo and feedback are scoped to topic',async t=>{
 const flow=workflow(':memory:',async x=>x);
 t.after(()=>flow.close());
 const run=createScience({flow,check:async()=>'a',generate:async()=>Buffer.from('file'),review:async()=>''});
 const reply=await run('a','/生图 灯带照射样板',null,async()=>{});
 const id=reply.match(/DW-[a-f0-9-]+/)?.[0];
 assert.ok(id,reply);
 assert.match(await run('a','任务状态'),/已交付.*通过/);
 assert.doesNotMatch(await flow.command('任务状态','b'),/已交付/);
 assert.equal((await flow.history('a')).length,1);
 assert.match(await run('a','/试拍反馈 '+id+' 成功 固定灯位｜看清边缘'),/保存/);
});
test('document fallback and unambiguous team save',async()=>{
 assert.ok(planIntent.test('第二个生成试拍方案'));
 const base={history:[{answer:'灯带实验'}],verify:async()=>true};
 const response=await handoff({...base,question:'生成试拍方案',ask:async()=>({answer:'固定灯位'}),create:async()=>{throw Error('quota')}});
 assert.match(response,/固定灯位/);
 const data={创意标题:'样板',可见现象:'液滴铺展',拍摄方法:'条形灯特写',复现风险:'失焦',待验证项:'反射',功效主题:'光泽',适用产品:'样板'};
 assert.ok(similarIdea(data,{...data,可见现象:'水珠摊开',拍摄方法:'灯带微距'}));
 let saved;
 await handoff({...base,question:'收藏第一个到团队灵感库',ask:async()=>({answer:JSON.stringify(data)}),list:async()=>[],save:async(n,row)=>saved=row});
 assert.equal(saved.创意标题,'样板');
});
test('plan button resolves only its delivered work in the original conversation',async t=>{
 const flow=workflow(':memory:',async x=>x);
 t.after(()=>flow.close());
 const id=flow.begin('room','图片');
 await flow.archive(id,'神经酰胺与皮肤屏障',[],['参考']);
 assert.equal(await flow.planSource('room',id),undefined);
 flow.set(id,'已交付');
 assert.equal(await flow.planSource('other',id),undefined);
 const selected=await flow.planSource('room',id);
 const result=await handoff({selected,question:'生成试拍方案',history:[],verify:async()=>true,ask:async p=>{
 assert.equal(p.selected.brief,'神经酰胺与皮肤屏障');return {answer:'固定测量区域'}},create:async()=> '文档'});
 assert.match(result,/固定测量区域/);
});
test('handoff streams the plan first, then creates and appends the document link',async()=>{
 const events=[];
 const progress={stage:v=>events.push(['stage',v]),text:v=>events.push(['text',v]),detail:v=>events.push(['detail',v])};
 const answer='可见变化\n拍摄步骤一\n拍摄步骤二';
 const result=await handoff({selected:{brief:'神经酰胺与皮肤屏障'},question:'生成试拍方案',history:[],progress,verify:async()=>true,
  ask:async(payload,onText)=>{
   assert.equal(payload.selected.brief,'神经酰胺与皮肤屏障');
   onText('可见');onText(answer);
   return {answer};
  },
  create:async body=>{events.push(['create',body]);return 'https://example.feishu.cn/docx/demo';}});
 const firstText=events.findIndex(x=>x[0]==='text');
 const created=events.findIndex(x=>x[0]==='create');
 assert.ok(firstText>=0&&created>firstText);
 assert.equal(events[firstText][1],'可见');
 assert.equal(events[created][1],answer);
 assert.match(result,/试拍文档已创建.*\nhttps:\/\/example\.feishu\.cn\/docx\/demo/);
 assert.match(result,/拍摄步骤二/);
});
test('plan stream hides NEED_CHOICE and returns a usable clarification',async()=>{
 const streamed=[],stages=[];
 const result=await handoff({question:'生成试拍方案',history:[{answer:'方向一、方向二'}],
  progress:{stage:v=>stages.push(v),text:v=>streamed.push(v)},verify:async()=>true,
  ask:async(payload,onText)=>{onText('NEE');onText('NEED_CHOICE');return {answer:'NEED_CHOICE'};}});
 assert.deepEqual(streamed,[]);
 assert.match(stages[0],/正在撰写试拍方案/);
 assert.match(result,/你想试拍哪个方向/);
});
