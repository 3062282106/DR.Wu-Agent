const styles=`
*{box-sizing:border-box}
:root{color-scheme:light;--ink:#1f2026;--muted:#63656f;--line:#dedfe4;--accent:#674451}
body{margin:0;background:#f6f6f7;color:var(--ink);font:14px/1.55 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
main{width:min(94%,1180px);margin:0 auto;padding:clamp(14px,2.6vh,32px) 0}
header,nav,footer,.tools,.scrub,.controls,#panels{display:flex;align-items:center;gap:12px}
header,footer,.controls{justify-content:space-between}
header{border-bottom:1px solid var(--line);padding-bottom:10px}
header b{font:700 22px/1 Georgia,serif;letter-spacing:-.055em}
header small{letter-spacing:.17em;font-size:10px;color:var(--muted);font-weight:600}
h1{font-size:clamp(21px,2.2vw,31px);line-height:1.3;letter-spacing:-.025em;margin:clamp(14px,2vh,25px) 0 5px}
p{color:var(--muted);margin:0 0 16px;text-wrap:pretty}
section{border-radius:15px;overflow:hidden;background:white;box-shadow:0 2px 4px #22232d08,0 8px 28px #22232d06;outline:1px solid #19172412}
#viewport{position:relative;isolation:isolate;background:#e7e7ea}
canvas{display:block;width:100%;height:clamp(250px,49vh,640px);touch-action:none;cursor:grab}
canvas:active{cursor:grabbing}
#panels:not(:empty){background:#25262d;color:#fff;gap:0}
#panels span{flex:1;text-align:center;font-size:13px;padding:9px 3px}
#panels span+span{border-left:1px solid #ffffff30}
#tags{position:absolute;inset:0;pointer-events:none}
#tags span{position:absolute;transform:translate(-50%,-100%);background:#161821de;color:#fff;font-size:12px;padding:5px 10px;border-radius:5px;white-space:nowrap;box-shadow:0 2px 8px #1b18202b}
#tags span:after,#tags span:before{content:"";position:absolute;left:50%;top:100%}
#tags span:after{height:var(--stem);border-left:1px solid #ffffffcb;filter:drop-shadow(0 0 1px #28242b)}
#tags span:before{margin:calc(var(--stem) - 3px) 0 0 -3px;border:1px solid #54434e88;background:#fff;width:5px;height:5px;border-radius:50%}
#profile{background:#22242c;color:#dddde4;padding:8px 3%;font-size:12px}
#tags span{background:#fffffff2;color:#303f49;box-shadow:0 1px 4px #25374f16;border:1px solid #24304a20;border-radius:3px;transform:translateY(-50%);padding:4px 7px;max-width:26%;overflow:visible}
#tags span:before{display:none}
#tags span:after{left:var(--from);top:50%;width:var(--length);height:1px;transform-origin:0 0;transform:rotate(var(--angle));background:#30475788;filter:none;border:0}
#tags.night span:after{background:#ffffffb8}
#tags span{white-space:normal;line-height:1.25;overflow-wrap:anywhere}
#panels.pair{background:#f1f4f6;color:#25384a;font-weight:600}
.controls,.tools{flex-wrap:wrap}
#steps{display:flex;flex-wrap:wrap;gap:6px;padding:0 20px}
#steps:empty{display:none}#steps button{flex:auto;background:#f4f6f8;border:none;border-radius:3px}
#steps .active{color:#135972;background:#deeff5}
svg{display:block;width:100%;height:auto;max-height:74px}
#cue{display:block;line-height:1.5;font-weight:500;text-wrap:pretty}
.controls{padding:14px 20px 8px}
.tools{gap:6px;flex-shrink:0}
button,input{cursor:pointer;font:inherit;accent-color:var(--accent)}
button{padding:6px 12px;font-size:13px;background:#fff;color:#35353c;border:1px solid var(--line);border-radius:7px}
button:hover{background:#f4f4f7}
button:active{background:#e5e5eb}
button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
#compare{touch-action:none;user-select:none}
#play{min-width:64px;padding:8px 14px;background:#24252c;color:#fff;border:0}
#play:hover{background:#444650}
nav{padding:3px 20px 15px;gap:18px}
.scrub{flex:1;min-width:0;font-size:12px;color:var(--muted)}
.scrub span{max-width:28%;text-wrap:balance}
input{min-width:70px;flex:1;height:22px;margin:0}
footer{color:#73757e;padding:13px 2px;font-size:12px}
[hidden]{display:none!important}
@media(max-width:700px){
 main{width:94%}p{font-size:13px}header small{font-size:9px}h1{font-size:21px}
 canvas{height:clamp(235px,75vw,365px)}#panels:not(:empty)+#viewport canvas{height:clamp(155px,44vw,235px)}
 .controls{align-items:flex-start;flex-direction:column;padding:11px 12px 8px;gap:10px}
 nav{padding:2px 12px 12px;gap:9px}
 .scrub{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px}.scrub input{grid-row:1;grid-column:1/3;width:100%}.scrub span{max-width:none;font-size:11px}#b{text-align:right}
 footer{flex-wrap:wrap;font-size:11px;gap:4px}#cue{font-size:13px}
 button,#panels span{font-size:12px}button{padding:6px 9px}#tags span{font-size:11px}
}
`;
export function scenePage(data,bundle){
 return Buffer.from(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DR.WU · 科学可视化</title><style>`+styles+`</style>
<main><header><b>DR.WU</b><small>SCIENCE LAB　 /　 3D</small></header><h1></h1><p></p>
<section><div id="panels"></div><div id="viewport"><canvas aria-label="三维观察区"></canvas><div id="tags"></div></div>
<div id="profile" hidden>剖面 · 相对高度<svg viewBox="0 0 600 54" preserveAspectRatio="none"><path d="M0 27H600" stroke="#606371" stroke-dasharray="3 5"/><polyline id="initial" stroke="#c6c7ce" stroke-dasharray="4 4" fill="none"/><polyline id="current" fill="none" stroke="#ffcf98" stroke-width="2"/></svg></div>
<div class="controls"><output id="cue"></output><div class="tools"><button id="signal" hidden>隐藏信号</button><button id="compare">按住看起点</button><button id="macro" hidden>微距</button><button id="labels" hidden>隐藏标注</button><button id="reset">复位</button></div></div>
<div id="steps"></div><nav><button id="play">暂停</button><div class="scrub"><span id="a"></span><input aria-label="过程" type="range" min="0" max="1000" value="0"><span id="b"></span></div></nav>
</section><footer><span>拖动旋转　·　滚轮缩放</span><span>机制与观察示意　/　无产品测量数据</span></footer></main>
<script type="application/json" id="data">`+JSON.stringify(data).replaceAll('<','\\u003c')+`</script><script>`+bundle.replace(/<\/script/gi,'<\\/script')+`</script></html>`);
}
