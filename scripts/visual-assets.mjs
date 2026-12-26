import fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assetsFile,describe} from '../src/visual-assets.mjs';
import {publicationNotice} from '../src/notices.mjs';
import {save} from '../src/wiki-build.mjs';
const folder=fileURLToPath(new URL('../output/science-images/',import.meta.url));
const rows=JSON.parse(fs.readFileSync(join(folder,'index.json'))).flatMap(({id,name,caption,figure,license,type,authors,title})=>{
 if(!/^PMC\d+-[\w.-]+\.jpg$/.test(name)||!figure.startsWith('https://pmc.ncbi.nlm.nih.gov/articles/'+id+'/figure/')||!fs.existsSync(join(folder,'thumbs',name))||!fs.existsSync(join(folder,name))||publicationNotice({id}))return [];
 return [{id,name,caption,figure,license,type,authors,title,...describe(caption)}];
});
save(fileURLToPath(assetsFile),JSON.stringify(rows));
const csv=[['论文','结构','成像','样本线索','标尺原句','类别','图注','原图出处','许可','缩略图'],...rows.map(a=>[a.id,a.structure.join(' / '),a.modality.join(' / '),a.specimen.join(' / '),a.scale,a.type,a.caption,a.figure,a.license,'thumbs/'+a.name])];
save(join(folder,'科学视觉索引.csv'),'\ufeff'+csv.map(row=>row.map(v=>'"'+String(v||'').replace(/^[\s=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n'));
console.log({assets:rows.length,structure:rows.filter(a=>a.structure.length).length,modality:rows.filter(a=>a.modality.length).length,scale:rows.filter(a=>a.scale).length});
