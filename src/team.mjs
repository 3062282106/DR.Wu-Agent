import {AsyncLocalStorage} from 'node:async_hooks';
import {stage} from './performance.mjs';
import { owner,teamAccount } from './bridge.mjs';
import { createScience } from './science.mjs';
import { imageIntent } from './imagegen.mjs';
import { groupRouter } from './groups.mjs';
import { groupKey } from './shared-memory.mjs';

// Adapted from Finjix/lark-agent's scheduler. Lock the sender through final
// delivery, and the image resource from idea validation through writeback.
export const concurrency=5;
export function teamQueue(report=()=>{}){
  const pending=[],active=new Set();
  let generating=false;
  function pump(){
    const blocked=new Set(active);
    for(let i=0;i<pending.length && active.size<concurrency;){
      const job=pending[i];
      if(blocked.has(job.id) || (job.image && generating)){
        blocked.add(job.id);
        i++;
        continue;
      }
      pending.splice(i,1);
      active.add(job.id);
      blocked.add(job.id);
      if(job.image) generating=true;
      if(job.waiting) job.progress?.stage('已轮到你的消息，正在处理');
      Promise.resolve().then(job.run).finally(()=>{
        active.delete(job.id);
        if(job.image) generating=false;
        pump();
      }).then(job.resolve,job.reject);
    }
  }
  return (id,text,progress,run,refuse)=>{
    if(pending.length>=20 || pending.filter(j=>j.id===id).length>=3){
      report('queue_full');
      return refuse('当前排队消息较多，这条未加入队列，请稍后再发。');
    }
    const image=Boolean(imageIntent(text))||/^\/交互(?:\s|$)/.test(text);
    return new Promise((resolve,reject)=>{
      const job={id,image,progress,run:AsyncLocalStorage.bind(()=>{stage('dequeued');return run()}),resolve,reject};
      pending.push(job);
      pump();
      if(!pending.includes(job)) return;
      job.waiting=true;
      report('task_queued');
      progress?.stage(active.has(id)?'已排队，等你的上一条消息处理完毕':
        image && generating?'已排队，等待上一张图片生成完成':'已排队，等待空闲位置');
      progress?.begin();
    });
  };
}

export function createTeam({appId,account=teamAccount,check=owner,report=()=>{},groups,...options}){
  const sessions=new Map();
  const running=new Map();
  const slot=(id,meta)=>JSON.stringify([meta.appId,meta.tenant,meta.senderTenant,meta.topic,id]);
  async function supplement(id,text,meta){
    const current=running.get(slot(id,meta));
    if(!current)return '当前没有可补充的问答。请在原讨论中直接发送新要求。';
    if(!text || text.length>800 || /https?:|^\//i.test(text) || current.extras.length>=4)
      return '每轮可补充四次，请用 800 字以内的纯文字描述。';
    try{
      if(await current.steer(text)){
        current.extras.push(text);
        return '已将补充提交给当前问答。';
      }
    }catch{report('steer_failed');}
    return '当前问答已结束或暂时无法接收补充，请作为新消息发送。';
  }
  // Pin the CLI principal for this process. A changed login must not silently
  // change whose documents are served. Failed discovery can be retried.
  let discovery;
  const identify=()=>discovery??=account(appId).catch(e=>{discovery=undefined;throw e;});
  async function respond(id,text,progress,deliverImage,meta={}){
    const tenant=meta.senderTenant || meta.tenant;
    if(!/^ou_[\w-]+$/.test(id) || !tenant || (meta.appId && meta.appId!==appId) ||
       (meta.tenant && meta.tenant!==tenant)){
      report('sender_rejected');
      return '无法确认发送身份，请使用公司飞书账号私聊机器人。';
    }
    const greeting=!meta.attachment&&/^(?:你好呀?|您好|嗨|哈喽|在吗|在不在|hi|hello)[\s!！?？。～~👋]*$/iu.test(text.trim());
    if(!greeting&&!/^\/(?:help|status|new|context|偏好|prefs)(?:\s|$)/u.test(text)){
      progress?.stage('已收到，正在核对飞书身份');
      progress?.begin();
    }
    let service;
    try{service=await identify();}catch{
      report('feishu_auth');
      return '机器人暂时无法验证飞书授权，请联系管理员检查登录状态。';
    }
    if(tenant!==service.tenant){
      report('tenant_rejected');
      return '本机器人仅供本企业内部使用。';
    }
    if(greeting){
      report('local_greeting');
      return '你好，我在。想查资料、讨论选题，还是做张效果图？';
    }
    const group=Boolean(meta.topic);
    const isOwner=!group && id===service.openId;
    const actor=id===service.openId?id:['team',appId,tenant,id].join(':');
    const key=meta.topic || actor;
    const who={actor,operator:id,admin:id===service.openId,prefsDir:options.prefsDir,
      room:group?groupKey(appId,tenant,meta.topic.split(':')[3]):undefined};
    if(!sessions.has(key)){
      sessions.set(key,createScience({...options,appId,report,
        member:isOwner?undefined:{key,serviceOwner:service.openId,group},
        check:async app=>{
          const current=await check(app);
          if(current!==service.openId) throw Error('feishu_auth');
          return current;
        },
        onIdle:()=>sessions.delete(key)
      }));
    }
    report(group?'group_topic':isOwner?'owner_request':'member_request');
    const handle=slot(id,meta);
    let candidate;
    who.observe=()=>{
      const observation=meta.observe?.();
      if(observation&&options.profiles&&!text.includes('偏好')){
        candidate=observation.then(r=>options.profiles.suggest(who,r)).catch(()=>report('preference_proposal_failed'));
      }
    };
    who.planTask=meta.planTask;
    who.video=meta.video;
    who.attachment=meta.attachment;
    who.gloss=meta.gloss;
    who.extras=[];
    who.register=steer=>steer?running.set(handle,{steer,extras:who.extras}):running.delete(handle);
    try{
      const answer=await sessions.get(key)(key,text,progress,deliverImage,who);
      if(!answer||!candidate)return answer;
      return answer+((await candidate)?.suffix||'');
    }
    finally{running.delete(handle);}
  }
  const routeGroup=groups && groupRouter({...groups,appId,identify,report,store:options.store});
  return {respond,schedule:teamQueue(report),routeGroup,supplement};
}
