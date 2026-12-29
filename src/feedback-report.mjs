import {createHash} from 'node:crypto';
import {callScience} from './workbench.mjs';
import {feedbackReasonLabel} from './feedback-card.mjs';

const kinds={research:'科研回答',answer:'问答',topic:'选题',image:'静态图',html:'二维动效',three:'三维交互',video:'视频',shoot_plan:'试拍方案'};
const plain={too_basic:'太基础',style:'AI 味重',incorrect:'事实有误',latency:'等得太久',fake:'不真实',evidence:'依据不足',misaligned:'偏离需求',unclear:'不够清楚',unspecified:'未选原因'};
const n=x=>Number.isSafeInteger(x)&&x>=0?x:0;
const rate=(a,b)=>b?(100*a/b).toFixed(1)+'%':'暂无';
export function reportingData(s){
 const {counts,edits,groups,byDay}=s.overview;
 // A strict allowlist, including labels. No actor or answer keys and no text.
 return {windowHours:336,timezone:'Asia/Shanghai',sent:n(s.total),up:n(s.up),down:n(s.down),
  inferred:{up:n(counts.up),down:n(counts.down)},
  revisions:{up:n(edits.up),down:n(edits.down),pending:n(edits.pending)},
  days:byDay.filter(x=>/^\d{4}-\d\d-\d\d$/.test(x.date)).map(x=>({date:x.date,sent:n(x.sent),up:n(x.up),down:n(x.down)})),
  reasons:groups.filter(x=>Object.hasOwn(kinds,x.kind)).map(x=>({kind:x.kind,label:feedbackReasonLabel(x.kind,x.code)||(Object.hasOwn(plain,x.code)?plain[x.code]:'其他'),count:n(x.n)}))};
}
export function reportMarkdown(s,date=new Date()){
 const r=reportingData(s),edits=r.revisions;
 return ['# DR.WU 科传机器人 · 反馈看板','',
 '更新于 '+date.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）。统计最近 14 天内送达且保留的可评价回答。','',
 '|送达|按钮评价|评价覆盖率|有帮助|需改进|已评价中有帮助占比|','|---:|---:|---:|---:|---:|---:|',
 '|'+[r.sent,r.up+r.down,rate(r.up+r.down,r.sent),r.up,r.down,rate(r.up,r.up+r.down)].join('|')+'|','',
 '对话识别另计，认可 '+r.inferred.up+' 条，需改进 '+r.inferred.down+' 条。已有按钮评价时以按钮为准。','',
 '关联改稿中，后续认可 '+edits.up+' 次，仍需改进 '+edits.down+' 次，暂无反馈 '+edits.pending+' 次。','',
 '## 每日按钮评价','', '|送达日期|送达|有帮助|需改进|覆盖率|','|---|---:|---:|---:|---:|',
 ...r.days.map(x=>'|'+[x.date,x.sent,x.up,x.down,rate(x.up+x.down,x.sent)].join('|')+'|'),'',
 '## 需改进的原因','', '合并按钮和对话识别，每条回答只统计一次。','',
 ...(r.reasons.length?['|回答类型|原因|条数|','|---|---|---:|',...r.reasons.map(x=>'|'+[kinds[x.kind],x.label,x.count].join('|')+'|')]:['暂无需改进记录。']),'',
 '负责人私聊机器人发送「/反馈 案例」「/反馈 好评」「/反馈 改稿」查看详情，发送「/团队记忆 待审」查看团队提交。',''].join('\n');
}
export async function syncReport(s,config,call=callScience){
 const caps=await call(config,'capabilities');
 if(caps.feedbackSummary!==true||caps.feedbackAccess!=='owner')throw Error('feedback_api_unavailable');
 const data=reportingData(s);
 const revision=createHash('sha256').update(JSON.stringify(data)).digest('hex');
 const ack=await call(config,'feedback-summary',{revision,data});
 if(ack?.ok!==true||ack.version!==1||ack.revision!==revision||ack.feedbackAccess!=='owner')throw Error('feedback_ack_missing');
 return revision;
}
