import {createHash} from 'node:crypto';
import {botOpenId} from './bridge.mjs';
import {classifyTopic} from './agent.mjs';
import {imageIntent} from './imagegen.mjs';
import {retention} from './sessions.mjs';
import {memoryCommand,memoryHelp,groupMemoryHelp} from './shared-memory.mjs';
import {preferenceIntent} from './context.mjs';
import {profileControl} from './profiles.mjs';
import {preferenceSignal,reaction} from './learning-signals.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const choiceTTL=10*60*1000;
const help=[
  '群内请 @我。直接提完整需求会开启新讨论，回复已有消息或在同一话题内 @我可共同继续。',
  '发送「新开一个话题 + 需求」可分开讨论。没有引用时，我只从你参与过的本群话题中匹配。出现选项后，10 分钟内 @我并回复序号。',
  '支持 /灵感 毛孔、/文献 视黄醇、/生图 第二个方向。/同步 请回复对应话题发送。群内只查项目目录，默认不沿用私聊偏好。结果末尾可评价；补充说明在本话题用 /反馈 反馈编号 说明。'
].join('\n')+memoryHelp+groupMemoryHelp+'\n回复正在执行的问答并 @我 /补充 新要求。试拍后用 /试拍反馈 任务编号 成功 复现条件｜实际观察（本话题），共享请用「共享试拍反馈」。。';
const noHistory='没有找到对应的群话题。请回复之前的讨论并 @我，或重新说明完整需求。';
const fresh=/^(?:\/new(?=\s|$)|(?:请|帮我)?新开(?:一个|个)?话题|新话题(?=[，,：:\s]|$))[，,：:\s]*/u;
const follow=/^(?:取消经验草稿|取消团队记忆|(?:确认|同意).{0,10}团队记忆|继续|接着|然后呢|再来|换一批|第二版|改成|换成|再改|再短|不要真人|更直观|太基础|太浅|太常规|没新意|不够专业|不够深入|就这个|就用|上次|刚才|前面|上面|按这个|这个|那个|它的|再给|再换|还有吗|\/同步$|\/context$)|第[一二两三四五六七八1-8](?:个|条|种|项|组|版|套|号|张|方向|方案)|(?:上个|上一个|上一版|刚刚|上述|原方案|之前的|上轮|这份|这篇|选项|灵感\s*#?[1-8一二三四五六七八])/u;
const fuzzy=/^(?:那|能不能|能否|可不可以|可以把|不想|太|感觉|还是|保留|换|修改|改|再|加|去掉|如果|希望|要不|有没有更)|(?:一下吧|一点|一些吧|不太合适|没看懂|不够|可以吗|呢[？?。]?$)/u;
function normalizeImage(text){
  const match=text.match(/^(?:就|选|用|按|就用|就选)?(第[1-8一二两三四五六七八](?:个|条|项|组|号|方向|方案)?|这个|它)(?:吧|方向|方案)?[，,。！!\s]*(?:请|帮我|给我|直接)*(?:生图|出图|生成(?:一张)?(?:效果图|示意图|图片|图))[。！!\s]*$/u);
  if(match) return '/生图 '+(match[1]==='它'?'这个':match[1]);
  if(imageIntent(text)==='' && !text.startsWith('/')) return '/生图 按上面确认的方案';
  return text;
}
function title(text){
  return Array.from(text.replace(/https?:\/\/\S+/g,'[链接]').replace(/[\s<>@]/g,' ').trim()).slice(0,42).join('')||'讨论';
}
const matchNumber=text=>text.match(/^(?:选|选择|话题)?\s*([1-8一二三四五六七八])\s*[。！!]?$/u)?.[1];
const toNumber=v=>Number(v)||'一二三四五六七八'.indexOf(v)+1;
function menu(options,action){
  return '你想继续哪个话题？\n'+options.map((t,i)=>(i+1)+'. '+t.title+' · '+new Date(t.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})).join('\n')+
    '\n请在 10 分钟内 @我并回复序号，或回复原消息重新提出要求。'+(action?'\n选定后将执行「'+title(action)+'」。':'');
}

