import fs from 'node:fs';
import {publicationNotice} from './notices.mjs';
export const assetsFile=new URL('../output/science-images/assets.json',import.meta.url);
const species=[
 /\b(?:mouse|mice|murine)\b|小鼠/i,/\brats?\b|大鼠/i,
 /\b(?:fish|fishes|catfish|zebrafish|tilapia|salmon|carp|sharks?|cod)\b|鱼类|鱼皮|斑马鱼/i,
 /\b(?:piglets?|pigs?|porcine|swine)\b|猪皮|猪源/i,/\b(?:bovine|cow|calf|cattle)\b|牛皮|牛源/i,
 /\b(?:rabbits?|lapine)\b|兔皮|家兔/i,/\b(?:sheep|ovine|goats?|caprine)\b|羊皮|羊源/i,
 /\b(?:opossums?|hamsters?|guinea pigs?|canine|dogs?|feline|cats?|monkeys?|macaques?)\b/i
];
// FISH is also an imaging technique. An acronym alone is not a specimen.
const speciesOf=text=>species.filter(re=>re.test(text.replace(/\bFISH\b/g,'')));
const axes={
 modality:{共聚焦:'confocal|CLSM|\\bRCM\\b',多光子:'multiphoton|two.photon|\\bMPM\\b|双光子',透射电镜:'transmission electron|TEM',扫描电镜:'scanning electron|SEM (?:image|micrograph|of)',拉曼:'raman',荧光:'fluorescen|immunofluor',皮肤镜:'dermoscop',组织染色:'staining|haematoxylin|hematoxylin|H&E',光学相干断层:'optical coherence|OCT image',显微:'microscop|micrograph',超声:'ultrasound|ultrasonograph'},
 structure:{角质层:'stratum corneum|corneocyte',屏障:'barrier|TEWL',胶原:'collagen',表皮:'epiderm',真皮:'dermis|dermal layer',毛囊:'follic',皮脂:'sebaceous|sebum',脂质:'lipid|ceramide|lamella',角质形成细胞:'keratinocyte',黑色素:'melanin|melano[cs]',弹性纤维:'elastin|elastic fiber',紧密连接:'tight junction|claudin',细胞核:'nuclei|nucleus|DAPI'},
 specimen:{人源:'human|volunteers?|人体|人皮肤',动物:'animal model',离体:'ex vivo',体外:'in vitro|culture[ds]|reconstructed'}
};
const patterns=Object.fromEntries(Object.entries(axes).map(([name,axis])=>[name,
 Object.entries(axis).map(([key,re])=>[key,new RegExp(re.replace('TEM','\\bTEM\\b'),'i')])]));
function tags(text,set){return patterns[set].filter(([key,re])=>re.test(text)||text.includes(key)).map(([key])=>key)}
export function describe(caption){
 const specimen=tags(caption,'specimen');
 if(!specimen.includes('动物')&&speciesOf(caption).length)specimen.push('动物');
 return {modality:tags(caption,'modality'),structure:tags(caption,'structure'),specimen,
 scale:caption.match(/scale\s*bars?[^.;\n]{0,40}?\d+(?:\.\d+)?\s*(?:nm|[µμu]m|mm)\b/i)?.[0]};
}
export function visualMatcher(query){
 const {modality,specimen}=describe(query),requested=speciesOf(query);
 const specific=modality.filter(k=>k!=='显微');
 return item=>{
  const caption=item.caption||item.excerpt||item.text||'';
  if(/反射(?:式)?共聚焦|\brcm\b|reflectance confocal/i.test(query)&&!/\brcm\b|reflectance confocal/i.test(caption))return false;
  if(/^(?:box plots?|volcano plot|chromatograms?|cumulative amount|bar graph|forest plot|flow chart|proportions of|data collection|time.course|scatter plot)/i.test(caption)&&!/(?:plot|graph|曲线|统计图)/i.test(query))return false;
  const kind=item.modality??describe(caption).modality;
  if(specific.length&&!specific.some(k=>kind.includes(k)))return false;
  const source=[item.title,caption,item.warning].filter(Boolean).join(' ');
  const samples=new Set([...(item.specimen||[]),...describe(source).specimen]);
  if(samples.has('动物')&&!specimen.includes('动物'))return false;
  if(requested.length&&!speciesOf(source).some(k=>requested.includes(k)))return false;
  return specimen.every(k=>samples.has(k));
 };
}
let stamp,assets=[];
export function selectAssets(query,items){
 if(!items){
  const m=fs.statSync(assetsFile,{throwIfNoEntry:false})?.mtimeMs;
  if(!m)return [];
  if(stamp!==m){assets=JSON.parse(fs.readFileSync(assetsFile));stamp=m}
  items=assets;
 }
 const {modality,structure}=describe(query),matches=visualMatcher(query);
 if(!structure.length)return [];
 const surface=/俯视|表面|皮纹|平面观|en.face|surface/i.test(query);
 const section=/剖面|断面|切面|切片|section/i.test(query);
 const score=a=>{
  const caption=a.caption||'';
  const planar=/en.face|dermatoglyph|flat enucleated|polygonal cells|skin topography/i.test(caption);
  const cut=/cross.section|cryosection|histologic|biops|vertical section/i.test(caption);
  const chart=/schematic|workflow|plot|quantification|graphs?|protocol/i.test(caption.slice(0,100));
  return modality.filter(k=>a.modality.includes(k)).length*3+Number(!!a.scale)+
   (a.modality.length?2:0)+(planar&&surface||cut&&section?6:0)-(cut&&surface||planar&&section?5:0)-
   (chart?4:0)+Number(a.specimen.includes('人源'))+Number(a.structure.some(k=>structure.includes(k)&&tags(caption.slice(0,80),'structure').includes(k)));
 };
 return items.filter(a=>structure.every(k=>a.structure.includes(k))&&matches(a)&&
  (!modality.length||modality.some(k=>a.modality.includes(k)||k==='显微'&&a.modality.length)))
  .map(a=>({a,rank:score(a)})).sort((a,b)=>b.rank-a.rank).map(x=>x.a).filter(a=>!publicationNotice(a)).slice(0,3).map(a=>({figure:a.figure,text:a.caption,
   warning:[...a.modality,...a.specimen,a.scale].filter(Boolean).join(' · ')}));
}
