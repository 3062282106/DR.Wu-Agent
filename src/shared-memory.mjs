import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {options,preferences,preferenceIntent} from './context.mjs';
import {feishuBase} from './bridge.mjs';
import {libraryConfig} from './library.mjs';
import {sensitive,relevantPreference} from './learning-signals.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex').slice(0,16);
const text=v=>Array.isArray(v)?v.map(text).join(''):String(v?.text??v?.name??v??'');
const norm=v=>v.normalize('NFKC').trim().replace(/\s+/gu,' ').replace(/[。！!]+$/u,'');
export const terms=s=>{
  const words=s.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9]{2,}/gu)||[];
  return [...new Set(words.flatMap(w=>/^[a-z0-9]/.test(w)?[w]:
    Array.from({length:w.length-1},(_,i)=>w.slice(i,i+2))))]
    .filter(v=>!['这个','那个','可以','怎么','帮我','给我','一个','实验','选题','方案','方向','我们','一下','建议'].includes(v));
};
const memoryTable='团队记忆库',configTable='偏好配置库';
const day=86400000;
const expires=r=>r.到期时间?Date.parse(r.到期时间):Infinity;
const valid=(r,now)=>r.状态==='已确认' && expires(r)>now;
const custom=['表达','视觉','选题','实验','证据'];
const format=p=>Object.entries(p).map(([k,v])=>k+'='+v).join(' ');
function relevant(p,q){
  return Object.fromEntries(Object.entries(p).filter(([k])=>!custom.includes(k)||relevantPreference(k,q)));
}
function amend(base,change){
  if(change==='清空' || change==='已清空') return {};
  const next={...base};
  for(const entry of change.trim().split(/\s+/)){
    const [k,v,...extra]=entry.split(/[=＝]/);
    if(custom.includes(k)&&!extra.length){
      if(v==='清除')delete next[k];
      else if(v?.length>=2&&v.length<=90&&!sensitive(v))next[k]=v;
      else return;
      continue;
    }
    if(extra.length || !Object.hasOwn(options,k)) return;
    if(v==='清除') delete next[k];
    else if(options[k].includes(v)) next[k]=v;
    else return;
  }
  return next;
}
const example='示例：形式=实验室 数量=3。也可以发送「清空」。';
export const memoryHelp='\n/团队记忆 搜索 毛孔，/团队记忆 添加 经验内容。确认过的经验可跨群和私聊参考。/团队偏好 查看团队默认值。负责人可私聊 /团队记忆 待审。';
export const groupMemoryHelp='\n/群内偏好 形式=仪器 仅对自己在本群生效，也可发送 /群内偏好 沿用私聊。/群偏好 设置本群默认值。';
export const memoryCommand=/^\/(?:群内偏好|群偏好|团队偏好|团队记忆)(?:\s|$)|^(?:请)?(?:帮我)?(?:记入团队记忆|团队记住|帮团队记住)[：:，, ]/u;

