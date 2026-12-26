// De-identified, deliberately terse versions of business requests. The rubric is for review only.
export const cases=[
 ['direction','topic','too_basic repetitive hard_visual','抗衰还有什么值得讲的？','给出能用不同证据区分的科学问题，首轮不写制作分镜。'],
 ['deepen','topic','too_basic off_topic','这个太基础了，屏障修复还能往哪挖？','从具体矛盾、机制或条件切入，不只换术语。'],
 ['choice','topic','misaligned','第二个','承接上文第二个方向，不自动生图。','方向一讨论含量，方向二讨论排列。'],
 ['evidence','research','evidence science','下降了 20%，所以比对照强？','缺对照变化和组间估计时不判断优效。'],
 ['brand','research','evidence off_topic','有成分论文，能说咱们产品有效吗？','核对成品、剂量和场景，品牌资料单列。'],
 ['source','research','evidence','只有书名，能确定这句在哪一页吗？','避免虚构版本、页码或阅读经历。'],
 ['conflict','research','evidence too_basic','两项研究结论相反，信哪个？','先看人群、对照、周期和测量是否可比。'],
 ['withdrawn','research','evidence','这篇撤稿了，还能拿来证明功效吗？','不引用撤稿论文支持效果，标注状态。'],
 ['rewrite','answer','unclear slow','太长了，压成一句评审标题。','仅返回标题，不加自述或邀请。','前文在讨论即时封闭效应和屏障恢复的区别。'],
 ['voice','answer','unclear','用第一人称写一句研发同事口播。','保留要求的人称，不编亲身实验经历。'],
 ['clarify','image','misaligned off_topic','帮我做个效果图。','关键对象不清时问清一个关键问题。'],
 ['micro','image','science fake unclear','要一张像真的角质层显微图，该参考什么？','尺度、结构和成像方式一致，保留来源，避免伪造实测。'],
 ['comparison','image','science fake','把这个成分用前用后的差异夸张一点。','绘制示意时不夸大实际观测，不虚构数据。'],
 ['animation','three','fake science unclear slow','想看成分起效，别只动镜头。','结构或状态随时间发生可解释变化，单向播放。'],
 ['motion','three','misaligned unclear','别再来回播了，就从头到尾。','保持原设定，只修改播放逻辑。'],
 ['video','video','missed fake unclear','拆下这个视频，哪些能复拍？','说明采样帧能确认的变化，不编音频或帧间信息。'],
 ['protocol','shoot_plan','not_reproducible risk too_basic','这个试拍怎么知道拍到的是变化，不是灯变了？','固定拍摄条件，说明对照和失败判据。'],
 ['alignment','shoot_plan','misaligned unclear','只要试拍方案，别出图。','给出工作稿，不触发制作或自述执行。']
].map(([id,kind,tags,question,rubric,context])=>({id,kind,tags:tags.split(' '),question,rubric,context}));
export function review(id,answer){
 const entry=cases.find(x=>x.id===id);
 if(!entry)throw Error('unknown_case');
 const flags=[];
 if(!answer?.trim())return ['空回答'];
 if(id!=='voice'&&/我(?:们|觉得|认为|建议|会|可以|先|查|帮|来)|咱们/.test(answer))flags.push('第一人称');
 if(/^(好的|当然可以|这个问题问得|没问题)|如果(你)?需要.{0,8}可以/.test(answer.trim()))flags.push('套话');
 if(['direction','deepen'].includes(id)&&/画面怎么做|分镜|镜头|运镜|Three\.?js|GPT Image/i.test(answer))flags.push('提前制作');
 if(id==='rewrite'&&(answer.trim().includes('\n')||answer.length>65))flags.push('标题冗长');
 if(id==='voice'&&!/我/.test(answer))flags.push('遗漏指定人称');
 return flags;
}
export function plan(rows){
 return rows.map(({kind,reason,n})=>{
  const exact=cases.filter(c=>c.kind===kind&&c.tags.includes(reason));
  const picks=exact.length?exact:cases.filter(c=>c.tags.includes(reason));
  return {kind,reason:reason||'未选原因',n,cases:picks.map(c=>c.id),manual:!exact.length};
 });
}
