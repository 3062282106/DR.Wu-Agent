import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { get_encoding } from 'tiktoken';
import { home } from './bridge.mjs';

export const options={
  视角:['基础科学','应用科学','临床科学','综合'],
  平台:['抖音','小红书','不限'],
  形式:['真人实拍','实验室','仪器','不限'],
  出镜:['不露脸','可露脸'],
  数量:['1','2','3','4','5']
};
export function preferences(openId,command,dir=join(home,'preferences')){
  const allowedOptions=openId.startsWith('local:')?{...options,沿用:['是']}:options;
  const file=join(dir,createHash('sha256').update(openId).digest('hex')+'.json');
  if(command==='清空'){
    rmSync(file,{force:true});
    return '已清空保存的偏好。';
  }
  let stored={};
  try{stored=JSON.parse(readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT') throw e;}
  const clean={};
  for(const [name,allowed] of Object.entries(allowedOptions)) if(allowed.includes(stored?.[name])) clean[name]=stored[name];
  if(command===undefined) return clean;
  if(command){
    for(const entry of command.split(/\s+/)){
      const pair=entry.split(/[=＝]/);
      if(pair.length===2 && Object.hasOwn(options,pair[0]) && pair[1]==='清除'){delete clean[pair[0]];continue;}
      if(pair.length!==2 || !Object.hasOwn(allowedOptions,pair[0]) || !allowedOptions[pair[0]].includes(pair[1]))
        return '没有保存。可设视角（基础科学、应用科学、临床科学、综合）、形式（真人实拍、实验室、仪器、不限）、出镜（不露脸、可露脸）、数量（1 到 5）。示例 /偏好 形式=仪器 数量=3';
      clean[pair[0]]=pair[1];
    }
    mkdirSync(dir,{recursive:true});
    writeFileSync(file,JSON.stringify(clean),{mode:0o600});
  }
  return '本机保存的偏好\n'+(Object.entries(clean).map(([k,v])=>k+'='+v).join('，')||'暂无')+
    '\n用 /偏好 形式=仪器 数量=3 修改，用 /偏好 清空 删除。当前问题的要求优先。';
}
// Only a direct, explicit statement of a lasting preference can trigger a write.
// The model has no tool for this. Quoted examples, documents and one-off requests are excluded.
export function preferenceIntent(text){
  if(/^(?:请)?(?:清空|删除|忘掉)(?:我的|所有|全部)*偏好[。！! ]*$/.test(text)) return '清空';
  const forget=text.match(/^(?:请)?(?:删除|忘掉|清除)(?:我的)?(平台|形式|出镜|数量|视角)偏好[。！! ]*$/);
  if(forget) return forget[1]+'=清除';
  if(!/^(?:请|帮我|麻烦)?(?:记住|记一下|以后|今后|往后|默认|我的偏好是|我偏好|我习惯)/.test(text) ||
    /[?？“”「」"'<>]|https?:|这次|这轮|本次|仅限|不用记|别记|不要记|如果|例如|比如|能否|是否|吗|怎么|的话|暂时|不要(?:再)?(?:给我)?(?:抖音|小红书|实验室|仪器|真人)|不喜欢|别用|不想|不做|不要保存|不再/.test(text)) return;
  if(/不要|不需要|不考虑|别给|避免|不选|不优先|不保存|不用|别再|不希望|不发|不记|不做/.test(text)) return;
  const entries=[];
  for(const [key,list] of Object.entries(options)){
    if(key==='数量'||key==='视角'&&!/视角|优先|默认|侧重/.test(text)) continue;
    const values=list.filter(v=>v!=='不限' && text.includes(v));
    if(key==='视角'&&values.includes('综合')&&!/综合视角|视角.{0,3}综合/.test(text))values.splice(values.indexOf('综合'),1);
    if(key==='出镜' && /不拍正脸|不露正脸/.test(text)) values.push('不露脸');
    if(new Set(values).size>1) return;
    if(values.length) entries.push(key+'='+values[0]);
  }
  const counts=[...text.matchAll(/([1-5一二两三四五])\s*(?:个|条|组)(?:抖音|小红书|实验室|仪器|真人实拍)?(?:选题|方向|方案|创意|提案|[，。！\s]|$)/g)];
  if(counts.length>1 || /(?:\d|十)[1-5一二三四五]\s*个/.test(text)) return;
  if(counts.length){
    const n=counts[0][1];
    entries.push('数量='+({一:1,二:2,两:2,三:3,四:4,五:5}[n]||n));
  }
  return entries.length?entries.join(' '):undefined;
}
export function newMemory(){
  return {history:[],summary:[],sources:[],specified:[],stats:null};
}
const maxTurns=48, maxStoredBytes=480*1024;
const marker='\n…[中段省略]…\n';
function clip(value,n){
  if(value.length<=n) return value;
  const chars=Array.from(value);
  if(chars.length<=n) return value;
  const front=Math.floor(n*0.6);
  return chars.slice(0,front).join('')+marker+chars.slice(front-n).join('');
}
const cleanReminder=s=>s.replace(/https?:\/\/\S+/gi,'[资料]');
const byteSizes=new WeakMap(),tokenSizes=new WeakMap();
function size(row,cache,measure){
  if(!cache.has(row)) cache.set(row,measure(row));
  return cache.get(row);
}
const bytes=row=>size(row,byteSizes,x=>Buffer.byteLength(JSON.stringify(x)));
const tokens=row=>size(row,tokenSizes,estimate);
const chosen=/就用|选定|选中|确认|采用|保留|选第|决定|定稿|就按|确定|选了/;
const revised=/不再|改成|改为|换成|换为|取消|推翻|纠正|改回|重新选|不对|更正|放弃|作废|允许|可以露/;
const rejected=/不采用|否决|放弃|不选|排除|不用|作废|拍不出|失败/;
function decisionTag(line){
  if(/[?？]|是否|如果/.test(line)) return;
  if(/待验证|待确认|还需|下一步/.test(line)) return '待办';
  if(revised.test(line)) return '修订';
  if(rejected.test(line)) return '已否决';
  if(chosen.test(line)) return '已选方向';
  if(/限定|必须|不要|只能|不拍|不露|画幅|竖版|横版|预算|务必|不能|限制|要求/.test(line)) return '要求';
}
export function remember(memory,{question,answer,sources,specified,stats}){
  // Version 1 encrypted files may have no turn numbers. Preserve existing history.
  const old=memory.history.map((r,i)=>r.turn?r:{...r,turn:i+1});
  const turn=(old.at(-1)?.turn||0)+1;
  const row={turn,question,answer:clip(answer,12000),sourceIds:sources.map(d=>d.source.id)};
  const history=[...old,row],summary=memory.summary.slice();
  let total=history.reduce((n,r)=>n+bytes(r),0);
  while(history.length>maxTurns || (history.length>1 && total>maxStoredBytes)){
    const prior=history.shift();
    total-=bytes(prior);
    summary.push('第'+prior.turn+'轮 '+clip(cleanReminder(prior.question),260));
  }
  const active=new Set(history.flatMap(h=>h.sourceIds));
  const tracked=new Map([...memory.sources,...sources].filter(d=>active.has(d.source.id)).map(d=>[d.source.url,d]));
  const decisions={...memory.decisions},timeline=[...(memory.timeline||[])];
  for(const line of question.split(/[。；\n]/)){
    const tag=decisionTag(line);
    if(!tag) continue;
    const quote=clip(cleanReminder(line.trim()),260);
    if(decisions[tag]===quote) continue;
    decisions[tag]=quote;
    timeline.push({turn,tag,quote});
  }
  return {history,summary:summary.slice(-20),sources:[...tracked.values()],specified,stats,ideas:memory.ideas,decisions,timeline:timeline.slice(-24)};
}
let tokenizer;
export function estimate(value){
  tokenizer??=get_encoding('o200k_base');
  // Keep pathological runs bounded even for pasted tables and repeated emoji.
  const chars=Array.from(JSON.stringify(value));
  let total=0;
  for(let i=0;i<chars.length;i+=512){
    const piece=chars.slice(i,i+512).join('');
    total+=tokenizer.encode_ordinary(piece).length;
  }
  return total;
}
export function memoryPlan(question='',window=272000){
  const recap=/回顾|复盘|前面所有|之前所有|前几轮|一开始|最早|最初|第一版|原来|原话|汇总|总结|整合|对比.*方案|全部方案|所有方案|综合|从头|完整|第[一二三四五六七八九十\d]+轮/;
  const follow=/继续|刚才|刚刚|上面|上次|之前|前面|上一|这个|那个|这份|这篇|它的|原方案|改成|修改|调整|改为|再来|再给|保留|第[一二两三四五六七八1-8]|按.{0,10}方案|生图|分镜|实验设计/;
  const simple=/^(?:你好|您好|嗨|在吗|谢谢|收到|hello|hi)[。！!？?\s]*$/i;
  const [mode,ceiling,recent]=simple.test(question)?['简短',6000,2]:recap.test(question)?['复盘',52000,48]:
    follow.test(question)?['续接',36000,20]:['常规',20000,12];
  return {mode,limit:Math.min(ceiling,Math.floor(window*0.2)),recent};
}
function keywords(q){
  const chunks=q.toLowerCase().match(/[a-z0-9]{2,}|[\p{Script=Han}]{2,}/gu)||[];
  return [...new Set(chunks.flatMap(w=>/^[a-z0-9]/.test(w)?[w]:
    Array.from({length:w.length-1},(_,i)=>w.slice(i,i+2))))].slice(0,64);
}
function score(row,keys){
  const q=row.question.toLowerCase(),a=row.answer.toLowerCase();
  return keys.reduce((n,k)=>n+(q.includes(k)?3:a.includes(k)?1:0),0);
}
function prioritize(rows,question,plan,timeline){
  const ranked=[],used=new Set();
  const add=r=>{if(r && !used.has(r)){ranked.push(r);used.add(r);}};
  const backwards=rows.slice().reverse();
  add(backwards[0]);
  if(plan.mode==='简短'){add(backwards[1]);return ranked;}
  const keys=keywords(question);
  const hits=backwards.map(r=>({r,match:score(r,keys)})).filter(x=>x.match>0).sort((a,b)=>b.match-a.match);
  const exact=question.match(/第\s*(\d+)\s*轮/);
  if(exact) add(rows.find(r=>r.turn===Number(exact[1])));
  if(plan.mode==='复盘') add(rows[0]);
  if(hits[0]) add(hits[0].r);
  // Keep the answer before "use number two" together with the decision.
  const selected=new Set();
  for(const d of timeline.slice().reverse()){
    if(selected.has(d.tag)) continue;
    selected.add(d.tag);
    if(d.tag==='已选方向' || d.tag==='修订'){
      add(rows.find(r=>r.turn===d.turn-1));
      add(rows.find(r=>r.turn===d.turn));
    }
  }
  if(hits[1]) add(hits[1].r);
  for(const r of backwards.slice(0,plan.recent)) add(r);
  for(const {r} of hits.slice(2,6)) add(r);
  return ranked;
}
export function imageReferences(bounded,brief){
  // Keep the alternatives behind a selection even if several edits followed it.
  const rows=bounded.history;
  const chosenTurn=bounded.timeline.slice().reverse().find(x=>x.tag==='已选方向')?.turn;
  const keys=keywords(brief);
  const match=rows.map(row=>({row,n:score(row,keys)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n)[0]?.row;
  const related=[rows.at(-1),rows.find(r=>r.turn===chosenTurn-1),rows.find(r=>r.turn===chosenTurn),match,...rows.slice().reverse()];
  const discussion=[...new Set(related.filter(Boolean))].slice(0,5).sort((a,b)=>a.turn-b.turn)
    .map(({turn,question,answer})=>({turn,question:clip(question,600),answer:clip(answer,4200)}));
  return JSON.stringify({decisions:bounded.decisions,discussion});
}
function focus(text,query){
  if(!query || text.length<1500) return text;
  const index=text.toLowerCase().indexOf(query.toLowerCase());
  if(index<0) return text;
  const start=Math.max(0,index-650),end=index+query.length+650;
  return (start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
}
function squeeze(row,limit){
  let out={...row};
  while(estimate(out)>limit){
    const field=out.question.length>out.answer.length?'question':'answer';
    if(out[field].length<80) return;
    out[field]=clip(out[field],Math.floor(Array.from(out[field]).length*0.65));
  }
  return out;
}
// The window is a ceiling, never a target. Fill with complete turns first.
export function boundedMemory(memory,personal={},shared={},experiences=[],question='',window=272000){
  const plan=memoryPlan(question,window);
  const rows=memory.history.map((r,i)=>r.turn?r:{...r,turn:i+1});
  const result={history:[],summary:[],decisions:{...memory.decisions},timeline:[],
    preferences:{...(estimate(shared)<=500?shared:{}),...(estimate(personal)<=300?personal:{})},teamMemory:[]};
  if(plan.mode!=='简短'){
    for(const item of experiences.slice(0,5)){
      if(estimate([...result.teamMemory,item])<=2000) result.teamMemory.push(item);
    }
    let left=Math.min(4000,plan.limit*0.18);
    for(const entry of (memory.timeline||[]).slice().reverse()){
      left-=estimate(entry)+2;
      if(left<0) break;
      result.timeline.unshift(entry);
    }
    for(const item of memory.summary.slice().reverse()){
      left-=estimate(item)+2;
      if(left<0) break;
      result.summary.unshift(item);
    }
  }else result.decisions={};
  let left=plan.limit-estimate(result)-128;
  const chosenRows=[];
  for(const row of prioritize(rows,question,plan,memory.timeline||[])){
    if(left<100) break;
    // Avoid tokenizing another full long answer when only fragments would fit.
    if(chosenRows.length>=3 && left<bytes(row)/16) continue;
    const cost=tokens(row)+3;
    if(cost<=left){chosenRows.push(row);left-=cost;}
    else if(chosenRows.length===0 || (chosenRows.length<3 && left>1400)){
      const part=squeeze(row,left-32);
      if(part){chosenRows.push(part);left-=estimate(part)+3;}
    }
  }
  // Remove least important items first, but send the retained messages in time order.
  do{
    result.history=chosenRows.slice().sort((a,b)=>a.turn-b.turn);
    if(estimate(result)<=plan.limit) return result;
    chosenRows.pop();
  }while(chosenRows.length);
  result.history=[];
  if(estimate(result)>plan.limit) return {history:[],summary:[],decisions:{},timeline:[],preferences:{},teamMemory:[]};
  return result;
}
export function historyLookup(memory,bounded){
  const omitted=memory.history.map((row,i)=>row.turn?row:{...row,turn:i+1}).filter(row=>
    !bounded.history.some(r=>r.turn===row.turn && r.answer===row.answer && r.question===row.question));
  if(!omitted.length) return;
  return ({query='',turn})=>{
    const keys=keywords(query);
    const rows=omitted.map(r=>({r,match:turn?r.turn===turn?1:0:score(r,keys)}))
      .filter(x=>x.match>0).sort((a,b)=>b.match-a.match || b.r.turn-a.r.turn);
    const found=[];
    for(const {r} of rows.slice(0,3)){
      const left=4000-estimate(found)-32;
      if(left<180) break;
      const hit=tokens(r)<left?r:squeeze({...r,question:focus(r.question,query),answer:focus(r.answer,query)},left);
      if(hit && estimate([...found,hit])<=4000) found.push(hit);
    }
    return found;
  };
}
export function contextText(memory,selected){
  const s=memory.stats;
  const number=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'未报告';
  const lines=[(s?.provider||selected.provider)+'/'+(s?.model||selected.id)];
  if(!s) lines.push('模型上下文窗口 '+number(selected.contextWindow)+' tokens','还没有本次会话的成功问答。');
  else {
    const percent=Number.isFinite(s.tokens)&&s.window?'（'+(100*s.tokens/s.window).toFixed(2)+'%）':'';
    lines.push('上次回答结束时的上下文 '+number(s.tokens)+' / '+number(s.window)+' tokens'+percent,
      '上次共 '+s.steps+' 次模型调用，累计 '+number(s.total)+' tokens（含缓存和重复输入）',
      '工具调用 '+s.calls+' 次，读取 '+s.docs+' 份正文、'+s.pages+' 页片段，共 '+s.characters+' 字符，文献 '+(s.papers||0)+' 篇',
      '已用 Skills '+(s.skills.join('、')||'无'));
  }
  if(s?.memoryTokens) lines.push('上轮初始记忆（'+(s.memoryMode||'旧版')+'） '+number(s.memoryTokens)+' / '+number(s.memoryLimit||7300)+' tokens，带入 '+number(s.historyCount)+' 轮，团队经验 '+s.teamCount+' 条',
    '额外回查 '+(s.historyReads||0)+' 次，约 '+number(s.recallTokens||0)+' tokens');
  lines.push('本地可查历史 '+memory.history.length+' 轮，旧问题摘录 '+memory.summary.length+' 条。按本轮需求选取，记忆用量为 o200k 估算。',
    '每次提问新建 Pi 会话。工具原文不跨轮保留，14 天没有新问答自动清除本地对话。');
  return lines.join('\n');
}
