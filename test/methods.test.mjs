import test from 'node:test';
import assert from 'node:assert/strict';
import {methodHints,methods} from '../src/methods.mjs';
import {sceneData} from '../src/scene.mjs';
test('method references stay selective and traceable',()=>{
 assert.equal(methods.length,8);
 assert.equal(methodHints('实验方法库有哪些').length,8);
 assert.ok(methods.every(m=>m.record.来源链接.startsWith('https://')&&m.record.解释边界));
 assert.equal(methodHints('Anter 3D 毛孔')[0].方法,'Antera 3D');
 assert.equal(methodHints('拉曼实验')[0].方法,'共聚焦拉曼');
 assert.deepEqual(methodHints('你好'),[]);
});
test('fixed surface scan, timed motion and cues survive rebundling',()=>{
 const spec=sceneData({title:'扫描',before:'开始',after:'完成',note:'示意',objects:[{shape:'field',color:'#eeaa88',formula:'u v *',at:[0,0,0],size:[4,1,3],profile:true,window:[0.2,1],tag:'表面'}],cues:[{at:0,text:'扫描'},{at:2,text:'无效'}]});
 assert.deepEqual(sceneData(spec),spec);
 assert.equal(spec.objects[0].profile,true);
 assert.equal(spec.cues.length,1);
 assert.equal(spec.orbitDegrees,undefined);
});
test('paired microscopy keeps group labels as plain text and does not inject HTML',async()=>{
 const {sceneFile}=await import('../src/scene.mjs');
 const data=sceneData({mode:'plug-pair',left:'基质',right:'<img>精华'});
 assert.deepEqual(sceneData(data),data);
 const page=(await sceneFile(data)).toString();
 assert.ok(page.includes('基质')&&!page.includes('<img>精华'));
});
test('freeform optical studies work without a specimen-specific renderer',()=>{
 const d=sceneData({mode:'plate',title:'细胞',plate:'细胞边界',note:'观察轮廓',cues:['观察']});
 assert.deepEqual(sceneData(d),d);
 assert.equal(d.right,'');
 assert.equal(d.liquid,false);
 assert.equal('path' in d,false);
});
test('endFormula, endColor and mask validation handles bounds and combinations',()=>{
 const base={title:'变化',before:'初始',after:'末态',note:'示意'};
 const morphed=sceneData({...base,objects:[{shape:'field',color:'#efb495',formula:'u 0 *',endFormula:'u .2 *',profile:true,offsets:[[0,0,5]],at:[0,0,0],size:[2,1,2]}]});
 assert.equal(morphed.objects.length,2);
 assert.equal(morphed.objects[0].endFormula,'u .2 *');
 assert.equal(morphed.objects[1].endFormula,'u .2 *');
 const tinted=sceneData({...base,objects:[{shape:'field',color:'#efb495',endColor:'#b83136',formula:'u 0 *',mask:'u u * v v * + -4 * exp 1 t - *',at:[0,0,0],size:[2,1,2]}]});
 assert.equal(tinted.objects[0].mask,'u u * v v * + -4 * exp 1 t - *');
 assert.throws(()=>sceneData({...base,objects:[{shape:'field',color:'#efb495',endColor:'#b83136',formula:'u 0 *',mask:'bad_token',at:[0,0,0],size:[2,1,2]}]}),/symbol/);
 assert.throws(()=>sceneData({...base,objects:[{shape:'field',color:'#efb495',endColor:'red',formula:'u 0 *',mask:'u 0 *',at:[0,0,0],size:[2,1,2]}]}),/shape/);
 assert.throws(()=>sceneData({...base,objects:[{shape:'field',color:'#efb495',formula:'u 0 *',mask:'u 0 *',at:[0,0,0],size:[2,1,2]}]}),/shape/);
 assert.throws(()=>sceneData({...base,objects:[{shape:'slab',color:'#efb495',endColor:'#b83136',mask:'u 0 *',at:[0,0,0],size:[2,1,2]}]}),/shape/);
 assert.throws(()=>sceneData({...base,objects:[{shape:'field',color:'#efb495',formula:'u 0 *',endFormula:'u 0 *',at:[0,0,0],size:[2,1,2]}]}),/static/);
 assert.throws(()=>sceneData({...base,objects:[{shape:'field',color:'#efb495',endColor:'#EFB495',formula:'u 0 *',at:[0,0,0],size:[2,1,2]}]}),/static/);
});
