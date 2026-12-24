import test from 'node:test';
import assert from 'node:assert/strict';
import {organicGeometry} from '../src/organic.mjs';
import {sceneData} from '../src/scene.mjs';
for(const shape of ['sheet','cell','fiber'])test(shape+' deforms without translation or scale commands',()=>{
 const spec={title:'试验',before:'弯曲',after:'舒展',note:'示意',objects:[{shape,at:[0,0,0],color:'#bb9977',size:[2,.5,1],bend:1,endBend:0,ripple:1,endRipple:0}]};
 const data=sceneData(spec);
 assert.deepEqual(sceneData(data),data);
 const o=data.objects[0],g=organicGeometry(o,1);
 assert.equal(o.finish,'tissue');
 assert.equal(g.attributes.position.count,g.morphAttributes.normal[0].count);
 assert.notDeepEqual(g.attributes.position.array,g.morphAttributes.position[0].array);
 assert.ok(g.morphAttributes.position[0].array.every(Number.isFinite));
 assert.deepEqual(g.attributes.position.array,organicGeometry(o,1).attributes.position.array);
});
