// Build a private gallery from the four project examples only. No external requests.
import {chromium} from 'playwright-core';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const cards=JSON.parse(await readFile(new URL('../skills/science-visual/cases.json',import.meta.url),'utf8'));
const out=new URL('../output/visual-library/',import.meta.url);
await mkdir(out,{recursive:true});
const samples={'section-depth':'Raman-3D-v3','signal-timeline':'Raman-2D-refined','fiber-motion':'fiber-motion-v3','lamellar':'lipid-motion-v3'};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const browser=await chromium.launch({channel:'chrome',headless:true});
const sections=[];
try{
 for(const c of cards){
  const name=samples[c.id];if(!name)continue;
  const src=new URL('../'+name+'.html',out);
  try{await readFile(src)}catch{continue}
  const p=await browser.newPage({offline:true,viewport:{width:1080,height:780}});
  await p.route(/^https?:/,r=>r.abort());
  await p.goto(src.href);
  for(const percent of [0,70]){
   await p.evaluate(async n=>{
    const slider=document.querySelector('input');slider.value=slider.max*n/100;slider.dispatchEvent(new Event('input'));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   },percent);
   await writeFile(new URL(c.id+'-'+percent+'.jpg',out),await p.screenshot({type:'jpeg',quality:88,fullPage:true}));
  }
  await p.close();
  sections.push(`<article><h2><a href="../${name}.html">${esc(c.name)} ↗</a></h2><small>${esc(c.source)} · ${c.id}</small>
  <div><img src="${c.id}-0.jpg" alt="起点"><img src="${c.id}-70.jpg" alt="70% 进度"></div>
  <p>${esc(c.principle)}</p><p>${esc(c.id==='signal-timeline'?c.html:c.three)}</p>
  ${c.params?'<code>'+esc(JSON.stringify(c.params))+'</code>':''}</article>`);
 }
}finally{await browser.close()}
await writeFile(new URL('index.html',out),`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>科学可视化设计案例</title><style>body{margin:auto;max-width:1250px;padding:5vw;background:#f7f9fa;font:16px/1.6 system-ui;color:#20344a}h2{margin-bottom:0}a{color:#15646c}article{padding:22px 0;border-top:1px solid #cad4dc}div{display:flex;gap:1%;margin:15px 0}img{width:49.5%;object-fit:contain}code{overflow-wrap:anywhere}small{color:#52677a}@media(max-width:680px){div{display:block}img{width:100%}}</style><h1>科学可视化设计案例</h1><p>点击作品名称可播放。两帧分别取自起点和 70% 进度，仅供设计参考。</p>${sections.join('')}`);
console.log('gallery',sections.length);
