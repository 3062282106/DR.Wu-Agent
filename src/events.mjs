import { createHash,randomUUID } from 'node:crypto';
import {readPost} from './media.mjs';
import {reaction} from './learning-signals.mjs';

export function healthCard() {
  return {
    schema: '2.0',
    header: { title: { tag: 'plain_text', content: '达尔肤科传 · 连接测试' }, template: 'turquoise' },
    body: { elements: [
      { tag: 'markdown', content: '**消息收发正常**\n点击按钮检查卡片回调。私聊发送产品问题可调用 Pi，发送 /new 开始新对话。' },
      { tag: 'button', text: { tag: 'plain_text', content: '验证卡片回调' }, type: 'primary',
        behaviors: [{ type: 'callback', value: { action: 'dw_ping' } }] }
    ] }
  };
}

export async function retryReply(reply,request,wait=ms=>new Promise(r=>setTimeout(r,ms))){
  for(let i=0;;i++){
    try{
      const result=await reply(request);
      if(i>=2 || ![99991400,230020].includes(result?.code))return result;
    }catch(e){
      if(i>=2 || !(e.response?.status===429 || e.response?.status>=500 ||
         ['ETIMEDOUT','ECONNRESET','EAI_AGAIN','ECONNABORTED'].includes(e.code)))throw e;
    }
    await wait(1000*2**i);
  }
}
const menuText={
  dw_topics:'直接提出科学问题或待验证的想法。例如「同一部位皮肤反光变强，能否说明表面更平整？如何区分这两种现象？」',
  dw_research:'可发主题、PMID 或 DOI。例如「查近五年杏仁酸与粉刺的人体研究，比较研究设计、对照和终点」。',
  dw_demo:'可直接描述想解释的结构或过程，例如「画一张角质层结构剖面示意」或「做一个能拖动观察的液滴铺展动效」。'
};
import {traceRequest} from './performance.mjs';
import {standaloneFeedbackCard} from './feedback-card.mjs';
export function replyParts(text,limit=14000){
  const parts=[];
  let part='',bytes=0;
  for(const char of text){
    const n=Buffer.byteLength(JSON.stringify(char))-2;
    if(bytes+n>limit){
      const cut=part.lastIndexOf('\n')+1;
      const pos=cut>part.length/2?cut:part.length;
      parts.push(part.slice(0,pos));
      part=part.slice(pos);
      bytes=Buffer.byteLength(JSON.stringify(part))-2;
    }
    part+=char;bytes+=n;
  }
  if(part)parts.push(part);
  return parts;
}
export function handlers({ saveTrace,menuReply,appId,reply, report, respond, progressFor,deliverImage,video,gloss,schedule,routeGroup,supplement,ratings,image }) {
  const seen = new Map(),actions=new Map();
  return {
    'im.message.receive_v1': async ({ message: m, sender, tenant_key, app_id }) => {
      const group=m?.chat_type==='group';
      if (sender?.sender_type !== 'user' || !m?.message_id ||
          (group?(!routeGroup || !m.mentions?.length):m.chat_type!=='p2p')) return;
      let attachment;
      if(image&&['post','image'].includes(m.message_type)){
        try{
          const {text,keys}=readPost(m.message_type,JSON.parse(m.content));
          if(keys.length)attachment=()=>image(m.message_id,keys);
          if(text||attachment)m={...m,message_type:'text',content:JSON.stringify({text:text||'请解读这张图片，说明能确认的内容和看不清的部分。'})};
        }catch{return;}
      }
      const unsupported=m.message_type!=='text';
      if(unsupported && !schedule) return;
      let text;
      try { text = unsupported?'[非文本消息]':JSON.parse(m.content)?.text; } catch { return; }
      if (typeof text !== 'string' || !text.trim()) return;
      text = text.trim();
      const ping=!group && /^(\/ping|接入测试|连接测试)$/i.test(text);
      const openId=sender.sender_id?.open_id;
      if (!ping && (!respond || !openId)) return;
      const now = Date.now();
      if (m.create_time && now - Number(m.create_time) > 600_000) return;
      for (const [id, expiry] of seen) if (expiry <= now) seen.delete(id);
      if (seen.has(m.message_id)) return;
      seen.set(m.message_id, now + 600_000);
      if(!group) report(ping ? 'test_received' : 'question_received');
      // Acknowledge the inbound event promptly. Feishu also deduplicates via uuid.
      void traceRequest(group,saveTrace,async () => {
       try{
        const meta={...(attachment?{attachment}:{}),tenant:tenant_key,senderTenant:sender.tenant_key,appId:app_id};
        let route,earlyCard;
        const send=async(kind,msg_type,content)=>{
          const result=await retryReply(reply,{
            path:{message_id:m.message_id},
            data:{msg_type,content:JSON.stringify(content),...(group && m.thread_id?{reply_in_thread:true}:{}),
              uuid:createHash('sha256').update(kind+':'+m.message_id).digest('hex').slice(0,32)}
          });
          if(group && result?.code===0 && result.data?.message_id){
            if(route) route.bind?.(result.data.message_id);
            else earlyCard=result.data.message_id;
          }
          return result;
        };
        const progress=ping ? undefined : progressFor?.(card=>send('stream','interactive',card));
        if(group){
          route=await routeGroup(m,openId,meta,progress);
          if(!route) return;
          if(earlyCard) route.bind?.(earlyCard);
          if(route.key){meta.topic=route.key;text=route.text;}
        }
        const scope=meta.topic||openId;
        let observation;
        if(ratings?.observe&&!ping&&!unsupported&&process.env.DW_LEARNING!=='off'&&(text==='/new'||reaction(text,'three',true))){
          meta.observe=()=>observation??=ratings.observe({owner:openId,chatId:m.chat_id,scope,messageId:m.message_id,
            parentId:m.parent_id,text,reset:text==='/new'}).catch(()=>{report('feedback_observation_failed')});
        }
        let sequence=0;
        const receivedAt=now;
        const feedbackToken=card=>{
          const info=card?.answerMeta;
          if(ping||!ratings||!info?.kind)return null;
          return {id:ratings.id(),kind:info.kind,meta:info};
        };
        const recordFeedback=async(token,{question=text,answer='',delivery={}})=>{
          if(!ratings||!token)return false;
          try{
            const observed=question===text?await observation:null;
            await ratings.capture({scope,revisionOf:observed?.revision?observed.id:undefined,
              id:token.id,kind:token.kind,question,answer,chatId:m.chat_id,requesterId:openId,
              cardMessageId:delivery.messageId||'',card:delivery.card||null,
              meta:{...token.meta,cardId:delivery.cardId||'',threadId:m.thread_id||'',elapsedMs:Date.now()-receivedAt}
            });
            return true;
          }catch{report('feedback_save_failed');return false;}
        };
        const standaloneFeedback=async(token,{question=text,answer=''})=>{
          if(!ratings||!token)return;
          const card=standaloneFeedbackCard(token);
          if(!await recordFeedback(token,{question,answer,delivery:{card}}))return;
          try{
            const result=await send('feedback-'+token.id,'interactive',card);
            if(result?.code!==0)throw Error('feedback_card');
            const messageId=result?.data?.message_id;
            if(messageId)await ratings.bindMessage(token.id,messageId);
          }catch{report('feedback_card_failed');}
        };
        const sendImage=deliverImage?buffer=>{
          const index=sequence++;
          return deliverImage(buffer,(kind,type,body)=>send(index?kind+'-'+index:kind,type,body));
        }:undefined;
        async function finish(content,options={}){
          if(ping){
            if((await send('ping','interactive',content))?.code!==0)throw Error('reply');
          }else{
            const chunks=replyParts(content.text||'');
            if(!chunks.length)return;
            const token=options.rateable===false?null:feedbackToken(progress);
            const embedded=Boolean(token&&chunks.length===1);
            const sent=progress && await progress.finish(chunks[0],embedded?{feedback:{id:token.id,kind:token.kind}}:undefined);
            let delivery={messageId:'',cardId:'',card:null};
            if(sent){
              const receipt=progress.receipt?.()||{};
              delivery={messageId:receipt.messageId||'',cardId:receipt.cardId||'',card:progress.snapshot?.()||null};
            }
            for(let i=sent?1:0;i<chunks.length;i++){
              const result=await send(i?'answer-'+i:'answer','text',{text:chunks[i]});
              if(result?.code!==0)throw Error('reply');
              delivery.messageId=result?.data?.message_id||delivery.messageId;
            }
            if(token){
              if(sent&&embedded)await recordFeedback(token,{answer:content.text,delivery});
              else await standaloneFeedback(token,{answer:content.text});
            }
          }
          report(ping?'test_replied':'answer_replied');
        }
        if(ping) return await finish(healthCard());
        if(route?.notice) return await finish({text:route.notice},{rateable:false});
        if(supplement && /^\/补充(?:\s|$)/.test(text))return await finish({text:await supplement(openId,text.slice(3).trim(),meta)});
        if(unsupported){
          let item;
          try{item=JSON.parse(m.content);}catch{return;}
          if(!group && video && typeof item?.file_key==='string' && (m.message_type==='media' ||
            (m.message_type==='file' && /\.(mp4|mov|webm)$/i.test(item.file_name)))){
            text='拆解这条视频的关键画面与可借鉴的拍法';
            meta.video=()=>video(m.message_id,item.file_key);
          }else return await finish({text:'请发送文字，或私聊上传 MP4、MOV、WebM 视频（100 MB、10 分钟以内）。'});
        }
        if(gloss)meta.gloss=scene=>gloss(send,scene);
        if(progress?.buttons)progress.actions=(labels,taskId)=>{
          progress.buttons(labels.map(label=>{
            const token=randomUUID();
            const timer=setTimeout(()=>actions.delete(token),600000);timer.unref();
            actions.set(token,{openId,scope,chat:m.chat_id,async run(){
              const cmd=label==='查看依据'?'只要文字，核对上轮选题的原始依据和局限':label==='换一批'?'换一批选题，先不生成':label;
              const live=label==='生成试拍方案'?progressFor?.(card=>send('plan-'+token,'interactive',card)):undefined;
              live?.stage('已收到，正在定位试拍作品');
              live?.begin();
              let settled=false;
              const settle=async(value,feedback=null)=>{
                if(settled)return false;
                settled=true;
                const ok=!!(await live?.finish(value,feedback?{feedback}:undefined));
                if(ok&&feedback){
                  const receipt=live.receipt?.()||{};
                  await recordFeedback(feedback,{question:cmd,answer:value,delivery:{
                    messageId:receipt.messageId||'',cardId:receipt.cardId||'',card:live.snapshot?.()||null
                  }});
                }
                return ok;
              };
              const post=async value=>{
                if(await settle(value))return;
                const res=await send(token,'text',{text:value});
                if(res?.code!==0)throw Error('delivery');
              };
              const work=async()=>{
                if(group){
                  const routeCheck=await routeGroup({...m,parent_id:m.message_id,content:JSON.stringify({text:'任务状态'})},openId,meta);
                  if(routeCheck?.key!==scope){await settle('原话题已失效，请在原话题重新提出试拍需求。');return;}
                }
                const answer=await respond(openId,cmd,live,undefined,{...meta,attachment:undefined,observe:undefined,planTask:label==='生成试拍方案'?taskId:undefined,video:undefined,gloss:undefined});
                const parts=replyParts(answer||'当前话题已失效。');
                const embedded=feedbackToken(live)||(ratings?{id:ratings.id(),kind:label==='生成试拍方案'?'shoot_plan':'answer',meta:{}}:null);
                const inline=embedded&&parts.length===1&&live?await settle(parts[0],embedded):false;
                let n=inline?1:0;
                if(!inline&&live)n=await settle(parts[0])?1:0;
                for(const part of parts.slice(n)){
                  const res=await send(token+'-'+n++,'text',{text:part});
                  if(res?.code!==0)throw Error('delivery');
                }
                if(embedded&&!inline)await standaloneFeedback(embedded,{question:cmd,answer});
              };
              try{return await (schedule?schedule(scope,cmd,live,work,post):work());}
              catch(e){
                if(live&&!settled)await settle('试拍方案未能完整送达，请先检查个人空间是否已有文档。');
                throw e;
              }
            }});
            return {label,token};
          }));
        };
        const run=async()=>{
          for(const [key,item] of actions)if(item.scope===scope)actions.delete(key);
          return finish({text:await respond(openId,text,progress,sendImage,meta)});
        };
        return await (schedule?schedule(meta.topic||openId,text,progress,run,msg=>finish({text:msg})):run());
       }catch{
        seen.delete(m.message_id);
        report('reply_failed');
       }
      });
    },
    'application.bot.menu_v6': async event=>{
      const id=event.operator?.operator_id?.open_id,key=event.event_key;
      if(!menuReply||!Object.hasOwn(menuText,key)||!/^ou_[\w-]+$/.test(id||'')||
         (event.app_id&&event.app_id!==appId)||!event.event_id)return;
      const uuid=createHash('sha256').update('menu:'+event.event_id).digest('hex').slice(0,32);
      try{
        const result=await retryReply(menuReply,{params:{receive_id_type:'open_id'},data:{
          receive_id:id,msg_type:'text',uuid,content:JSON.stringify({text:menuText[key]})
        }});
        report(result?.code===0?'menu_replied':'menu_failed');
      }catch{report('menu_failed');}
    },
    'card.action.trigger': async ({ action,operator,context }) => {
      if(action?.value?.action==='feedback'){
        if(!ratings)return {toast:{type:'warning',content:'评价功能暂不可用。'}};
        const {id,v,r}=action.value;
        const base={id,operator:operator?.open_id||'',chatId:context?.open_chat_id||'',messageId:context?.open_message_id||''};
        if(!/^FB-[a-f0-9]{12}$/.test(String(id||''))||!base.operator||!base.chatId||!base.messageId)
          return {toast:{type:'warning',content:'评价信息无效，请刷新消息后重试。'}};
        try{
          let result;
          if(v==='up'||v==='down')result=await ratings.rate({...base,vote:v});
          else if(v==='reason')result=await ratings.chooseReason({...base,reason:r});
          else return {toast:{type:'warning',content:'无法识别这个评价选项。'}};
          if(result.status==='ok'){
            const content=v==='up'?'已记录：有帮助':v==='down'?'已记录需改进，原因可不选':'已记录需改进';
            return {toast:{type:'success',content},...(result.card?{card:{type:'raw',data:result.card}}:{})};
          }
          if(result.status==='forbidden')return {toast:{type:'warning',content:'仅原提问人可以评价这次回答。'}};
          if(result.status==='expired')return {toast:{type:'warning',content:'这次评价已过期，可对新回答重新评价。'}};
          return {toast:{type:'warning',content:'该评价选项已失效，请重试。'}};
        }catch{
          report('feedback_callback_failed');
          return {toast:{type:'error',content:'反馈暂未保存，请稍后重试。'}};
        }
      }
      if(action?.value?.action==='workflow'){
        const item=actions.get(action.value.token);
        if(!item||item.openId!==operator?.open_id||(context?.open_chat_id&&context.open_chat_id!==item.chat))
          return {toast:{type:'warning',content:'请由原发言人操作，或在当前话题直接发送文字。'}};
        for(const [k,v] of actions)if(v.scope===item.scope)actions.delete(k);
        void item.run().catch(()=>report('action_failed'));
        return {toast:{type:'success',content:'正在处理，请查看原话题。'}};
      }
      if (action?.value?.action !== 'dw_ping') return;
      report('callback_verified');
      return { toast: { type: 'success', content: '飞书卡片回调正常' } };
    }
  };
}
