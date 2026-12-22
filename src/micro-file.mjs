import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
let js;
export async function microFile(data){
 js??=(await build({entryPoints:[fileURLToPath(new URL('./micro-view.mjs',import.meta.url))],bundle:true,write:false,minify:true})).outputFiles[0].text;
 const safe=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return Buffer.from(`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>角栓观察 · DR.WU</title>
<style>*{box-sizing:border-box}body{margin:auto;width:min(94%,1040px);background:#f5f6f3;color:#142d34;font:15px/1.6 "Microsoft YaHei",sans-serif}header,nav,footer,.pair{display:flex;align-items:center;gap:12px;justify-content:space-between}header{padding:24px 0 12px;border-bottom:1px solid #c9d2ce;letter-spacing:2px;font-size:12px}b{font-size:21px}h1{font-size:clamp(21px,3vw,32px);margin:20px 0 0}p{margin:4px 0 18px;color:#546769}main{background:#122b32;border-radius:14px;overflow:hidden;color:white}.pair{padding:12px 0;font-size:14px}.pair div{width:50%;text-align:center}i{color:#94d8c7;margin-right:10px;font-style:normal}canvas{display:block;width:100%;aspect-ratio:2;height:auto}#cue{padding:14px 20px 0;color:#daf0ea}nav{padding:14px 18px;flex-wrap:wrap}button{cursor:pointer;background:#25464c;border:0;color:white;border-radius:8px;padding:9px 14px}#play{background:#adedd8;color:#123337}input{flex:1;min-width:80px;accent-color:#adedd8}footer{padding:15px 0;color:#53686c;font-size:13px}@media(max-width:600px){nav{gap:6px;padding:10px}button{padding:6px}input{flex-basis:100%}.pair{font-size:12px}#cue{font-size:13px}}</style>
<header><b>DR.WU</b>MICROSCOPY　/　01</header>
<h1>离体角栓观察 · 轮廓与位移</h1><p>两侧使用相同的合成样本。比较进液前后的位置、边缘与明暗。</p>
<main><div class="pair"><div><i>A</i>${safe(data.left)}</div><div><i>B</i>${safe(data.right)}</div></div><canvas width="1200" height="600"></canvas><div id="cue"></div>
<nav><button id="play">暂停</button><input aria-label="观察进度" type="range" min="0" max="1000" value="0"><button id="guide">隐藏定位线</button><button id="zoom">放大细节</button><button id="reset">复位</button></nav></main>
<footer>明场风格模拟 · 不代表真实显微图像或产品功效。离体观察不能直接推断真人去黑头效果。</footer>
<script>${js.replaceAll('</script','<\\/script')}</script></html>`);
}
