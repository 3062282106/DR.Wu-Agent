import test from 'node:test';
import assert from 'node:assert/strict';
import {directFigureQuery} from '../src/foundation.mjs';
import {scientificReference} from '../src/scientific-reference.mjs';
import {renderSet} from '../src/production.mjs';
import {designScene} from '../src/scene.mjs';
import {createResearch} from '../src/research.mjs';
const study={jpeg:Buffer.from('mock image'),context:'shape only'};
test('local matching skips vague briefs and never follows model paths',async()=>{
 assert.equal(directFigureQuery('生成一张皮肤海报'),undefined);
 assert.equal(directFigureQuery('角质层显微结构'),'角质层');
 assert.equal(await scientificReference('[P1]',[{cite:'[P1]',figure:'file:///temp/evil.jpg'}]),undefined);
 assert.equal(await scientificReference('skin',[],()=>{throw Error('offline')}),undefined);
});
test('reference parameter is limited to permitted tools',()=>{
 for(const [question,allowed] of [['',false],['/文献 tewl',false],['/搜索 skin',false],['制作图像',true]]){
  const t=createResearch({books:{},question,visual:()=>{}}).tools.find(x=>x.name==='visual_demo');
  assert.equal(!!t.parameters.properties.referenceQuery,allowed)
 }
});
test('static reference stays separate from user edits',async()=>{
 for(const previous of [undefined,Buffer.from('original')]){
  let calls=0;
  await renderSet({question:'画一张',brief:'角质层',previous,study,verify:async()=>true,generate:async p=>{
   calls++;assert.equal(p.previous,previous||study.jpeg);assert.equal(p.study,!previous);
   assert.equal(!!p.context?.includes(study.context),!previous);return Buffer.from('result')
  }});
  assert.equal(calls,1);
 }
});
test('scene sees pixels once and no base64 enters text or repair',async()=>{
 let calls=0;
 await assert.rejects(designScene({brief:'skin'},async(payload,_,research)=>{
  assert(!JSON.stringify(payload).includes(study.jpeg.toString('base64')));
  assert.equal(research.images?.[0]?.data,calls++?undefined:study.jpeg.toString('base64'));
  return {answer:'invalid'}
 },undefined,'',study.jpeg),/scene_invalid/);
 assert.equal(calls,2)
});
