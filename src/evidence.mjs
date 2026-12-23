// Screening hints, never an assessment of efficacy or certainty.
export function evidence(p){
 const meta=(p.types||[]).join(' '),title=p.title||'';
 const design=meta+' '+title;
 const body=title+' '+(p.abstract||'');
 if(/retract|expression of concern/i.test(design))return '排除或复核出版状态';
 if(p.preprint||/\bpreprint\b/i.test(design))return '预印本（未经同行评议），仅作前沿线索';
 if(/in vitro|ex vivo|murine|mouse model|\bmice\b|animal study|cell culture/i.test(design))return '模型研究·核对实验对象，对人体效果仅为间接线索';
 if(/meta.analysis|systematic review/i.test(design))return '综述线索·系统综述，检查纳入研究和异质性';
 if(/randomi[sz]ed controlled trial/i.test(meta)||/randomi[sz]ed/i.test(title)&&/controlled|placebo/i.test(title))
  return '随机对照线索，查人群、对照与终点';
 if(/clinical trial|observational study|cohort|cross.sectional|case.control/i.test(design))
  return '临床或观察研究，核对混杂因素';
 if(/review/i.test(design))return '背景线索·综述，追查原研究';
 if(/in vitro|ex vivo|animal model/i.test(body))return '间接线索·摘要涉及非人体研究';
 return '待核对研究设计与对象';
}
export function nextCheckpoint(previous,result,now){
 if(result.failed||!result.complete)return previous;
 return new Date(now-7*86400000).toISOString().slice(0,10);
}
