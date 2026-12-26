import fs from 'node:fs';
import {publicationNotice} from './notices.mjs';
export const assetsFile=new URL('../output/science-images/assets.json',import.meta.url);
const axes={
 modality:{共聚焦:'confocal|CLSM',透射电镜:'transmission electron|TEM',扫描电镜:'scanning electron|SEM (?:image|micrograph|of)',拉曼:'raman',荧光:'fluorescen|immunofluor',皮肤镜:'dermoscop',组织染色:'staining|haematoxylin|hematoxylin|H&E',光学相干断层:'optical coherence|OCT image',显微:'microscop|micrograph',超声:'ultrasound|ultrasonograph'},
 structure:{角质层:'stratum corneum|corneocyte',屏障:'barrier|TEWL',胶原:'collagen',表皮:'epiderm',真皮:'dermis|dermal layer',毛囊:'follic',皮脂:'sebaceous|sebum',脂质:'lipid|ceramide|lamella',角质形成细胞:'keratinocyte',黑色素:'melanin|melano[cs]',弹性纤维:'elastin|elastic fiber',紧密连接:'tight junction|claudin',细胞核:'nuclei|nucleus|DAPI'},
 specimen:{人源:'human|volunteers?',动物:'mouse|mice|murine|rats?|zebrafish',离体:'ex vivo',体外:'in vitro|culture[ds]|reconstructed'}
};
const patterns=Object.fromEntries(Object.entries(axes).map(([name,axis])=>[name,
 Object.entries(axis).map(([key,re])=>[key,new RegExp(re.replace('TEM','\\bTEM\\b').replace('rats?','\\brats?\\b'),'i')])]));
function tags(text,set){return patterns[set].filter(([key,re])=>re.test(text)||text.includes(key)).map(([key])=>key)}
export function describe(caption){
 return {modality:tags(caption,'modality'),structure:tags(caption,'structure'),specimen:tags(caption,'specimen'),
 scale:caption.match(/scale\s*bars?[^.;\n]{0,40}?\d+(?:\.\d+)?\s*(?:nm|[µμu]m|mm)\b/i)?.[0]};
}
let stamp,assets=[];
export function selectAssets(query,items){
 if(!items){
  const m=fs.statSync(assetsFile,{throwIfNoEntry:false})?.mtimeMs;
  if(!m)return [];
  if(stamp!==m){assets=JSON.parse(fs.readFileSync(assetsFile));stamp=m}
  items=assets;
 }
 const {modality,structure,specimen}=describe(query);
 if(!structure.length)return [];
 const score=a=>structure.filter(k=>a.structure.includes(k)).length*4+modality.filter(k=>a.modality.includes(k)).length*3+Number(!!a.scale);
 return items.filter(a=>structure.every(k=>a.structure.includes(k))&&(!modality.length||modality.some(k=>a.modality.includes(k)))&&
  (!specimen.length||specimen.some(k=>a.specimen.includes(k)))&&(!a.specimen.includes('动物')||specimen.includes('动物')))
  .sort((a,b)=>score(b)-score(a)).filter(a=>!publicationNotice(a)).slice(0,3).map(a=>({figure:a.figure,text:a.caption,
   warning:[...a.modality,...a.specimen,a.scale].filter(Boolean).join(' · ')}));
}
