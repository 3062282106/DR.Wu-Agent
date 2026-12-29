import {readFileSync} from 'node:fs';
let library;
export function selectDesign(format,brief,question='',preferences={}){
 const query=(brief+' '+question).toLowerCase();
 if(process.env.DW_VISUAL_CASES==='off'||/不要参考案例|不用案例|不参考案例|不沿用风格/.test(question))return;
 try{
  library??=JSON.parse(readFileSync(new URL('../skills/science-visual/cases.json',import.meta.url),'utf8'));
  const hits=library.map(c=>{
   const subject=c.match.filter(k=>query.includes(k)).length;
   const related=c.related.filter(k=>query.includes(k)).length;
   const bonus=c.preferred===format;
   return {c,score:subject&&subject*3+Math.min(5,related)+(bonus&&subject+related>=2?9:0)};
  }).filter(x=>x.score>=4).sort((a,b)=>b.score-a.score);
  if(!hits.length)return;
  const c=hits[0].c;
  const style=question+' '+brief+' '+JSON.stringify(preferences);
  const neutral=!/黑底|暗底|深色|暗色|指定配色|原图配色|单色|灰度|保持原|不要改|不改|沿用|固定机位|正视|正面|俯视|垂直|不倾斜|无伪彩|黑白|反射式/.test(style);
  const params=format==='three'&&neutral?c.params:undefined;
  const note='设计经验（仅构图参考，当次要求、偏好和科学原图优先，可自由改动或忽略）'+c.principle+(neutral?c[format]:'')+(params?' 参考参数，camera 是镜头位置，后三项用于 signals。'+JSON.stringify(params):'');
  return {id:c.id,note,params};
 }catch{return}
}

// Suggestions only fill absent parameters. Never adjust scientific coordinates,
// object identity, time points or signal measurements.
export function applyDesign(raw,design){
 if(!raw||raw.mode||!Array.isArray(raw.objects))return raw;
 const section=raw.objects.some(o=>o?.section);
 const opts=design?.params;
 if(!section||!opts||raw.optics==='reflectance'||raw.sweep)return raw;
 const result={...raw,camera:raw.camera??opts.camera,backdrop:raw.backdrop??opts.backdrop};
 if(Array.isArray(raw.signals))result.signals=raw.signals.map(s=>({
  palette:opts.palette,opacity:opts.opacity,irregularity:opts.irregularity,...s
 }));
 return result;
}
export function reviseParameters(scene,critique){
 if(!scene||scene.mode||!scene.objects?.length||!critique)return;
 const s=structuredClone(scene);
 if(/裁切|出框|超出画面|取景过近|主体不全/.test(critique)&&scene.framing!=='full'){
  s.framing='full';return s;
 }
 if(/信号过浓|信号过强|信号遮挡|信号遮住/.test(critique)&&scene.signals?.some(x=>x.opacity>.6)){
  for(const x of s.signals)x.opacity=Math.min(x.opacity,.6);
  return s;
 }
 if(/塑料感|高光过强|反光过强/.test(critique)&&scene.objects.some(o=>o.finish==='tissue'&&o.roughness==null)){
  for(const o of s.objects)if(o.finish==='tissue'&&o.roughness==null)o.roughness=.85;
  return s;
 }
}
export function designRecord(format,guide,scene){
 if(!guide&&!scene)return;
 const info={format,caseId:guide?.id};
 if(scene&&format==='three'){
  info.camera=scene.camera;info.backdrop=scene.backdrop;
  info.signals=scene.signals?.map(({palette,opacity,irregularity})=>({palette,opacity,irregularity}));
 }
 return info;
}
