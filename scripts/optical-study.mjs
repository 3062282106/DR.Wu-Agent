import {sceneFile} from '../src/scene.mjs';
import {frames} from '../src/review.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
const spec={title:'同一束光，为什么宽窄不同？',before:'光带移入',after:'光带移出',
 note:'两块同色样板并排固定，拖动滑杆移动光带，观察反射边缘与亮度。仅演示表面粗糙度的光学类比。',
 sweep:true,camera:[0,12,5],objects:[-1,1].map(sign=>({shape:'slab',finish:'gloss',at:[sign*1.48,0,0],
 size:[2.9,.22,4.1],roughness:sign<0?.51:.12,color:'#af9a81'}))};
const html=await sceneFile(spec);
await mkdir('output',{recursive:true});
await writeFile('output/strip-study.html',html);
const imgs=await frames(html);
for(const [i,img] of imgs.entries())await writeFile('output/strip-'+i+'.jpg',img);
console.log(imgs.map(x=>x.length));
