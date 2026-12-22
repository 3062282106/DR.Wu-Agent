import {sceneFile} from '../src/scene.mjs';
import {writeFileSync} from 'node:fs';
const file=await sceneFile({
 title:'面颊纹理 · 从表面到剖面',before:'远端',after:'近端',note:'沿金色扫描线读取下方轮廓。沟槽越深，曲线凹陷越明显。合成表面，纵向起伏已放大。',
 camera:[1,6,10],cues:[{at:0,text:'先看浅表皮纹。下方曲线对应同一行高度。'},{at:.35,text:'注意中央沟槽。随着扫描线穿过凹陷，剖面同步下移。'},{at:.76,text:'扫描移出沟槽，表面本身没有改变。'}],
 objects:[{shape:'field',finish:'skin',profile:true,color:'#e5a486',at:[0,0,0],size:[7,.84,4.4],formula:'u 29 * v 12 * sin + sin 0.05 * v 35 * u 16 * + sin 0.04 * + u v 0.32 * + abs -14 * exp v v * -5 * exp * 0.88 * -'}]
});
writeFileSync('output/profile.html',file);
