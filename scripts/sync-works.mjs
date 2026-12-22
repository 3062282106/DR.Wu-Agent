import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {miaodaConfig,publishWork} from '../src/miaoda.mjs';

const apply=process.argv.includes('--apply');
const items=[
 {file:'output/study.html',title:'离体角栓 · 液面经过时，边缘变了吗？',type:'WebGL 观察演示',
  summary:'双视野同步演示进液折射过程。先看浅色薄缘，再观察深色帽端。两侧共用同一张合成底图，未模拟组间功效差异。',
  experimentPlan:'固定显微倍率、光照与相机位置，记录液面经过前后同一角栓薄缘与周围颗粒的相对位置。',
  references:['PMC4142174 Fig 11（合成参考底图）','离体角栓观察设计'],agentRunId:'seed-study-20261222'},
 {file:'output/cells.html',title:'角质细胞 · 铺排与褶皱',type:'WebGL 观察演示',
  summary:'静止染色视野分阶段读图。沿浅染区域向右观察多边形轮廓和折叠重叠边缘。',
  experimentPlan:'固定显微镜倍率与染色条件，区分单层铺排区域与褶皱重叠区域的边界连续性。',
  references:['PMC4142174 Fig 2（合成参考底图）'],agentRunId:'seed-cells-20261222'},
 {file:'output/relief.html',title:'固定剖面 · 皮沟深度变化',type:'Three.js 交互演示',
  summary:'初始形态 → 沟槽变浅。金线始终取同一条剖面，下方虚线保留初始轮廓，实线随表面同步更新。纵向放大，仅用于试拍设计。',
  experimentPlan:'锁定皮肤成像部位与扫描线位置，重复拍摄基线与观察点轮廓并对比沟底高度差。',
  references:['程序化仿肤表面预演（无产品测量数据）'],agentRunId:'seed-relief-20261222'},
 {file:'output/color.html',title:'局部红区 · 范围与颜色变化',type:'Three.js 交互演示',
  summary:'初始分布 → 局部减淡。固定光源、角度与表面纹理，仅演示局部颜色分布变化，不代表生理机制或产品效果。',
  experimentPlan:'固定偏振光、曝光与白平衡，同框保留灰卡，比较同一面颊区域与外围底色的相对变化。',
  references:['程序化仿肤颜色分布预演（无产品测量数据）'],agentRunId:'seed-color-20261222'}
];
async function captureCover(htmlPath){
 const {chromium}=await import('playwright-core');
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 try{
  const page=await browser.newPage({viewport:{width:1040,height:720},offline:true});
  await page.goto(pathToFileURL(resolve(htmlPath)).href,{waitUntil:'load'});
  await page.waitForTimeout(350);
  await page.locator('#play').click().catch(()=>{});
  await page.locator('input[type=range]').evaluate(el=>{el.value='500';el.dispatchEvent(new Event('input',{bubbles:true}));}).catch(()=>{});
  await page.waitForTimeout(200);
  const target=page.locator('canvas');
  return await target.screenshot({type:'jpeg',quality:86});
 }finally{await browser.close();}
}
const available=items.filter(x=>existsSync(x.file));
if(!apply){
 console.log('待上传示例数',available.length,'（加 --apply 执行上传）');
 for(const x of available)console.log('-',x.file,readFileSync(x.file).length,'bytes',x.title);
 process.exit(0);
}
const config=await miaodaConfig({force:true});
if(!config)throw Error('未找到妙搭凭证。请先按 DPAPI 命令保存 %LOCALAPPDATA%\\DWScienceBot\\miaoda.xml 或设置 MIAODA_API_KEY。');
for(const x of available){
 const html=readFileSync(x.file);
 const cover=await captureCover(x.file);
 const res=await publishWork({
  task:x.agentRunId,dynamic:true,outputs:[html],cover,title:x.title,summary:x.summary,
  experimentPlan:x.experimentPlan,references:x.references,sourceType:'seed_demo',
  scene:{mode:x.type.startsWith('WebGL')?'plate':'three'},config,qa:'试播通过'
 });
 console.log('已上传',x.title,'-> id:',res.id,'cover:',res.coverUrl,'html:',res.htmlUrl);
}
