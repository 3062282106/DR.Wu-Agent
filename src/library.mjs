import { createHash,randomUUID } from 'node:crypto';
import { existsSync,readFileSync,readdirSync,writeFileSync,rmSync,renameSync } from 'node:fs';
import { join } from 'node:path';
import { home,feishuBase } from './bridge.mjs';

const text=v=>Array.isArray(v)?v.map(p=>p?.text??p?.name??p).join(''):(v&&typeof v==='object')?String(v.text??v.name??''):String(v??'');
const keys=['创意标题','可见现象','拍摄方法','功效主题','适用产品','证据层级','复现风险','待验证项','来源编号'];
const signature=f=>createHash('sha256').update(JSON.stringify(keys.map(k=>text(f[k])))).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const available=f=>text(f['使用状态'])==='待使用' && text(f['创意标题']).trim() && !text(f['Demo编号']);
function mapIdea(rec){
  return {id:rec.record_id,signature:signature(rec.fields),
    brief:keys.filter(k=>text(rec.fields[k])).map(k=>k+' '+text(rec.fields[k]).slice(0,350)).join('\n')};
}
export function libraryConfig(dir=home){
  const path=join(dir,'library.json');
  if(!existsSync(path)) return;
  return JSON.parse(readFileSync(path,'utf8'));
}
export function library({api=feishuBase,dir=home,config=libraryConfig(dir)}={}){
  if(!config?.base || !config.tables?.['可视化灵感库']) return;
  const table=config.tables['可视化灵感库'];
  if(!/^[\da-z]+$/i.test(config.base)||!/^tbl[\da-z]+$/i.test(table)) throw Error('library_config');
  const fieldIds=[...keys,'使用状态','Demo编号'];
  const pendingPath=owner=>join(dir,'sync-'+sha(owner+':'+config.base+':'+table)+'.json');
  // A generated image is consumed even if Feishu hasn't acknowledged the
  // write yet. Other members must not generate the same idea in the meantime.
  const scope=sha(config.base+':'+table);
  function reserved(){
    const ids=new Set();
    if(!existsSync(dir)) return ids;
    for(const name of readdirSync(dir)){
      if(!/^sync-[a-f0-9]{64}\.json$/.test(name)) continue;
      const item=JSON.parse(readFileSync(join(dir,name),'utf8'));
      if(!item.scope || item.scope===scope) ids.add(item.id);
    }
    return ids;
  }
  async function list(term=''){
    const ideas=[];
    let offset=0;
    for(;;){
      const data=await api.listRecords(config.base,table,{
        filter:{logic:'and',conditions:[['使用状态','intersects',['待使用']]]},
        fieldIds,limit:100,offset
      });
      const pending=reserved();
      for(const rec of data.items||[]){
        if(pending.has(rec.record_id) || !available(rec.fields)) continue;
        const idea=mapIdea(rec);
        if(!term || idea.brief.toLowerCase().includes(term.toLowerCase())) ideas.push(idea);
        if(ideas.length>=8) return ideas;
      }
      if(!data.has_more) break;
      const next=Number.isInteger(data.next_offset)?data.next_offset:offset+(data.items?.length||0);
      if(next<=offset) throw Error('library_page');
      offset=next;
    }
    return ideas;
  }
  async function get(id){
    if(!/^rec[\da-z]+$/i.test(id)) throw Error('library_record');
    const rec=await api.getRecord(config.base,table,id,{fieldIds});
    if(!rec?.fields) throw Error('library_record');
    return rec;
  }
  async function ready(ref){
    if(reserved().has(ref.id)) throw Error('idea_pending');
    const rec=await get(ref.id);
    if(!available(rec.fields)||signature(rec.fields)!==ref.signature) throw Error('idea_changed');
    return mapIdea(rec);
  }
  async function flush(owner){
    const path=pendingPath(owner);
    if(!existsSync(path)) return false;
    const pending=JSON.parse(readFileSync(path,'utf8'));
    const {id,demo,stamp}=pending;
    const matches=rec=>text(rec.fields['Demo编号'])===demo && text(rec.fields['使用状态'])==='已使用';
    const rec=await get(id);
    if(!matches(rec)){
      if(!available(rec.fields)||signature(rec.fields)!==pending.signature) throw Error('idea_changed');
      await api.updateRecord(config.base,table,id,{使用状态:['已使用'],使用时间:stamp,Demo编号:demo});
      if(!matches(await get(id))) throw Error('sync_failed');
    }
    rmSync(path,{force:true});
    return true;
  }
  async function mark(owner,ref,task){
    const path=pendingPath(owner);
    if(existsSync(path)) throw Error('pending_sync');
    const stamp=new Date().toISOString(),demo=task||'DW-'+randomUUID().slice(0,12);
    const tmp=path+'.tmp';
    writeFileSync(tmp,JSON.stringify({id:ref.id,signature:ref.signature,stamp,demo,scope}),{mode:0o600});
    renameSync(tmp,path);
    await flush(owner);
    return demo;
  }
  return {list,ready,mark,flush,base:config.base,table};
}

export function ideaNumber(brief){
  const m=brief?.match(/^(?:确认|选|按|就用|用|保留)?\s*(?:灵感\s*#?|第)\s*([1-8一二三四五六七八])(?:个|条|项|号|组|[，,。！\s]|$)/u);
  return m?Number(m[1])||'一二三四五六七八'.indexOf(m[1])+1:undefined;
}
export function renderIdeas(ideas){
  return ideas.map((idea,i)=>{
    const [name,...rest]=idea.brief.split('\n');
    return (i+1)+'. '+name.replace(/^创意标题 /,'').slice(0,60)+'\n'+rest.join(' · ').slice(0,240);
  }).join('\n\n')+'\n\n说「给第一个做个演示」即可制作预览，也可以指定静态图或交互演示。生成成功后，对应创意将自动标为已使用。';
}
