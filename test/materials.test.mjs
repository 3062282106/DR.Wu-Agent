import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneData,sceneFile} from '../src/scene.mjs';
import {bundleGeometry} from '../src/fibril.mjs';
import {mosaicGeometry} from '../src/mosaic.mjs';
import {renderSet} from '../src/production.mjs';
import {describe,selectAssets,visualMatcher} from '../src/visual-assets.mjs';

const path=[[0,.1],[2,.3],[0,-.2]];
const fiber={shape:'fiber',color:'#d6a295',at:[0,0,0],size:[.2,4,.2],strands:5,splay:1,trace:path,endTrace:[[0,.1],[.2,.4],[0,-.2]]};
const data=changes=>sceneData({title:'束',note:'比较弯曲',before:'弯曲',after:'舒展',seconds:10,backdrop:'light',objects:[{...fiber,...changes}]});
test('a warped surface changes locally, preserves topology and validates total cell count',()=>{
 const model={shape:'mosaic',at:[0,0,0],size:[7,.4,6],color:'#bc9077',columns:6,rows:5,endGap:.01,region:[0,0,.6]};
 const spec=sceneData({title:'曲面',note:'示意',before:'初始',after:'末态',optics:'natural',objects:[model]});
 assert.deepEqual(sceneData(spec),spec);
 const g=mosaicGeometry(spec.objects[0],0);
 const p=g.attributes.position,q=g.morphAttributes.position[0];
 assert.equal(p.count,q.count);
 assert.ok(g.index.array.every(i=>i<p.count));
 assert.ok(q.array.every(Number.isFinite));
 assert.ok(g.morphAttributes.normal[0].array.every(Number.isFinite));
 assert.deepEqual(mosaicGeometry(spec.objects[0],0).attributes.position.array,p.array);
 assert.notDeepEqual(p.array,q.array);
 let still=0;
 for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))>.4){
  assert.equal(p.getY(i),q.getY(i));assert.equal(p.getX(i),q.getX(i));still++;
 }
 assert.ok(still>100);
 assert.throws(()=>sceneData({...spec,objects:[{...model,region:[0,0,0]}]}),/vector/);
 assert.throws(()=>sceneData({...spec,objects:[{...model,columns:18,rows:18,offsets:[[0,1,0],[0,2,0]]}]}),/tiles/);
 assert.throws(()=>sceneData({...spec,objects:[{...model,endGap:.068}]}),/static/);
});
test('prefer matching observation plane and distinguish reflectance from fluorescence',()=>{
 const section='Confocal microscopy of human stratum corneum in cross-section';
 const top='RCM of stratum corneum: polygonal cells and dermatoglyphics';
 const items=[section,top].map((caption,i)=>({figure:String(i),caption,...describe(caption)}));
 assert.equal(selectAssets('角质层 表面 共聚焦',items)[0].figure,'1');
 assert.equal(selectAssets('角质层 切面 共聚焦',items)[0].figure,'0');
 assert.equal(visualMatcher('角质层 RCM')(items[0]),false);
 assert.equal(visualMatcher('角质层 表面')({text:'Box plot of stratum corneum hydration'}),false);
});
test('a freeform curve moves in 3D, shares the same topology and holds both endpoints',()=>{
 const spec=data();
 assert.deepEqual(sceneData(spec),spec);
 const geo=bundleGeometry(spec.objects[0],3);
 const p=geo.attributes.position,q=geo.morphAttributes.position[0];
 assert.equal(p.count,q.count);
 assert.equal(p.count,geo.attributes.color.count);
 assert.equal(p.count,geo.morphAttributes.normal[0].count);
 assert.ok(q.array.every(Number.isFinite));
 assert.ok(geo.index.array.every(i=>i<p.count));
 assert.notDeepEqual(p.array,q.array);
 for(let i=0;i<p.count;i++)if(Math.abs(p.getY(i))===.5)assert.deepEqual([p.getX(i),p.getZ(i)],[q.getX(i),q.getZ(i)]);
});
test('bounded scene parameters, invalid points and static paths',async()=>{
 const spec=data({splay:999,strands:999});
 assert.equal(spec.objects[0].strands,13);
 assert.equal(spec.objects[0].splay,4);
 for(const trace of [path.slice(0,2),[...path,[1,2]],[[NaN,0],...path.slice(1)],[[1,99],...path.slice(1)],null]){
  assert.throws(()=>data({trace}),/vector/);
 }
 assert.throws(()=>data({endTrace:path,endRipple:0}),/static/);
 const page=(await sceneFile(spec)).toString();
 assert.match(page,/按住看起点/);
 assert.doesNotMatch(page,/#496761|#203e40|#0c2026/);
});
test('source species and imaging constraints survive both thumbnail and fallback search',()=>{
 const fish={figure:'x',title:'Collagen from southern catfish skin',caption:'Confocal collagen image',...describe('Confocal collagen image')};
 const pig={figure:'y',caption:'Porcine skin collagen',...describe('Porcine skin collagen')};
 assert.deepEqual(selectAssets('胶原',[fish,pig]),[]);
 assert.equal(selectAssets('鱼皮 胶原',[fish,pig])[0].figure,'x');
 assert.equal(visualMatcher('胶原')({text:'collagen from porcine skin'}),false);
 assert.equal(visualMatcher('小鼠 胶原')(fish),false);
 assert.equal(visualMatcher('人源 透射电镜')({text:'Human skin confocal microscopy'}),false);
 assert.equal(visualMatcher('人源 透射电镜')({text:'Human TEM image'}),true);
 assert.equal(visualMatcher('胶原')({text:'Human FISH micrograph'}),true);
});
test('an upstream capacity error does not get reported as an invalid visual design',async()=>{
 for(const reason of ['pi_busy','pi_quota']){
  let calls=0;
  await assert.rejects(()=>renderSet({dynamic:true,question:'交互',brief:'束',ask:async()=>{calls++;throw Error(reason)}}),{message:reason});
  assert.equal(calls,1);
 }
});