export function sharedMemory({api=feishuBase,config=libraryConfig(),now=Date.now,report=()=>{}}={}){
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE terms(term TEXT, id INTEGER, PRIMARY KEY(term,id)) WITHOUT ROWID');
  const add=db.prepare('INSERT OR IGNORE INTO terms VALUES (?,?)');
  const search=db.prepare('SELECT id,COUNT(*) AS score FROM terms WHERE term IN (SELECT value FROM json_each(?)) GROUP BY id');
  let cached,loading,chain=Promise.resolve();
  const base=config?.base;
  const table=name=>{
    if(!base || !config.tables?.[name]) throw Error('memory_unavailable');
    return config.tables[name];
  };
  async function read(name){
    const list=[];
    for(let offset=0;;){
      const page=await api.listRecords(base,table(name),{offset,limit:100});
      for(const {fields,record_id} of page.items){
        list.push({...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,text(v)])),record_id});
      }
      if(!page.has_more) return list;
      const next=page.next_offset??offset+page.items.length;
      if(next<=offset) throw Error('memory_page');
      offset=next;
    }
  }
  async function load(force=false){
    if(!force && cached && now()-cached.at<120000) return cached;
    if(!loading) loading=Promise.all([read(memoryTable),read(configTable)]).then(([rows,prefs])=>{
      const replaced=new Set(rows.filter(r=>['已确认','已过期','已停用'].includes(r.状态) && r.适用范围==='团队').map(r=>r.替代编号).filter(Boolean));
      const seen=new Set(),items=[];
      rows.sort((a,b)=>(b.记录时间||'').localeCompare(a.记录时间||''));
      prefs.sort((a,b)=>(b.更新时间||'').localeCompare(a.更新时间||''));
      db.exec('DELETE FROM terms');
      for(const row of rows){
        const k=norm(row.经验摘要||'');
        if(!k || !row.记忆编号 || row.适用范围!=='团队' || seen.has(k) || replaced.has(row.记忆编号) || !valid(row,now())) continue;
        seen.add(k);
        const i=items.push(row)-1;
        for(const term of terms([row.关键词,row.适用范围,row.经验摘要].join(' ').slice(0,1200))) add.run(term,i);
      }
      cached={at:now(),rows,items,prefs};
      return cached;
    }).finally(()=>{loading=undefined;});
    return loading;
  }
  function recall(state,q){
    const keys=terms(q).slice(0,100);
    if(!keys.length) return [];
    return search.all(JSON.stringify(keys)).map(({id,score})=>{
      const r=state.items[Number(id)];
      const age=Math.max(0,now()-(Date.parse(r.记录时间)||0))/day;
      return {r,rank:Number(score)/(1+age/365)};
    }).filter(x=>valid(x.r,now())).sort((a,b)=>b.rank-a.rank).slice(0,5)
      .map(({r})=>({id:r.记忆编号.slice(0,30),scope:r.适用范围.slice(0,60),note:r.经验摘要.slice(0,260)}));
  }
  function defaults(state,scope){
    const row=state.prefs.find(r=>r.范围标识===scope && r.范围类型===(scope==='team'?'团队':'群组'));
    return row?.偏好内容 && valid(row,now())?amend({},row.偏好内容)||{}:{};
  }
  // Append preference revisions. A fresh read also resolves timeouts after a committed create.
  async function write(name,fields,id){
    cached=undefined;
    try{await api.createRecord(base,table(name),fields);}catch{report('memory_write_unconfirmed');}
    const state=await load(true);
    const saved=(name===memoryTable?state.rows:state.prefs).find(r=>r[id]===fields[id]);
    if(!saved || Object.entries(fields).some(([k,v])=>saved[k]!==v)) throw Error('memory_verify');
  }
  async function status(row,next,name=memoryTable,reason=''){
    const current=await api.getRecord(base,table(name),row.record_id);
    const keys=new Set([...Object.keys(row),...Object.keys(current?.fields||{})]);
    keys.delete('record_id');
    if(!current || [...keys].some(k=>text(current.fields[k])!==(row[k]||'')))
      throw Error('memory_changed');
    const log=[row.变更记录,new Date(now()).toISOString()+' '+row.状态+' → '+next+reason].filter(Boolean).join('\n');
    cached=undefined;
    await api.updateRecord(base,table(name),row.record_id,{状态:next,变更记录:log});
    const result=await api.getRecord(base,table(name),row.record_id);
    if(text(result.fields.状态)!==next || text(result.fields.变更记录)!==log) throw Error('memory_verify');
    cached=undefined;
  }
  // Keep expired rows for audit. Only merge exact restatements with the same
  // evidence and validity. Contradictory or merely similar notes stay separate.
  async function tidy(state){
    if(state.checked) return;
    state.checked=true;
    const seen=new Map();
    let writes=0;
    for(const [name,records] of [[memoryTable,state.rows],[configTable,state.prefs]]){
      for(const row of records){
        if(!['待确认','已确认'].includes(row.状态) || !row.record_id) continue;
        if(expires(row)<=now()){
          await status(row,'已过期',name);
          writes++;
        }else if(name===memoryTable && valid(row,now()) && row.适用范围==='团队' && row.记忆编号 && !row.替代编号 && row.经验摘要){
          const key=JSON.stringify([norm(row.经验摘要),row.来源说明,row.依据链接,row.关键词,row.到期时间]);
          if(seen.has(key) && seen.get(key)!==row.记忆编号){
            await status(row,'已合并',name,'，保留 '+seen.get(key));
            writes++;
          }else seen.set(key,row.记忆编号);
        }
        if(writes>=3) return;
      }
    }
  }
  function personal({actor,room,prefsDir}){
    if(!room) return preferences(actor,undefined,prefsDir);
    const key='local:'+room+':'+actor;
    const local=preferences(key,undefined,prefsDir);
    return local.沿用==='是'?preferences(actor,undefined,prefsDir):local;
  }
  async function command(q,who){
    const {room,admin,actor,prefsDir}=who;
    const parts=q.match(/^\/(群内偏好|群偏好|团队偏好|团队记忆)(?:\s+([\s\S]*))?$/u);
    const kind=parts?.[1]||'团队记忆';
    const arg=parts?(parts[2]||'').trim():'添加 '+q.replace(memoryCommand,'').trim();
    if(kind.startsWith('群') && !room) return '请在目标群内 @我设置。';
    if(kind==='群内偏好'){
      const key='local:'+room+':'+actor;
      if(!arg) return '本人在本群的设置：'+(format(preferences(key,undefined,prefsDir))||'暂无')+'。可发送 /群内偏好 沿用私聊 或 /群内偏好 清空。';
      if(arg==='沿用私聊'){
        preferences(key,'清空',prefsDir);
        preferences(key,'沿用=是',prefsDir);
        return '本群将沿用你私聊设置的偏好。不会读取私聊记录。发送 /群内偏好 清空 可关闭。';
      }
      const change=preferenceIntent(arg)||arg;
      if(!amend({},change)) return example;
      if(preferences(key,undefined,prefsDir).沿用) preferences(key,'清空',prefsDir);
      preferences(key,change,prefsDir);
      return '已更新你在本群的个人偏好，其他成员不受影响。';
    }
    const state=await load(true),stamp=new Date(now()).toISOString();
    if(kind!=='团队记忆'){
      const scope=kind==='团队偏好'?'team':room;
      const before=defaults(state,scope);
      if(!arg) return kind+'：'+(format(before)||'暂无')+'。'+example;
      if(scope==='team' && !admin) return '团队默认值由机器人负责人设置，你可以设置个人偏好。';
      const changes=preferenceIntent(arg)||arg;
      if(!admin&&/(?:^|\s)(?:表达|视觉|选题|实验|证据)[=＝]/.test(changes))return '自由文本默认值请由机器人负责人设置。';
      const next=amend(before,changes);
      if(!next) return example;
      if(format(next)===format(before)) return kind+'没有变化。';
      await write(configTable,{偏好内容:format(next)||'已清空',偏好编号:'P-'+randomUUID().slice(0,8),范围类型:scope==='team'?'团队':'群组',
        范围标识:scope,偏好项:Object.keys(next).join(' ')||'已清空',状态:'已确认',更新时间:stamp,变更记录:'原设置 '+(format(before)||'无')+'，本次 '+changes},'偏好编号');
      return '已保存'+kind+'，'+(format(next)||'已清空')+'。';
    }
    if(/^待审(?:核)?(?:\s+\d{1,4})?$/.test(arg)){
      if(!admin||room)return '仅限负责人私聊查看待审经验。';
      const items=state.rows.filter(r=>r.状态==='待确认'&&r.适用范围==='团队'&&r.记忆编号&&expires(r)>now());
      const page=Math.max(1,Number(arg.split(/\s+/)[1])||1);
      return ['待审经验 '+items.length+' 条 · 第 '+page+' 页',...items.slice(6*(page-1),6*page).map(r=>r.记忆编号+'　'+r.经验摘要?.slice(0,400)),
        '发送 /团队记忆 确认 M-编号 或 /团队记忆 停用 M-编号。下一页用 /团队记忆 待审 '+(page+1)].join('\n');
    }
    if(!arg) return '团队记忆支持「添加 内容」「搜索 关键词」。负责人可用「确认 编号」「停用 编号」「替代 编号 新内容」。只有已确认且有效的记录会用于回答。';
    if(arg.startsWith('搜索 ')) return recall(state,arg.slice(3)).map(r=>r.id+' '+r.note).join('\n')||'没有匹配的已确认经验。';
    const update=arg.match(/^(确认|停用|替代)\s+(M-[\da-f]+)(?:\s+([\s\S]+))?$/i);
    let replacement='';
    if(update){
      if(!admin) return '请由机器人负责人确认。';
      const old=state.rows.find(r=>r.记忆编号===update[2]);
      if(!old) return '未找到记忆编号。';
      if(update[1]!=='替代'){
        const next=update[1]==='确认'?'已确认':'已停用';
        if(next==='已确认' && !(expires(old)>now())) return '该经验已过期，请复核后更新到期时间。';
        if(old.状态!==next) await status(old,next);
        return old.记忆编号+' '+next;
      }
      replacement=old.记忆编号;
    }
    const note=(update?.[3]||arg.match(/^(?:添加|新增|记住)\s+([\s\S]+)$/)?.[1]||'').trim();
    if(note.length<4 || note.length>400 || /https?:\/\/|(?:ou_|oc_|cli_)\w+|(?:token|密码|密钥|secret|手机号)|1[3-9]\d{9}/i.test(note))
      return '请用 /团队记忆 添加 加上 4 至 400 字的可共享经验，不包含链接、账号或敏感信息。';
    const duplicate=state.rows.find(r=>norm(r.经验摘要||'')===norm(note) && r.适用范围==='团队' &&
      ['待确认','已确认'].includes(r.状态) && expires(r)>now() && (r.替代编号||'')===replacement);
    if(duplicate) return '已合并重复提交，已有 '+duplicate.记忆编号+' '+duplicate.状态+'。';
    const id='M-'+randomUUID().slice(0,8);
    const review=!admin || /功效|实测|证明|显著|有效率|实验结果|\d+\s*[%％]|风险|禁用|宣称|争议/.test(note);
    const fields={经验摘要:note,记忆编号:id,状态:review?'待确认':'已确认',适用范围:'团队',来源说明:room?'群内明确提交':'私聊明确提交',
      记录时间:stamp,变更记录:stamp+' 提交'+(replacement?'，替代 '+replacement:'')};
    if(replacement) fields.替代编号=replacement;
    await write(memoryTable,fields,'记忆编号');
    return '已保存 '+id+'，'+fields.状态+'。'+(review?'确认前不用于团队回答。':'');
  }
  return {
    async get(q,who){
      const local=personal(who);
      try{
        let state=await load();
        if(!state.checked){
          chain=chain.then(()=>tidy(state)).catch(()=>report('memory_tidy_failed'));
          await chain;
          if(!cached) state=await load();
        }
        return {local,shared:relevant({...defaults(state,'team'),...(who.room?defaults(state,who.room):{})},q),items:recall(state,q)};
      }catch{report('memory_unavailable');return {local,shared:{},items:[]};}
    },
    command(q,who){
      const task=chain.then(()=>command(q,who)).catch(()=>{
        report('memory_unconfirmed');return '未能核实共享记忆的读写结果，请检查飞书表格后再试。';
      });
      chain=task;
      return task;
    },
    close(){db.close();}
  };
}
export function groupKey(app,tenant,chat){return 'G-'+sha([app,tenant,chat].join(':'));}
