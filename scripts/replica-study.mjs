import {sceneFile} from '../src/scene.mjs';
import {frames} from '../src/review.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
const spec={title:'水滴铺展时，边缘如何移动？',before:'初始液滴',after:'接触面扩大',
 note:'观察液滴与仿肤板接触的边缘。滑动时液滴体积保持不变，接触半径按设定增大。仅为几何演示。',
 orbitDegrees:14,camera:[-2,5,10],objects:[
 {shape:'slab',finish:'skin',color:'#e1ad8a',at:[0,-.25,0],size:[5.4,.5,3.9]},
 {shape:'cap',finish:'water',color:'#b2edea',size:[1.48,1.09,1.48],at:[0,0,0],spread:1.92}
]};
await mkdir('output',{recursive:true});
const html=await sceneFile(spec);
await writeFile('output/replica.html',html);
for(const [i,b] of (await frames(html)).entries())await writeFile('output/replica-'+i+'.jpg',b);
