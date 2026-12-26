import {home} from '../src/bridge.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const file=join(home,'requests.jsonl');
const list=existsSync(file)?readFileSync(file,'utf8').split('\n').flatMap(l=>{try{return [JSON.parse(l)]}catch{return []}}).slice(-100):[];
const rows=list.map(({group,at,ms,counts})=>({
 time:at,channel:group?'group':'private',total:ms.end,first:ms.first_text_sent,
 init:counts.pi_init_ms,loop:counts.pi_loop_ms,tools:counts.tool_calls,cache:counts.cache_read,
 status:Object.keys(ms).filter(k=>/failed$|^pi_network$|^pi_auth$|^pi_timeout$|^retrieval_stopped$/.test(k)).join(',')||
 (ms.answer_replied!=null?'delivered':'other')
}));
console.table(rows.slice(-12));
function summary(key){
 const a=rows.filter(r=>r.status==='delivered').map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
 if(a.length)console.log(key,'ms',a.length,'samples, p50',a[Math.ceil(a.length*.5)-1],'p95',a[Math.ceil(a.length*.95)-1]);
}
summary('first');summary('total');
import {followupCache} from '../src/performance.mjs';
const f=followupCache(list);
console.log('仅同话题第 2 轮起，排除旧版无轮次记录，共',f.turns,'轮');
console.table({'每轮首调':f.initial,'轮内续调':f.continuation,'续聊合计':f.all});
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
