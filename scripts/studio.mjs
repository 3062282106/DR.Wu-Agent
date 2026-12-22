import {build} from 'esbuild';
import {writeFileSync,mkdirSync} from 'node:fs';
const js=(await build({entryPoints:['src/gloss.mjs'],bundle:true,write:false,minify:true})).outputFiles[0].text;
mkdirSync('output',{recursive:true});
writeFileSync('output/gloss.html',`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>光泽校准 · DR.WU</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e9efed;color:#133d39;font:15px/1.6 system-ui,sans-serif}main{width:min(92%,960px);margin:4vh auto}header,nav,footer{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}header{border-bottom:1px solid #bacdc9;padding-bottom:14px;letter-spacing:.12em}b{font-size:20px}small,output{font:13px monospace}h1{font-size:clamp(25px,4vw,40px);line-height:1.25;margin:26px 0 8px}p{margin:0 0 20px}section{position:relative;background:#122e30;border-radius:18px;overflow:hidden;color:white}canvas{display:block;width:100%;aspect-ratio:2.25}aside{position:absolute;left:4%;top:5%;font-size:12px;letter-spacing:.08em;color:#cde4db}nav{padding:17px 4%;background:#153937}input{accent-color:#c4e9bc;min-width:80px;flex:1}button{border:0;border-radius:24px;padding:11px 20px;background:#ccf2c6;color:#173733;font-weight:bold;cursor:pointer}footer{padding:18px 0;color:#345f56;font-size:14px}output{min-width:50px}</style>
<main><header><b>DR.WU</b><small>OPTICS LAB &nbsp; / &nbsp; DW-V001</small></header>
<h1>灯一移，光泽也会变吗？</h1><p>固定镜头与仿肤板，拖动滑杆改变灯位。观察亮带随灯位的移动，播放至末帧后停留。</p>
<section><canvas></canvas><aside>01　弧面仿肤板　 /　固定机位</aside>
<nav><button id="play">暂停</button><span>灯位</span><input aria-label="灯位角度" type="range" min="-60" max="60" value="0"><output>0°</output><button id="reset">复位</button></nav></section>
<footer><span>试拍时锁定灯位、距离、曝光与白平衡，保留同框灰卡。</span><small>光学预演 · 无产品测量数据</small></footer></main>
<script>${js.replaceAll('</script','<\\/script')}</script></html>`);
