import fs from 'node:fs';
import {load} from 'cheerio';
import {foundation} from '../src/foundation.mjs';
import {suitablePmcFigure} from '../src/pmc-assets.mjs';
import {setPriority,constants} from 'node:os';
try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const dir='output/science-images/',queue=[];
fs.mkdirSync(dir,{recursive:true});
const index=dir+'index.json';
const results=fs.existsSync(index)?JSON.parse(fs.readFileSync(index,'utf8')).filter(x=>fs.existsSync(dir+x.name)&&(!x.year||suitablePmcFigure(x))):[];
const known=new Set(results.map(x=>x.name.toLowerCase()));
const onlyNew=process.argv.includes('--pmc');
const db=foundation(),docs=onlyNew?[]:db.list();
db.close();
for(const p of docs){
 if(!/^PMC\d+$/.test(p.id)||!p.figureCount)continue;
 const xml=fs.readFileSync('local/open/'+p.id+'.xml','utf8'),$=load(xml,{xmlMode:true});
 const figs=[];
 $('article > body fig').each((_,e)=>{
 const n=$(e),id=n.attr('id'),file=n.find('graphic').first().attr('xlink:href'),caption=n.children('caption').text().trim();
 if(!/^[\w.-]+$/.test(id||'')||!/^[-\w.]+\.jpe?g$/i.test(file||'')||n.find('permissions,attrib,license').length||/reproduc|permission|adapted|courtesy|copyright|©|licensed|created with|biorender|from ref|reprinted|patient|portrait|face of|facial photograph|case report|year.old|provided by/i.test(n.text())||caption.length<20)return;
 const type=/dermoscop|confocal|microscop|histolog|immunofluorescen|staining|micrograph|tomography|ultrasound|raman/i.test(caption)?'显微与仪器':/schematic|mechanism|pathway|illustrat|diagram|structure/i.test(caption)?'机制与结构':/hydration|water loss|tewl|elasticity|erythema|wrinkle|pigmentation|skin barrier|ceramide|epiderm/i.test(caption)?'指标与结果':'';
 if(!type)return;
 figs.push({id:p.id,doi:p.doi,title:p.title,authors:p.authors,license:p.license,figure:p.url+'figure/'+id+'/',label:n.children('label').text(),caption,type,src:'https://pmc-oa-opendata.s3.amazonaws.com/'+p.id+'.1/'+file,name:p.id+'-'+id+'.jpg'});
 });
 queue.push(...figs.sort((a,b)=>Number(b.type==='显微与仪器')-Number(a.type==='显微与仪器')).slice(0,3))
}
if(onlyNew){
 const {choices}=JSON.parse(fs.readFileSync('local/pmc-assets.json','utf8'));
 for(const row of choices){
  if(!/^PMC\d+-[\w.-]+\.jpg$/.test(row.name)||!/^https:\/\/pmc-oa-opendata\.s3\.amazonaws\.com\/PMC\d+\.\d+\/[-\w.]+\.jpe?g$/i.test(row.src)||
    !/^https:\/\/creativecommons\.org\/licenses\/by\/[234]\.0\/$/.test(row.license))continue;
  if(suitablePmcFigure(row))queue.push(row);
 }
}
console.log('candidates',queue.length,'already indexed',results.length);
function save(){
 fs.writeFileSync(index+'.tmp',JSON.stringify(results));
 fs.renameSync(index+'.tmp',index);
}
let added=0;
async function run(){while(queue.length){
 const x=queue.shift(),path=dir+x.name;
 const key=x.name.toLowerCase();
 if(known.has(key))continue;
 known.add(key);
 try{
 if(!fs.existsSync(path)){
 const r=await fetch(x.src,{signal:AbortSignal.timeout(9000),redirect:'error'});
 if(!r.ok||Number(r.headers.get('content-length'))>6000000){await r.body?.cancel();continue}
 const chunks=[];let size=0;
 for await(const chunk of r.body){size+=chunk.length;if(size>6000000)break;chunks.push(chunk)}
 if(size>6000000)continue;
 const b=Buffer.concat(chunks);
 if(b.length<1500||b.length>6000000||b.readUInt16BE(0)!==65496||b.readUInt16BE(b.length-2)!==65497)continue;
 fs.writeFileSync(path,b)
 }
 results.push(x);added++;
 }catch{}
 if(added&&added%50===0){save();console.log('added',added)}
}}
await Promise.all(Array.from({length:4},run));
results.sort((a,b)=>a.name.localeCompare(b.name));
save();
const esc=t=>String(t||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const cards=results.map(x=>'<article><a href="science-images/'+x.name+'"><img loading="lazy" src="science-images/'+x.name+'"></a><b>'+x.id+' · '+x.type+' · '+esc(x.label)+'</b><p>'+esc(x.caption)+'</p><details><summary>'+esc(x.title)+'</summary>'+esc(x.authors)+' · '+esc(x.doi)+'</details><a href="'+x.figure+'">原图页</a> · <a href="'+x.license+'">论文许可</a></article>').join('');
fs.writeFileSync('output/科学图库.html','<!doctype html><meta charset=utf-8><title>科学图库</title><style>body{margin:4%;font:15px/1.6 system-ui;color:#193f41;background:#f3f7f7}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(330px,100%),1fr));gap:18px}article,input,select{background:white;padding:16px;border:1px solid #dae5e5;border-radius:10px}img{width:100%;height:240px;object-fit:contain}p{max-height:130px;overflow:auto}a{color:teal}header{position:sticky;top:0;background:#f3f7f7;padding:12px 0}</style><h1>科学图库</h1>本机研究参考 · 图注自动分类 · 单图权属与适用性待核实，外用前请核对出处<header><input placeholder="主题、英文关键词或 DOI"> <select><option value="">全部</option><option>显微与仪器</option><option>机制与结构</option><option>指标与结果</option></select> <span></span></header><main>'+cards+'</main><script>const q=document.querySelector("input"),s=document.querySelector("select");const words={"皮肤":"skin","共聚焦":"confocal","拉曼":"raman","皮肤镜":"dermoscop","超声":"ultrasound","显微":"microscop","表皮":"epiderm","神经酰胺":"ceramide","屏障":"barrier","保湿":"hydration","胶原":"collagen","色素":"pigment","乳液":"emulsion","痤疮":"acne","光老化":"photoag","防晒":"sunscreen","透明质酸":"hyaluronic","皱纹":"wrinkle","红斑":"erythema","黑色素":"melanin"};function update(){let n=0;for(const a of document.querySelectorAll("article")){a.hidden=!q.value.trim().toLowerCase().split(/ +/).every(t=>a.textContent.toLowerCase().includes(t)||a.textContent.toLowerCase().includes(words[t]||t))||!a.textContent.includes(s.value);if(!a.hidden)n++}document.querySelector("span").textContent=n+" 张"}q.oninput=s.onchange=update;update()</script>');
console.log('images',results.length)
