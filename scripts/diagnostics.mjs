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
const recent=rows.slice(-5).filter(x=>x.status.includes('pi_network'));
if(recent.length>=2)console.warn('最近五次中出现多次模型网络故障，建议检查网络。');
