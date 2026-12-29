import test from 'node:test';
import assert from 'node:assert/strict';
import {skinSections,skinCutaway,skinRelief} from '../src/skin-section.mjs';
import {sceneData} from '../src/scene.mjs';
const objects=['lamella','cellular','matrix'].map((section,i)=>({
 shape:'sheet',finish:'tissue',section,size:[3,1,.8],color:'#f3d3cc',at:[0,1-i,0],
 boundary:[[.06,.09],[.09,.21],[.21,.01]][i]
}));
const scene={objects,title:'离体人皮对照',before:'起始',after:'结束',note:'示意',
 signals:[{at:[0,0,0],size:[3,3,1],keys:[[0,0],[1,.66]]}]};
test('skin look is scoped to cutaneous stacks; explicit generic and scientific parameters survive roundtrip',()=>{
 assert.ok(skinSections(sceneData(scene)));
 assert.equal(skinSections({...scene,title:'复合材料'}),false);
 assert.equal(skinSections(sceneData({...scene,anatomy:'generic'})),false);
 const result=sceneData(sceneData({...scene,anatomy:'skin'}));
 assert.equal(result.anatomy,'skin');
 assert.deepEqual(result.signals[0].keys,scene.signals[0].keys);
});
test('skin layers meet at both full shared boundaries and never cross at sampled coordinates',()=>{
 let prev;
 for(const o of objects){
  const {position:p,normal:n}=skinCutaway(o).attributes;
  const edges=new Map();
  for(let i=0;i<p.count;i++){
   const key=[p.getX(i),p.getZ(i)].join(',');
   const y=p.getY(i)*o.size[1]+o.at[1];
   const edge=edges.get(key)??[Infinity,-Infinity];
   edges.set(key,[Math.min(edge[0],y),Math.max(edge[1],y)]);
   assert.ok(Number.isFinite(n.getY(i)));
  }
  for(const [key,[bottom,top]] of edges){
   assert.ok(top>bottom);
   if(prev)assert.ok(Math.abs(prev.get(key)[0]-top)<1e-6);
  }
  prev=edges;
 }
 assert.notEqual(skinRelief(.2,.1,true),skinRelief(.2,.1,false));
});
