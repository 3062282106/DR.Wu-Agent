// Feedback controls live on the delivered answer card. They never carry user
// identifiers or answer text in callback values.
const common=[
  ['off_topic','偏题/偏方向'],['too_basic','太基础/浅'],['evidence','依据可疑'],
  ['misaligned','没对齐需求'],['unclear','表达不清'],['other','其他']
];
const reasonsByKind={
  answer:common,
  research:common,
  topic:[
    ['too_basic','太基础/浅'],['repetitive','方向重复'],['evidence','依据不足'],
    ['off_topic','偏题/偏方向'],['hard_visual','不好呈现'],['other','其他']
  ],
  image:[
    ['misaligned','没对齐需求'],['science','科学性可疑'],['unclear','画面看不清'],
    ['fake','太AI/不真实'],['slow','生成太慢'],['other','其他']
  ],
  three:[
    ['misaligned','没对齐需求'],['science','科学性可疑'],['unclear','看不清变化'],
    ['fake','塑料感/不写实'],['slow','动效太慢'],['other','其他']
  ],
  video:[
    ['off_topic','偏题/偏方向'],['missed','漏了关键画面'],['fake','推断画面外'],
    ['misaligned','没对齐需求'],['unclear','表达不清'],['other','其他']
  ],
  shoot_plan:[
    ['too_basic','太基础/浅'],['not_reproducible','不好复现'],['risk','安全风险'],
    ['misaligned','没对齐需求'],['unclear','表述不清'],['other','其他']
  ]
};
const defaults={answer:'answer',research:'research',topic:'topic',image:'image',three:'three',video:'video',shoot_plan:'shoot_plan'};

export function feedbackReasons(kind){
  return reasonsByKind[defaults[kind]||'answer']||common;
}
export function feedbackReasonLabel(kind,code){
  return feedbackReasons(kind).find(([id])=>id===code)?.[1]||'';
}
export function validFeedbackReason(kind,code){
  return feedbackReasons(kind).some(([id])=>id===code);
}

function rows(items,id,offset=0){
  const out=[];
  for(let i=0;i<items.length;i+=3){
    out.push({
      tag:'column_set',element_id:'feedback_actions_'+(offset+i/3),
      columns:items.slice(i,i+3).map(([code,label],j)=>({
        tag:'column',width:'weighted',weight:1,
        elements:[{
          tag:'button',type:'default',width:'fill',
          text:{tag:'plain_text',content:label},
          behaviors:[{type:'callback',value:{action:'feedback',id,v:'reason',r:code}}]
        }]
      }))
    });
  }
  return out;
}

export function feedbackElements({id,kind='answer',state='initial'}){
  const k=defaults[kind]||'answer';
  if(state==='reasons'){
    return [
      {tag:'markdown',element_id:'feedback_prompt',content:'**已记录：需改进**\n下面只是可选标签，不选也可以。直接回复具体哪里有问题，或点“跳过”继续。'},
      ...rows(feedbackReasons(k),id),
      {
        tag:'button',type:'default',width:'fill',element_id:'feedback_skip',
        text:{tag:'plain_text',content:'跳过原因，直接继续'},
        behaviors:[{type:'callback',value:{action:'feedback',id,v:'skip'}}]
      }
    ];
  }
  if(state==='saved_up'){
    return [{tag:'markdown',element_id:'feedback_prompt',content:'已记录：**有帮助**。谢谢你的反馈。'}];
  }
  if(state==='saved_down'){
    return [{tag:'markdown',element_id:'feedback_prompt',content:'已记录：**需改进**。原因不是必填，你可以直接用自然语言继续说明问题。'}];
  }
  return [
    {tag:'markdown',element_id:'feedback_prompt',content:'这次回答或生成结果有帮助吗？'},
    {
      tag:'column_set',element_id:'feedback_actions_0',
      columns:[
        {
          tag:'column',width:'weighted',weight:1,
          elements:[{
            tag:'button',type:'default',width:'fill',
            text:{tag:'plain_text',content:'👍 有帮助'},
            behaviors:[{type:'callback',value:{action:'feedback',id,v:'up'}}]
          }]
        },
        {
          tag:'column',width:'weighted',weight:1,
          elements:[{
            tag:'button',type:'default',width:'fill',
            text:{tag:'plain_text',content:'👎 需改进'},
            behaviors:[{type:'callback',value:{action:'feedback',id,v:'down'}}]
          }]
        }
      ]
    }
  ];
}

export function withFeedbackState(card,{id,kind='answer',state='initial',reason=''}){
  const next=JSON.parse(JSON.stringify(card||{}));
  next.schema='2.0';
  next.config={...(next.config||{}),update_multi:true,streaming_mode:false};
  next.body=next.body||{};
  next.body.elements=(next.body.elements||[]).filter(element=>!String(element?.element_id||'').startsWith('feedback_'));
  const elements=feedbackElements({id,kind,state});
  if(state==='saved_down'&&reason){
    const label=feedbackReasonLabel(kind,reason);
    elements[0].content='已记录：**需改进**'+(label?' · '+label:'')+'。原因不是必填，你可以直接用自然语言继续说明问题。';
  }
  next.body.elements.push(...elements);
  return next;
}

export function standaloneFeedbackCard({id,kind='answer'}){
  return withFeedbackState({
    schema:'2.0',config:{update_multi:true},
    body:{elements:[{tag:'markdown',content:'达尔肤科传 · 结果反馈'}]}
  },{id,kind,state:'initial'});
}
