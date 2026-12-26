import { randomUUID } from 'node:crypto';
import {feedbackElements} from './feedback-card.mjs';

// Adapted from Finjix/lark-agent src/feishu/cards.ts and delivery.ts.
// Keep the clock outside the answer. Preserve completed public steps, never tool arguments.
const markdown=content=>({tag:'markdown',content});
const oneLine=(text,max)=>[...text.replace(/\s+/g,' ').trim()].slice(0,max).join('');
function safe(text){
  return text.replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/!\[/g,'！[').replace(/\]\(/g,']（');
}
export function display(text){
  return safe(text).replace(/\n\n(本轮读取的飞书资料|本轮查阅的 PubMed 文献|品牌内部资料（飞书）|用户指定的飞书资料|引用文献|检索到的文献线索|公开网页线索)\n/g,'\n\n**$1**\n')
    .replace(/^\[(\d+)\] ([^\n]+)\n(https:\/\/[a-zA-Z0-9-]+\.feishu\.cn\/(?:docx|wiki)\/[A-Za-z0-9]+)$/gm,
      (_,n,title,url)=>'['+n+'. '+title.replace(/[[\]]/g,'')+']('+url+')')
    .replace(/^\[P(\d+)\] ([^\n]+)\n(https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/)$/gm,
      (_,n,title,url)=>'[P'+n+'. '+title.replace(/[[\]]/g,'')+']('+url+')');
}
export function cardJson({steps=[],text='',phase='',seconds=0,live=true,streaming=live,failed=false}){
  const title='达尔肤思考中 - '+seconds+'s';
  const elements=steps.map(step=>{
    const content=safe(step);
    if(content.length<=600) return markdown(content);
    return {tag:'collapsible_panel',expanded:false,header:{title:{tag:'plain_text',content:'💬 '+oneLine(step,40)}},
      elements:[markdown(content)]};
  });
  if(!text && live) elements.push(markdown(safe(phase||'已收到问题')));
  if(text) elements.push(markdown(live?safe(text):display(text)));
  const size=()=>Buffer.byteLength(JSON.stringify(elements));
  for(const el of elements){
    if(size()<=26000) break;
    if(el.tag==='collapsible_panel') el.elements=[markdown('（内容已省略）')];
  }
  let omitted=0;
  while(size()>26000 && elements.length>1){elements.shift();omitted++;}
  if(omitted) elements.unshift(markdown('（已省略前面 '+omitted+' 步）'));
  return {schema:'2.0',config:{update_multi:true,streaming_mode:streaming,
      summary:{content:live?title:failed?'本次回答未完成':oneLine(text,80)}},
    ...(live?{header:{title:{tag:'plain_text',content:title},template:'green'}}:{}),
    body:{elements}};
}

function checked(result){
  if(result?.code!==0) throw new Error('card_api');
  return result.data;
}

