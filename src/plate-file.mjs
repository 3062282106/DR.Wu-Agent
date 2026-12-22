import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {localJson} from './config.mjs';
import {readFileSync} from 'node:fs';
export function refsFor(brief){
 return localJson('plate-refs',[]).filter(r=>r.keywords.some(k=>brief.toLowerCase().includes(k.toLowerCase()))&&/^[a-z0-9-]+$/.test(r.id));
}
export function referenceFor(id,brief){
 const ref=refsFor(brief).find(r=>r.id===id);
 return ref?readFileSync(new URL('../local/'+ref.id+'.jpg',import.meta.url)):undefined;
}
let js;
export async function plateFile(d,png){
 if(!png||png.readUInt32BE(0)!==0x89504e47)throw Error('image_failed');
 js??=(await build({entryPoints:[fileURLToPath(new URL('./plate-view.mjs',import.meta.url))],write:false,bundle:true,minify:true})).outputFiles[0].text;
 const safe=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return Buffer.from(`<!doctype html><html lang="zh"><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>${safe(d.title)}</title>
<style>*{box-sizing:border-box}body{margin:0 auto;width:min(94%,${d.right?1020:640}px);background:#f6f7f5;color:#142f34;font:15px/1.6 "Microsoft YaHei",sans-serif}header,nav,.pair{display:flex;align-items:center;gap:12px;justify-content:space-between}header{padding:16px 0 10px;border-bottom:1px solid #ced7d4;letter-spacing:2px;font-size:12px}b{font-size:20px}h1{font-size:clamp(21px,3vw,29px);margin:14px 0 0}p{margin:4px 0 16px;color:#526669}main{background:#132f33;border-radius:14px;overflow:hidden;color:white}.pair{padding:10px 0}.pair div{flex:1;text-align:center}canvas{display:block;width:100%;aspect-ratio:${d.right?2:1};touch-action:none}#cue{padding:14px 18px 0;color:#dcf3ec}nav{padding:12px 18px;flex-wrap:wrap}button{cursor:pointer;background:#2b4b50;border:0;color:white;border-radius:7px;padding:9px}#play{background:#adead5;color:#103336}input{flex:1;min-width:80px;accent-color:#adead5}footer{padding:12px 0;color:#53686c;font-size:13px}@media(max-width:580px){nav{gap:5px;padding:8px}input{flex-basis:100%}.pair,#cue{font-size:12px}}</style>
<header><b>DR.WU</b>VISUAL STUDY　/　01</header><h1>${safe(d.title)}</h1><p>${safe(d.note)}</p>
<main><div class=pair><div>${safe(d.left)}</div>${d.right?'<div>'+safe(d.right)+'</div>':''}</div><canvas width=1200 height=${d.right?600:1200}></canvas><div id=cue></div><nav><button id=play>暂停</button><input aria-label="进度" type=range min=0 max=1000 value=0><span id=clock></span></nav></main><footer>拖动滑杆查看阶段说明　·　${d.right?'左右共用一张合成底图，未模拟组间功效差异。':'合成视野，仅用于观察设计。'}</footer>
<img hidden id=plate src="data:image/png;base64,${png.toString('base64')}"><script type=application/json id=cfg>${JSON.stringify(d).replaceAll('<','\\u003c')}</script><script>${js.replaceAll('</script','<\\/script')}</script></html>`);
}
