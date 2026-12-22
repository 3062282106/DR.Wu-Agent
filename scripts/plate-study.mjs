import fs from 'node:fs';
import {sceneData} from '../src/scene.mjs';
import {plateFile} from '../src/plate-file.mjs';
const data=sceneData({mode:'plate',title:'离体角栓 · 液面经过时，边缘变了吗？',left:'A　无酸匹配基质',right:'B　达尔肤 8% 复合酸精华',note:'先看浅色薄缘，再观察深色帽端。两侧演示相同的进液过程。',liquid:true,plate:'角栓显微形态',ref:'comedometry',seconds:12,cues:['01　定位　观察末端薄片与周围颗粒的相对位置。','02　进液　沿液面观察折射造成的短暂边缘偏移。','03　复核　液面通过后，角栓轮廓保持不变。不能据此推断溶解或脱落。']});
fs.writeFileSync('output/study.html',await plateFile(data,fs.readFileSync('output/cast.png')));
const cells=sceneData({mode:'plate',title:'角质细胞 · 铺排与褶皱',note:'沿浅染区域向右观察，比较单层轮廓和重叠边缘。',left:'染色视野',plate:'角质细胞显微染色',ref:'corneocytes',seconds:10,cues:['01　从浅染区辨认多边形轮廓。','02　追踪相邻细胞交界，观察边缘的连续性。','03　右侧褶皱处颜色较深，不能直接推断屏障功能。']});
fs.writeFileSync('output/cells.html',await plateFile(cells,fs.readFileSync('output/cells.png')));
