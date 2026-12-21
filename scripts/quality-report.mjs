import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
const latest=new Map(),since=Number(process.argv[2]||0);
for(const file of readdirSync('output').sort()){
 const match=/^quality-(\d+)-(\d+)\.json$/.exec(file);
 if(!match||Number(match[2])<since)continue;
 const data=JSON.parse(readFileSync('output/'+file));
 latest.set(data.id,{...data,file});
}
const rows=[];
for(const {id,records,file,check} of [...latest.values()].sort((a,b)=>a.id-b.id)){
 for(const [i,r] of records.entries()){
  const {ms,counts}=r.trace,answer=r.answer||'';
  const flags=[];
  const [main,...notes]=answer.split(/\n\n(?:本轮读取的飞书资料|公开网页线索|本轮检索的文献)\n/);
  const sources=notes.join('\n');
  if(!r.completed)flags.push('执行未完成');
  if(answer.includes('回复较长，可继续追问'))flags.push('正文截断');
  if(id===11 && (!counts.pubmed_search_ms||!sources.includes('[P')))flags.push('文献来源待核');
  if(id===16 && (!counts.web_search_ms||!sources.includes('[W')))flags.push('网页来源待核');
  if(id===22 && (counts.web_search_ms||counts.pubmed_search_ms))flags.push('超出内部范围');
  if([1,22].includes(id)&&!main.includes('[1]'))flags.push('正文缺内部引用');
  for(const m of main.matchAll(/\[([PW]?\d+)\]/g))if(!sources.includes(m[0]))flags.push('无对应来源 '+m[0]);
  if(i&&id===20&&/水滴|滴水/.test(main))flags.push('核对是否沿用了被否决元素');
  if(i&&id===19&&/露脸|全脸|脸部/.test(main))flags.push('复核构图限制');
  rows.push({id,turn:i+1,check,file,completed:r.completed,first:ms.first_text,total:ms.end,tools:counts.tool_calls||0,flags:[...new Set(flags)]});
 }
}
const median=key=>{
 const s=rows.filter(r=>r.completed).map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
 return s.length?(s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2:null;
};
const summary={cases:latest.size,turns:rows.length,completed:rows.filter(r=>r.completed).length,medianFirstMs:median('first'),medianTotalMs:median('total')};
console.log(summary,rows.filter(r=>r.flags.length).map(r=>[r.id,r.turn,r.flags]));
writeFileSync('output/quality-report.json',JSON.stringify({summary,rows},null,2));
const lines=['# 业务问答抽测','','每个用例只保留最近一次运行。耗时为本机毫秒数，包含模型和工具调用，不含飞书消息回传。标记仅供人工复核，不表示业务质量合格。','',
 '| 用例 | 轮次 | 复核要点 | 首字 | 总耗时 | 工具次数 | 执行 | 核查提示 |',
 '|---|---|---|---:|---:|---:|---|---|',
 ...rows.map(r=>'| ['+r.id+'](./'+r.file+') | '+r.turn+' | '+r.check+' | '+(r.first??'—')+' | '+r.total+' | '+r.tools+' | '+(r.completed?'完成':'失败')+' | '+(r.flags.join('、')||'—')+' |')];
writeFileSync('output/quality-report.md',lines.join('\n'));
