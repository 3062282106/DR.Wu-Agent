import {writeFileSync,mkdirSync} from 'node:fs';
import {sceneFile} from '../src/scene.mjs';

// Synthetic art-direction checks. Only public scene parameters are used.
function fibers(){
 const objects=[];
 let seed=9231;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 const deep=['#ad7886','#d09082','#9b7182','#c1a2a7','#956970'];
 for(let i=0;i<33;i++){
  const distant=i<19;
  const color=distant?deep[i%5]:['#e1a685','#c77461','#f4c3a3','#e9c7ac'][i%4];
  const z=distant?rand()*2.25-2.6:rand()*1.8-.3;
  const w=distant?.08+.1*rand():.14+.14*rand();
  const y=distant?(rand()-.5)*4:(i-25.6)*.32;
  const phase=rand()*6.28,angle=distant?(rand()>.5?1:-1)*(22+rand()*51):8+Math.sin(i*3)*12;
  const trace=Array.from({length:10},(_,j)=>[
   (.46*Math.sin(j*1.35+phase)+.31*Math.cos(j*2.18+phase)+.41*Math.sin(j*1.3))/w,
   (.5*Math.sin(j*1.48+phase)+.21*Math.cos(j*2.4-phase))/w
  ]);
  const at=[rand()-.5,y,z];
  objects.push({shape:'fiber',color,at,to:[at[0],y*.83,z],rotate:[0,0,angle+90],size:[w,10.5,w*.87],
   strands:distant?6:11,splay:distant?3.6:1.65,trace,endTrace:trace.map(([x,z])=>[x*.22,z*.52]),
   irregularity:.86,roughness:.46,window:[rand()*.17,.81+rand()*.19]});
 }
 return {title:'纤维束的弯曲与舒展',note:'跟随中央的浅色纤维束，观察弯曲幅度如何变化。纤维数量与颜色保持不变。',before:'弯曲交织',after:'沿轴舒展',seconds:10,
  cues:[{at:0,text:'浅色纤维起伏较大，前后几束在视野中交错。'},{at:.32,text:'观察同一束纤维，比较相邻波峰之间的弯曲程度。'},{at:.82,text:'弯曲幅度减小，仍可见不同走向的纤维。'}],framing:'macro',camera:[1.1,1.8,13],objects};
}
function lamellae(){
 const objects=[];
 for(const s of [-1,1]){
  for(let i=0;i<6;i++){
   const x=(i%3-1)*4.1+(i>2?.96:-.68);
   objects.push({shape:'cell',color:i>2?'#aa7777':'#cf8f7b',size:[4.36,.83+i%3*.08,2.45],at:[x,s*(i>2?1.91:1.12),-.15+Math.cos(i+1)*.13],
    irregularity:.85,rotate:[s*4,-4+i%3*4,s*(i%3-1)*2.5],bend:-s*.11,ripple:.055});
  }
 }
 for(let i=0;i<10;i++){
  const y=(i-4.5)*.132;
  const split=.32*Math.sin(i*1.59),width=.46+.8*Math.cos(y*2.1)**2;
  for(const s of [-1,1]){
   const len=5.82-s*split;
   const x=split+s*len*.5;
   const amp=1.28*(1-Math.abs(y))*Math.sin(i*.76);
   objects.push({shape:'sheet',at:[x+s*width/2,y,.16],to:[x+s*.055,y,.16],color:i%3===0?'#f1c494':'#e6b076',
    size:[len,.054,2.24],bend:amp,endBend:.12,ripple:.48,endRipple:.10,irregularity:.66,roughness:.54,
    window:[.03+.026*i,.7+.03*i]});
  }
 }
 return {title:'角质层细胞间的脂质片层',note:'示意性放大细胞间隙，比较片层的取向与连续性。变化路径是假设，未对应实际修复时间。',before:'间隔不均',after:'趋于平行',
  cues:[{at:0,text:'观察中央浅金色薄层的边缘和间断位置。'},{at:.28,text:'沿同一层追踪，左右两段逐步靠近。'},{at:.87,text:'片层之间的间距更加均匀。按住起点可对照。'}],
  seconds:9,camera:[2.3,.72,13],framing:'macro',objects};
}
mkdirSync('output',{recursive:true});
const patch={title:'局部形变与相邻区域',before:'表面起伏',after:'中心趋平',note:'比较中央与边缘的轮廓。位移仅用于演示空间范围。',camera:[1,6,7],framing:'macro',backdrop:'dark',
 objects:[{shape:'mosaic',color:'#cd8876',size:[9,.64,7],at:[0,0,0],columns:10,rows:8,gap:.07,endGap:.022,region:[0,0,.82],bend:.2,ripple:.8,endRipple:.14,endBend:.02}]};
const profile={title:'表面沟槽与剖面',before:'起点',after:'末态',note:'保持取样线不动，对照沟槽的深度。',camera:[2,6,9],framing:'macro',
 objects:[{shape:'field',finish:'skin',profile:true,color:'#d7a68b',size:[10,1,9],at:[0,0,0],formula:'u v .24 * + 6 * gauss -.39 *',endFormula:'u v .24 * + 6 * gauss -.12 *'}]};
const cases=[['fiber-motion',fibers()],['lipid-motion',lamellae()],['local-motion',patch],['groove-motion',profile]];
const panels=[];
for(const [file,spec] of cases){
 const data=await sceneFile(spec);
 writeFileSync('output/'+file+'.html',data);
 if(!process.argv.includes('--check'))continue;
 const {frames}=await import('../src/review.mjs');
 const images=await frames(data);
 console.log(file,images.map(b=>b.length));
 panels.push('<article><a href="'+file+'.html">'+spec.title+' ↗</a><div>'+images.map((b,i)=>
  '<figure><img src="data:image/jpeg;base64,'+b.toString('base64')+'"><figcaption>'+['起点','中段','末态'][i]+'</figcaption></figure>').join('')+'</div></article>');
}
if(panels.length){
 writeFileSync('output/material-check.html',`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DR.WU · 动效检查</title>
 <style>body{margin:4% auto;background:#f6f5f5;color:#292630;font:15px/1.6 system-ui;width:min(1200px,92%)}article{margin:28px 0}div{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}a{font-weight:600;color:inherit;text-underline-offset:4px}figure{margin:14px 0 0}img{display:block;width:100%;border-radius:9px}figcaption{padding-top:5px;color:#6a676e}@media(max-width:640px){div{grid-template-columns:1fr}}</style>
 <h1>DR.WU　动效检查</h1>同一机位对照起点、中段与末态。点击标题打开可交互的几何演示。${panels.join('')}</html>`);
}
