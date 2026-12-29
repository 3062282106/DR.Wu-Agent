import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneData,sceneFile} from '../src/scene.mjs';
import {cutaway} from '../src/section.mjs';
import {level} from '../src/signal-volume.mjs';
const layer={shape:'sheet',section:'cellular',finish:'tissue',size:[3,1,.6],at:[0,.5,0],boundary:[0,.12],color:'#eec7be'};
const signal={at:[0,0,0],size:[3,2,1],keys:[[0,0],[.25,.4],[.8,1]]};
const spec={title:'组织信号',before:'基线',after:'结束',note:'相对信号',objects:[layer],signals:[signal]};
test('adjacent sections share an undulating boundary across different thicknesses',()=>{
 function edge(o,direction){
  const p=cutaway(o).attributes.position;
  return Array.from({length:p.count},(_,i)=>[p.getX(i),p.getY(i)*o.size[1]+o.at[1],p.getZ(i)])
   .filter(([x,v,z])=>z>.47&&Math.abs(v)<.16).sort(([x,v],[b,u])=>x-b||direction*(v-u))
   .filter((v,i,a)=>!i||v[0]!==a[i-1][0]);
 }
 const a=edge(layer,1),b=edge({...layer,boundary:[.12,0],size:[3,2,.6],at:[0,-1,0]},-1);
 assert.ok(a.length>90);
 assert.equal(a.length,b.length);
 for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i][1]-b[i][1])<1e-6);
});
test('signal alone can animate fixed tissue and survives the production double validation',async()=>{
 const data=sceneData(spec);
 assert.deepEqual(sceneData(data),data);
 assert.equal(level(signal.keys,0),0);
 assert.equal(level(signal.keys,.125),.2);
 assert.equal(level(signal.keys,1),1);
 assert.ok((await sceneFile(data)).toString().includes('隐藏信号'));
});
test('bad signal specs do not silently produce a blank movie',()=>{
 for(const bad of [{at:[10,0,0]},{axis:'time'},{keys:[[0,0],[0,.5]]},{keys:[[0,0],[1,1.2]]},{keys:[[0,0],[1,0]]}]){
  assert.throws(()=>sceneData({...spec,signals:[{...signal,...bad}]}),/signal|static/);
 }
});