// All aliases are scoped to a single verified company chat. No chat history API.
// Encrypted topic index survives a restart. Pending actions stay in RAM only.
export function groupRouter({appId,identify,getChat,getBot=botOpenId,store,report=()=>{},now=Date.now,classify=classifyTopic}){
  const rooms=new Map(),locks=new Map();
  let bot;
  function serial(key,fn){
    const next=(locks.get(key)||Promise.resolve()).catch(()=>{}).then(fn);
    locks.set(key,next);
    const release=()=>{if(locks.get(key)===next) locks.delete(key);};
    next.then(release,release);
    return next;
  }
  function prune(room){
    room.topics=room.topics.filter(t=>now()-t.at<retention);
    for(const [who,p] of room.choices) if(now()-p.at>=choiceTTL) room.choices.delete(who);
  }
  const timer=setInterval(()=>{
    for(const [key,room] of rooms){
      if(locks.has(key)) continue;
      const count=room.topics.length;
      prune(room);
      if(!room.topics.length){
        rooms.delete(key);
        try{store?.remove(key);}catch{report('group_index_prune_failed');}
      }else if(count!==room.topics.length) void serial(key,()=>save(key,room));
    }
  },3600000);
  timer.unref();
  async function save(key,room){
    if(!store) return;
    try{await store.save(key,{topics:room.topics},now());}
    catch{report('group_index_save_failed');}
  }
  async function select(key,m,user,text,progress){
    let room=rooms.get(key);
    if(!room){
      const saved=await store?.load(key);
      room={topics:saved?.memory.topics||[],choices:new Map()};
      rooms.set(key,room);
    }
    prune(room);
    const who=hash(user);
    if(/^\/(?:help|status)$/.test(text)) return {notice:help};
    if(/^\/(?:偏好|prefs)(?:\s|$)/.test(text)) return {notice:'请在私聊用 /偏好 设置，或用 /群内偏好 设置你在本群的偏好。'};
    if(text.length>5000) return {notice:'请将消息控制在 5000 字以内。'};
    if(process.env.DW_LEARNING!=='off'){
      const item=preferenceSignal(text);
      if(profileControl.test(text)||item?.explicit&&!item.combined&&!preferenceIntent(text))
       return {key:key+':settings:'+who,text};
    }
    if(memoryCommand.test(text) || (preferenceIntent(text) && !/同时|顺便|这次给我|再给我/.test(text))){
      return {key:key+':settings:'+who,text:memoryCommand.test(text)?text:'/群内偏好 '+preferenceIntent(text)};
    }
    const forced=fresh.test(text);
    if(forced) text=text.replace(fresh,'').trim();
    const lookup=id=>id && room.topics.find(t=>t.aliases.includes(hash(id)));
    const parent=lookup(m.parent_id),thread=lookup(m.thread_id),root=lookup(m.root_id);
    let topic=forced?undefined:parent||thread||root;
    const pending=room.choices.get(who);
    const num=matchNumber(text);
    const linked=m.parent_id || m.root_id || m.thread_id;
    if(!forced && num && pending && (!linked || pending.refs.includes(hash(m.parent_id||m.root_id||m.thread_id)))){
      const selected=pending.options[toNumber(num)-1];
      if(!selected) return {notice:'序号不在选项内，请重新 @我并回复列表中的序号。'};
      topic=room.topics.find(t=>t.id===selected.id);
      room.choices.delete(who);
      if(!topic) return {notice:noHistory};
      if(pending.action && topic.latest!==selected.latest)
        return {notice:'选项发出后该话题已有新消息，本次操作未执行。请回复想使用的那条消息并 @我重新确认。'};
      text=pending.text;
    }else{
      if(num && !topic) return {notice:'没有对应的待选列表。请回复要继续的消息并 @我。'};
      room.choices.delete(who);
    }
    const emptyNew=forced && !text;
    text=normalizeImage(text);
    const brief=imageIntent(text);
    const resend=/^(?:\/?补发(?:交互文件|图片)?|重新发送剩余图片|重试同步)(?:\s+DW-[a-f0-9]{8}-[a-f0-9]{3})?[。！!]*$/.test(text);
    const approval=/^(?:ok|好[的啊]?|可以|确认|同意|就按这个|按这个|开始做|开始生成|就这样|没问题)[！!。\s]*$/i.test(text);
    const action=approval || resend || brief!==null || text==='/同步' || /^(确认|同意).{0,10}团队记忆/.test(text);
    const needsContext=approval || Boolean(reaction(text,'three')) || /^(?:任务状态|我的任务|查看依据|选题反馈|共享试拍反馈|\/试拍反馈|DW-[a-f0-9]{8}-|复核可行性|收藏这个|收藏当前|生成试拍|帮我生成试拍)/.test(text)||resend || /^\/补充(?:\s|$)/.test(text) || /^\/反馈(?:统计)?(?:\s|$)/.test(text) || follow.test(text) || (brief!==null && /第[一二两三四五六七八1-8]|上面|继续|这个|刚才|之前|灵感\s*#?[1-8一二三四五六七八]/u.test(brief));
    if(forced && needsContext && action) return {notice:noHistory};
    if(!topic && !forced && !linked && (needsContext || (!action && text.length<=150 && fuzzy.test(text)))){
      const all=room.topics.filter(t=>t.people.includes(who)).sort((a,b)=>b.at-a.at);
      const options=all.slice(0,8);
      if(!options.length && needsContext) return {notice:noHistory};
      if(options.length){
        let choice=needsContext && options.length===1?1:-1;
        // A model can route text, never authorize a side effect or resolve a bare ordinal.
        const generic=/^(?:继续|接着|然后呢|换一批|再来|就这个|还有吗|\/context|(?:就|选)?第[一二三四五六七八1-8](?:个|条|项|方向|方案)?)(?:吧|呢|一下)?[。?!！？]*$/u;
        if(!action && !generic.test(text) && !/https?:\/\//i.test(text) &&
          (!needsContext || options.length>1) && all.length<=8){
          progress?.stage('正在匹配你参与过的本群话题');
          progress?.begin();
          try{choice=await classify(text,options.map(t=>t.title));}
          catch{report('group_classify_failed');choice=-1;}
        }
        if(Number.isInteger(choice) && choice>0) topic=options[choice-1];
        if(!topic && (choice!==0 || needsContext)){
          const p={text,action,options:options.map(({id,latest})=>({id,latest})),refs:[hash(m.message_id)],at:now()};
          room.choices.set(who,p);
          report('group_choice');
          return {notice:menu(options,action?text:''),bind:id=>p.refs.push(hash(id))};
        }
      }
    }
    if(!topic && needsContext && !forced) return {notice:noHistory};
    if(!topic){
      topic={id:hash(m.message_id),title:emptyNew?'新话题':title(text),aliases:[],people:[],at:now()};
      room.topics.push(topic);
    }
    if(topic.title==='新话题' && text) topic.title=title(text);
    const remember=id=>{
      if(!id) return;
      const h=hash(id);
      if(!topic.aliases.includes(h)) topic.aliases.push(h);
      if(topic.aliases.length>256) topic.aliases.splice(3,topic.aliases.length-256);
    };
    remember(m.message_id);
    if(!forced || !thread && !root && !parent){
      if(!thread) remember(m.thread_id);
      if(!root) remember(m.root_id);
    }
    if(!topic.people.includes(who)) topic.people.push(who);
    topic.at=now();
    topic.latest=hash(m.message_id);
    await save(key,room);
    const bind=id=>{
      remember(id);
      // Keep delivery independent of DPAPI latency; serialize disk snapshots.
      void serial(key,()=>save(key,room)).catch(()=>report('group_index_save_failed'));
    };
    return {key:key+':'+topic.id,text,bind,...(emptyNew?
      {notice:'已开启独立话题。请回复这条消息并 @我说明需求。'}:{})};
  }
  return function route(m,user,meta,progress){
    if(!m.mentions?.length || !/^oc_[\w-]+$/.test(m.chat_id) || !/^ou_[\w-]+$/.test(user) ||
      (meta.appId && meta.appId!==appId)) return;
    const tenant=meta.senderTenant||meta.tenant;
    if(!tenant || (meta.tenant && meta.tenant!==tenant)) return;
    const key=['group',appId,tenant,m.chat_id].join(':');
    return serial(key,async()=>{
      bot??=await getBot();
      const self=m.mentions.filter(x=>(x.id?.open_id||x.id)===bot);
      if(!self.length) return;
      if((await identify()).tenant!==tenant) return;
      let chat;
      try{chat=await getChat(m.chat_id);}catch{report('group_check_failed');}
      if(!chat || typeof chat.external!=='boolean'){
        report('group_unverified');
        return {notice:'暂时无法核验内部群身份，请管理员检查群信息读取权限，或先私聊我。'};
      }
      if(chat.external || (chat.tenant_key && chat.tenant_key!==tenant)) {report('group_external');return;}
      report('group_request');
      if(m.message_type!=='text') return {notice:'请发送纯文字并 @我，资料链接可和问题一起发来。'};
      let text=JSON.parse(m.content)?.text;
      if(typeof text!=='string') return;
      for(const item of self) if(item.key) text=text.split(item.key).join('');
      text=text.trim();
      if(!text || /^\/ping$/i.test(text)) return {notice:text?'群聊连接正常。请 @我并发送 /help 查看话题用法。':help};
      try{return await select(key,m,user,text,progress);}
      catch{report('group_index_failed');return {notice:'群话题记录暂时不可用，本次请求未执行，请稍后重试。'};}
    });
  };
}
