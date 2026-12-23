import {sceneFile} from '../src/scene.mjs';
import {writeFileSync} from 'node:fs';
const surface='u 6 * v 5 * noise .075 * u 20 * v 16 * noise .031 * +';
const fold='u v 4 * sin .053 * + v .22 * + 17 * gauss v 1.65 * gauss *';
const skin={shape:'field',finish:'skin',color:'#edb89f',size:[7,.46,4.6],at:[0,0,0]};
for(const [name,scene] of Object.entries({
 relief:{title:'固定剖面 · 皮沟深度变化',before:'初始形态',after:'沟槽变浅',note:'金线始终取同一条剖面。下方虚线保留初始轮廓，实线随表面同步更新。纵向放大，仅用于试拍设计。',cues:[{at:0,text:'定位中央沟槽，两侧浅纹作为固定参照。'},{at:.32,text:'沟底逐渐抬高，注意两侧肩部的位置。'},{at:.84,text:'对照初始虚线，观察沟底与两侧的高度差。'}],objects:[{...skin,profile:true,formula:surface+' '+fold+' .92 * -',endFormula:surface+' '+fold+' .18 * -'}]},
 color:{title:'局部红区 · 范围与颜色变化',before:'初始分布',after:'局部减淡',note:'固定光源、角度与表面纹理。这里只演示颜色分布，不代表生理机制或产品效果。',cues:[{at:0,text:'对照中央区域与外围底色。'},{at:.45,text:'局部颜色逐渐接近周围，皮纹不移动。'}],objects:[{...skin,formula:surface,size:[7,.34,4.6],color:'#f3c2ab',endColor:'#bf5151',mask:'u 2.7 * gauss v 2.6 * gauss * u 6 * v 5 * noise .6 * u 25 * v 22 * noise .28 * + 1 + * 1 t .91 * - *'}]}
})){
 writeFileSync('output/'+name+'-v2.html',await sceneFile({...scene,camera:[0,8,7]}));
}

const film=await sceneFile({
 title:'粉底铺展后，皮沟与周围的覆盖差异',
 before:'裸肤',after:'铺展完成',
 note:'同一皮肤模型、相同铺展方向。三栏展示三种可能的粉底分布。未处理、纯水和抛光水各组的实际表现需同位复拍确认。',
 camera:[0,10,4],
 cues:[{at:0,text:'从左向右模拟上妆，比较每栏中间的斜向皮沟。'},{at:.48,text:'左图观察浅色粉体在沟内的聚集，中图观察未覆盖的区域。'},{at:.86,text:'按住看起点，核对同一处皮纹和毛孔。'}],
 objects:[{...skin,size:[6,.28,4.8],color:'#dfa285',formula:surface+' '+fold+' .68 * -'}],
 coats:[{label:'沟内积粉',pooling:.94,amount:.92},{label:'局部断膜',gaps:.96,amount:.85},{label:'连续覆盖',amount:.72}].map(c=>({...c,tint:'#edc9a7'}))
});
writeFileSync('output/coverage.html',film);
