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
