import {home} from '../src/bridge.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const file=join(home,'requests.jsonl');
const list=existsSync(file)?readFileSync(file,'utf8').split('\n').flatMap(l=>{try{return [JSON.parse(l)]}catch{return []}}).slice(-100):[];
const duration=(start,end)=>Number.isFinite(start)&&Number.isFinite(end)&&end>=start?end-start:undefined;
const rows=list.map(({group,at,ms,counts})=>({
 time:at,channel:group?'group':'private',total:ms.end,first:ms.first_text_sent,
 receipt:ms.progress_sent,prepare:ms.pi_prompt,firstEvent:duration(ms.pi_prompt,ms.pi_first_event),
 untilText:duration(ms.pi_prompt,ms.pi_first_text),sendText:duration(ms.pi_first_text,ms.first_text_sent),
 scene:duration(ms.scene_design,ms.scene_design_validate),playback:duration(ms.trial_start,ms.trial_finish),
 init:counts.pi_init_ms,loop:counts.pi_loop_ms,tools:counts.tool_calls,cache:counts.cache_read,
 status:Object.keys(ms).filter(k=>/failed$|^pi_(network|auth|busy|quota|timeout)$|^retrieval_stopped$/.test(k)).join(',')||
 (ms.answer_replied!=null?'delivered':'other')
}));
console.table(rows.slice(-12));
function summary(key){
 const a=rows.filter(r=>r.status==='delivered').map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
 if(a.length)console.log(key,'ms',a.length,'samples, p50',a[Math.ceil(a.length*.5)-1],'p95',a[Math.ceil(a.length*.95)-1]);
}
console.log('按已交付的请求统计，缺少时间戳的环节不计入。各项可能重叠。');
console.log('receipt 进度卡送达，prepare 模型请求前，firstEvent 模型首事件，untilText 请求到首段正文（含工具），sendText 正文到卡片，first 端到端首段正文。');
for(const key of ['receipt','prepare','firstEvent','untilText','sendText','first','scene','playback','total'])summary(key);
import {followupCache} from '../src/performance.mjs';
const f=followupCache(list);
console.log('hitPercent 为有缓存读取的调用比例，percent 为已复用的输入 token 比例，uncached 含写入。');
console.log('仅同话题第 2 轮起，排除旧版无轮次记录，共',f.turns,'轮');
console.table({'每轮首调':f.initial,'轮内续调':f.continuation,'续聊合计':f.all});
const samples=list.filter(x=>x.conversationTurn>=2&&x.ms?.pi_prompt!=null);
if(samples.length)console.table(samples.slice(-12).map(({conversationTurn,ms,counts})=>({
 turn:conversationTurn,pre:ms.pi_prompt,modelEvent:ms.pi_first_event==null?null:ms.pi_first_event-ms.pi_prompt,
 firstText:ms.pi_first_text,visible:ms.first_text_sent,tools:counts.tool_calls||0,excerpts:counts.topic_excerpts||0
})));
const recent=rows.slice(-5).filter(x=>x.status.includes('pi_network'));
if(recent.length>=2)console.warn('最近五次中出现多次模型网络故障，建议检查网络。');

const steps=list.flatMap(r=>r.steps||[]);
const measured=list.filter(r=>r.steps?.length);
if(measured.length)console.log('逐调用样本',measured.length,'次请求',measured[0].at,'至',measured.at(-1).at,'（按输入 token 加权，首次指每个 Pi 会话的首步）');
function cacheStats(label,items){
 const sum=k=>items.reduce((n,x)=>n+(x[k]||0),0);
 const read=sum('read'),input=sum('input'),write=sum('write'),total=read+input+write;
 return {label,calls:items.reduce((n,x)=>n+(x.calls??1),0),input,read,write,ratio:total?(100*read/total).toFixed(1)+'%':'暂无样本'};
}
console.table([cacheStats('旧日志（未记写入量）',list.filter(x=>!x.steps&&x.counts.model_calls).map(({counts:c})=>({calls:c.model_calls,input:c.input_tokens,read:c.cache_read}))),
 ...[true,false].map(first=>cacheStats(first?'Pi 首次调用':'Pi 后续调用',steps.filter(s=>s.first===first))),cacheStats('新版合计',steps)]);
