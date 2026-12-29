import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDiagram} from '../src/diagram.mjs';
import {createScience} from '../src/science.mjs';
const spec={title:'同步对照',before:'开始',after:'结束',note:'</script><script>alert(1)</script>',layers:[{type:'rect',w:80,h:20,keyframes:[{at:1,h:100}]}]};
test('fields, contours, observation labels and bounded scientific drawing',async()=>{
 const field={type:'field',w:320,h:260,contours:true,depth:0,keyframes:[{at:1,depth:.75}]};
 const render=layers=>renderDiagram({ask:async()=>({answer:JSON.stringify({...spec,cues:[{at:.5,label:'3 h',text:'观察'}],layers})})});
 const r=await render([field,{type:'particles',w:200,h:120},{type:'wave',w:80}]);
 assert.equal(r.scene.cues[0].label,'3 h');
 assert.equal(r.scene.layers[0].tracks.depth[1][1],.75);
 await assert.rejects(render([{...field,repeat:{count:90}}]),/bad_scene/);
});
test('embedding an image requires an explicit request and an available reference',async()=>{
 const study={jpeg:Buffer.from('synthetic')};
 const run=question=>renderDiagram({question,study,ask:async()=>({answer:JSON.stringify({...spec,layers:[...spec.layers,{type:'image',w:200,h:200}]})})});
 await assert.rejects(run('只参考原图，不要嵌入'),/bad_scene/);
 const result=await run('把原图作为底图');
 assert.equal(result.scene.reference,'data:image/jpeg;base64,'+study.jpeg.toString('base64'));
});
test('offline animation accepts only data and requires movement',async()=>{
 const run=s=>renderDiagram({ask:async()=>({answer:JSON.stringify(s)})});
 const r=await run(spec);
 assert.equal(r.scene.mode,'html');
 assert.equal(r.outputs[0].toString().match(/<script>/g).length,1);
 await assert.rejects(run({...spec,layers:[{type:'script'}]}),/bad_scene/);
 await assert.rejects(run({...spec,layers:[{type:'rect'}]}),/bad_scene/);
});
test('Pi can select html from natural language and deliver without image generation',async()=>{
 let file,called=0;
 const service=createScience({check:async()=>'ou_a',openLibrary:()=>undefined,ask:async(p,cb,r)=>{
  called++;
  if(called===1){
   const tool=r.tools.find(x=>x.name==='visual_demo');
   assert.ok(tool.parameters.properties.format.enum.includes('html'));
   await tool.execute('id',{format:'html',brief:'对比两组随时间的信号'});
  }
  return {answer:called===1?'开始制作':JSON.stringify(spec),usage:{steps:1,total:1}};
 }});
 const answer=await service('ou_a','制作一段信号随时间变化的左右对比动效',null,undefined,{actor:'ou_a',gloss:async b=>file=b});
 assert.match(answer,/二维 HTML/);
 assert.ok(file.toString().includes('<canvas'));
 assert.equal(called,2);
});
