import {sceneFile} from '../src/scene.mjs';
import {writeFileSync} from 'node:fs';
const surface='u 32 * v 9 * sin + sin .05 * v 33 * u 11 * + sin .04 * +';
const fold='u v 5 * sin .06 * + v .22 * + abs -10 * exp v v * -2 * exp *';
const skin={shape:'field',finish:'skin',color:'#e3a383',size:[7,1,4.6],at:[0,0,0]};
for(const [name,scene] of Object.entries({
 relief:{title:'固定剖面 · 皮沟深度变化',before:'初始形态',after:'沟槽变浅',note:'金线始终取同一条剖面。下方虚线保留初始轮廓，实线随表面同步更新。纵向放大，仅用于试拍设计。',cues:[{at:0,text:'定位中央沟槽，两侧浅纹作为固定参照。'},{at:.32,text:'沟底逐渐抬高，注意两侧肩部的位置。'},{at:.84,text:'对照初始虚线，观察沟底与两侧的高度差。'}],objects:[{...skin,profile:true,formula:surface+' '+fold+' .92 * -',endFormula:surface+' '+fold+' .18 * -'}]},
 color:{title:'局部红区 · 范围与颜色变化',before:'初始分布',after:'局部减淡',note:'固定光源、角度与表面纹理。这里只演示颜色分布，不代表生理机制或产品效果。',cues:[{at:0,text:'对照中央区域与外围底色。'},{at:.45,text:'局部颜色逐渐接近周围，皮纹不移动。'}],objects:[{...skin,formula:surface,size:[7,.45,4.6],color:'#efb495',endColor:'#b83136',mask:'u u * v v * + -4 * exp u 19 * v 8 * + sin .12 * 1 + * 1 t .91 * - *'}]}
})){
 writeFileSync('output/'+name+'.html',await sceneFile({...scene,camera:[.6,6,10]}));
}