export function createProgress({api,send,patch,report,interval=1000}){
  let cardId,messageId,seq=0,opening,writing,timer,clock,startedAt;
  let phase='已收到问题',text='',last='',lastWrite=0,steps=[];
  let closed=false,failed=false,firstSent=false,firstText=false;
  const next=()=>({sequence:++seq,uuid:randomUUID()});
  const path=()=>({card_id:cardId});
  let buttons=[],phaseAt=0,detail='',activity=0,feedback=null,answerMeta={};
  function currentPhase(){
    if(!phaseAt)return phase;
    const elapsed=Math.floor((Date.now()-phaseAt)/1000);
    const quiet=Math.floor((Date.now()-activity)/1000);
    return [phase,detail,elapsed>=5?'本阶段 '+elapsed+' 秒':'',quiet>=25?'最近 '+quiet+' 秒没有新进度，仍在等待返回。':''].filter(Boolean).join('\n');
  }
  const spec=(live,streaming=live && !!cardId)=>{
   const card=cardJson({steps,text,phase:currentPhase(),live,streaming,failed,
    seconds:Math.max(0,Math.floor((Date.now()-startedAt)/1000))});
   if(!live&&!failed&&buttons.length)card.body.elements.push({tag:'column_set',columns:buttons.map(({label,token})=>({
    tag:'column',width:'weighted',weight:1,elements:[{tag:'button',text:{tag:'plain_text',content:label},behaviors:[{type:'callback',value:{action:'workflow',token}}]}]
   }))});
   if(!live&&!failed&&feedback?.id)card.body.elements.push(...feedbackElements(feedback));
   return card;
  };
  async function raw(card,hasAnswer=false){
    const data=JSON.stringify(card);
    if(!cardId) checked(await patch({path:{message_id:messageId},data:{content:data}}));
    else checked(await api.card.update({path:path(),data:{...next(),card:{type:'card_json',data}}}));
    last=data;
    if(hasAnswer&&firstText&&!failed&&!firstSent){
      firstSent=true;
      report('first_text_sent');
    }
  }
  async function open(){
    try{
      last=JSON.stringify(spec(true,true));
      const data=checked(await api.card.create({data:{type:'card_json',data:last}}));
      if(!data?.card_id) throw new Error('missing_card');
      cardId=data.card_id;
    }catch{report('card_create_failed');}
    try{
      const data=checked(await send(cardId?{type:'card',data:{card_id:cardId}}:spec(true,false)));
      messageId=data?.message_id;
      if(!messageId) throw new Error('missing_message');
      report('progress_sent');
      pump();
    }catch{report('progress_send_failed');}
  }
  function pump(){
    if(!messageId || closed || writing || timer) return;
    const snapshot=spec(true),data=JSON.stringify(snapshot);
    if(data===last) return;
    // Don't queue the first answer behind the next routine clock refresh.
    const gap=text&&!firstSent?Math.min(interval,250):interval;
    const delay=lastWrite+gap-Date.now();
    if(delay>0){
      timer=setTimeout(()=>{timer=undefined;pump();},delay);
      return;
    }
    const isText=!!text;
    lastWrite=Date.now();
    writing=raw(snapshot,isText).catch(()=>{
      report('progress_update_failed');
      last=data;
    }).finally(()=>{writing=undefined;pump();});
  }
  async function shut(){
    checked(await api.card.settings({path:path(),data:{...next(),settings:JSON.stringify({
      config:{streaming_mode:false,summary:spec(false).config.summary}})}}));
  }
  return {
    meta(value){
      if(value&&typeof value==='object')answerMeta={...answerMeta,...value};
    },
    get answerMeta(){return answerMeta;},
    receipt(){return {messageId:messageId||'',cardId:cardId||''};},
    snapshot(){try{return last?JSON.parse(last):null;}catch{return null;}},
    buttons(items){buttons=items;},
    begin(){
      if(opening) return;
      startedAt=Date.now();
      clock=setInterval(pump,1000);
      clock.unref();
      opening=open();
    },
    detail(value){
      if(closed||failed)return;
      detail=value;activity=Date.now();
    },
    stage(label){
      if(closed || failed) return;
      if(text){steps.push(text);text='';}
      phase=label;phaseAt=activity=Date.now();detail="";
      pump();
    },
    text(value){
      if(closed || failed || !value) return;
      if(!firstText){
        report('pi_first_text');firstText=true;
        clearTimeout(timer);timer=undefined;
      }
      text=value;
      pump();
    },
    fail(){failed=true;},
    async finish(answer,options={}){
      if(!opening) return false;
      closed=true;
      clearInterval(clock);
      clearTimeout(timer);
      await opening;
      await writing;
      if(!messageId) return false;
      if(!answer || failed) steps=[];
      text=answer||'本次回答已停止，请检查飞书授权后重试。';
      if(!answer) failed=true;
      if(!failed && options?.feedback?.id)feedback=options.feedback;
      try{
        if(cardId){await raw(spec(false,true),true);await shut();}
        await raw(spec(false,false),true);
        report('progress_finished');
        return true;
      }catch{
        report('progress_finish_failed');
        buttons=[];
        try{
          await raw(spec(false,false),true);
          report('progress_recovered');
          return true;
        }catch{
          try{if(cardId)await shut();}catch{}
          report('progress_fallback');
          return false;
        }
      }
    }
  };
}
