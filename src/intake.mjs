import {localJson} from './config.mjs';
import {feishuBase as api,fetchDoc,fetchDigest,updateDigest} from './bridge.mjs';
import {libraryConfig,library} from './library.mjs';
import {catalog,clean} from './research.mjs';
import {createHash} from 'node:crypto';
let feedbackQueue=Promise.resolve();
export function feedback(text){
 const run=async()=>{
  const m=text.match(/^\/试拍反馈\s+(DW-[a-f0-9]{8}-[a-f0-9]{3})\s+(成功|失败|不确定)\s+([^|｜\n]{2,180})[|｜]([^|｜\n]{2,300})$/i);
  if(!m || /https?:|ou_|密码|密钥|1[3-9]\d{9}/i.test(text))return '用法：/试拍反馈 Demo编号 成功或失败或不确定 复现条件｜实际观察和改进建议。只提交可共享的内容。';
  const [,id,result,condition,note]=m;
  const source=(await rows('可视化灵感库')).find(r=>r.Demo编号===id && r.使用状态==='已使用');
  if(!source)return '找不到已生成的 Demo，请核对编号。';
  const key='FB-'+createHash('sha256').update(text).digest('hex').slice(0,12);
  const name='选题反馈库';
  if(!(await rows(name)).some(r=>r.反馈摘要===key))
    await append(name,{反馈摘要:key,关联创意:source.创意标题,Demo编号:id,反馈阶段:'实拍',采纳情况:result,复现条件:condition,原因与改进建议:note,适用范围:source.适用产品,依据链接:source.原始链接,反馈日期:new Date().toISOString()},'反馈摘要');
  return '已记录试拍反馈 '+key+'。如需团队复用，请核对后发送\n/团队记忆 添加 '+source.功效主题+'试拍（'+result+'）'+condition+'，'+note+' ['+key+']';
 };
 feedbackQueue=feedbackQueue.catch(()=>{}).then(run);
 return feedbackQueue;
}
const value=v=>Array.isArray(v)?v.map(value).join(''):String(v?.text??v?.name??v??'');
let pending=Promise.resolve();
export function refreshDigest(){
 pending=pending.catch(()=>{}).then(async()=>{
  const {digest}=libraryConfig();
  const doc=await fetchDigest(digest);
  const block=[...doc.content.matchAll(/<p id="(\w+)">([\s\S]*?)<\/p>/g)].find(x=>/^(当前没有通过初筛的创意。|自动精选 · )/.test(x[2]));
  if(!block)throw Error('digest_anchor');
  const active=await library().list();
  const cleanText=s=>String(s||'').replace(/[<>[\]()*_#\n\r&]/g,' ').slice(0,80);
  const picks=active.slice(0,5).map(r=>Object.fromEntries(r.brief.split('\n').map(l=>[l.split(' ')[0],cleanText(l.slice(l.indexOf(' ')+1))])));
  const next='自动精选 · '+(picks.length?'试拍提案，须核对原报告  \n'+picks.map((r,i)=>(i+1)+'｜'+r.创意标题+'  \n'+r.拍摄方法+' 留意'+r.复现风险+'。〔'+(r.来源编号||'待核')+'〕').join('  \n'):'暂无待使用方向');
  const plain=s=>s.replace(/<br\s*\/?>|\s/g,'');
  if(plain(block[2])===plain(next))return;
  await updateDigest(digest,next,{blockId:block[1]});
  const after=await fetchDigest(digest);
  if(!plain(after.content).includes(plain(next)))throw Error('digest_verify');
 });
 return pending;
}
export async function rows(name){
 const {base,tables}=libraryConfig(),out=[];
 for(let offset=0;;){
  const page=await api.listRecords(base,tables[name],{offset,limit:100});
  out.push(...page.items.map(r=>Object.fromEntries(Object.entries(r.fields).map(([k,v])=>[k,value(v)]))));
  if(!page.has_more)return out;
  const next=page.next_offset??offset+page.items.length;
  if(next<=offset)throw Error('pagination');
  offset=next;
 }
}
export async function append(name,fields,key){
 const {base,tables}=libraryConfig();
 const data=Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==undefined && v!==''));
 await api.createRecord(base,tables[name],data);
 const row=(await rows(name)).find(r=>r[key]===fields[key]);
 if(!row || Object.entries(data).some(([k,v])=>row[k]!==value(v)))throw Error('unverified '+fields[key]);
}
const plans=localJson('plans',[]);
export async function seed(write=false){
 const name='可视化灵感库',old=await rows(name);
 const docs=new Map();
 for(const id of new Set(plans.map(p=>p[0]))){
  const d=catalog.find(s=>s.id===id),doc=await fetchDoc(d,{scope:'keyword',keywords:['光泽','粗糙','保湿','毛孔']});
  docs.set(id,{d,revision:doc.revision,body:clean(doc.content)});
 }
 for(const [i,[id,anchor,创意标题,适用产品,功效主题,可见现象,拍摄方法,复现风险,待验证项]] of plans.entries()){
  const {d,revision,body}=docs.get(id),code='DW-V'+String(i+1).padStart(3,'0');
  if(!body.includes(anchor))throw Error('missing '+anchor);
  if(old.some(r=>r.来源编号.startsWith(code+' ')||r.创意标题===创意标题))continue;
  const record={创意标题,适用产品,功效主题,可见现象,拍摄方法,复现风险,待验证项,来源编号:code+' '+id+' r'+revision+' '+anchor,原始链接:d.url,使用状态:['待使用'],证据层级:'内部正文线索，拍法为提案，未核原始报告',入库时间:new Date().toISOString()};
  if(write)await append(name,record,'来源编号');
  console.log(code,创意标题);
 }
}
