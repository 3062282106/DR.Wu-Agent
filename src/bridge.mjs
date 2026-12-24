import {origin} from './config.mjs';
import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';

const globals = join(dirname(process.execPath), 'node_modules');
const lark = join(globals, '@larksuite','cli','bin','lark-cli.exe');

export const home = join(process.env.LOCALAPPDATA || '.', 'DWScienceBot');
export const provider = process.env.DW_PI_PROVIDER || 'openai-codex';
export const model = process.env.DW_PI_MODEL || 'gpt-6.3-astra';
export const thinking = 'medium';
export const profile = 'dw-science';

const tokenRe=/^[a-zA-Z0-9]+$/;
const tableRe=/^tbl[a-zA-Z0-9]+$/i;
const recordRe=/^rec[a-zA-Z0-9]+$/i;

async function cli(args,signal,body='',retryProxy=''){
  const cwd=join(home,'run');
  mkdirSync(cwd,{recursive:true});
  return new Promise((resolve,reject)=>{
    const child=execFile(lark,['--profile',profile,...args],{
      ...(retryProxy?{env:{...process.env,HTTPS_PROXY:retryProxy,NO_PROXY:'localhost,127.0.0.1'}}:{}),
      cwd, encoding:'utf8', windowsHide:true, timeout:20000, signal, maxBuffer:12*1024*1024
    },(err,out,stderr)=>{
      if(!err){
        try{return resolve(JSON.parse(out));}catch{return reject(new Error('feishu_failed'));}
      }
      // Only retry a failed OAuth connection before a read. Never replay a write.
      const trace=stderr+' '+out;
      const proxy=process.env.DW_FEISHU_REFRESH_PROXY||'';
      if(!retryProxy&&!signal?.aborted&&!err.killed&&args[0]==='api'&&args[1]==='GET'&&
         args[2]==='/open-apis/authen/v1/user_info'&&/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(proxy)&&
         trace.includes('accounts.feishu.cn/oauth/v3/token')&&/dial tcp|connectex|connection refused/i.test(trace)){
        return resolve(cli(args,signal,body,proxy));
      }
      let reason=err.killed ? 'feishu_timeout' : 'feishu_failed';
      for(const text of [out,stderr]){
        if(!text) continue;
        try {
          const e=JSON.parse(text).error;
          if(!e) continue;
        if([10061,90003087].includes(+e?.code)) reason='feishu_quota';
        else if(e?.type==='authentication') reason='feishu_auth';
          else if(e?.type==='authorization'||[131006,1770032,3380004,981004,1254302].includes(+e?.code)) reason='denied';
          break;
      } catch {}
      }
      reject(new Error(reason));
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(body,'utf8');
  });
}
function check(value,re,code){
  if(!re.test(value||'')) throw Error(code);
  return value;
}
// Restrict spreadsheet reads to the configured workbook and fixed A:I rows.
export async function readBookSheet(token,sheet,range,signal){
  const cmd=sheet?'+cells-get':'+workbook-info';
  const args=['sheets',cmd,'--as','bot','--spreadsheet-token',check(token,tokenRe,'books_config'),'--json'];
  if(sheet)args.push('--sheet-id',check(sheet,tokenRe,'books_config'),'--range',check(range,/^A\d+:I\d+$/,'books_config'),'--include','value');
  const r=await cli(args,signal);
  if(!r.ok||r.identity!=='bot'||!r.data)throw Error('books_read');
  return r.data;
}
function toRecords(data){
  const names=data?.fields||[],ids=data?.record_id_list||[],rows=data?.data||[];
  return ids.map((record_id,i)=>{
    const row=rows[i]||[],fields={};
    for(let j=0;j<names.length;j++) fields[names[j]]=row[j];
    return {record_id,fields};
  });
}
// Internal only. The Pi session never receives a raw CLI or arbitrary URL tool.
export const feishuBase={
  async getBase(base){
    const r=await cli(['base','+base-get','--base-token',check(base,tokenRe,'library_config'),'--as','user','--json']);
    if(!r.ok || r.identity!=='user' || !r.data?.base) throw Error('feishu_failed');
    return r.data.base;
  },
  async createBase(folder,name,tableName,fields){
    const r=await cli(['base','+base-create','--folder-token',check(folder,tokenRe,'invalid_folder'),
      '--name',name,'--table-name',tableName,'--fields',JSON.stringify(fields),'--time-zone','Asia/Shanghai','--as','user','--json']);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    return r.data.base||r.data;
  },
  async listTables(base){
    const r=await cli(['base','+table-list','--base-token',check(base,tokenRe,'library_config'),'--as','user','--json']);
    if(!r.ok || r.identity!=='user' || !Array.isArray(r.data?.tables)) throw Error('feishu_failed');
    return r.data.tables;
  },
  async listFields(base,table){
    const r=await cli(['base','+field-list','--base-token',check(base,tokenRe,'library_config'),
      '--table-id',check(table,tableRe,'library_config'),'--as','user','--json']);
    if(!r.ok || r.identity!=='user' || !Array.isArray(r.data?.fields)) throw Error('feishu_failed');
    return r.data.fields;
  },
  async createTable(base,{name,fields}){
    const r=await cli(['base','+table-create','--base-token',check(base,tokenRe,'library_config'),
      '--name',name,'--fields',JSON.stringify(fields),'--as','user','--json']);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    return r.data.table||r.data;
  },
  async listRecords(base,table,{filter,fieldIds=[],limit=100,offset=0}={}){
    const args=['base','+record-list','--base-token',check(base,tokenRe,'library_config'),
      '--table-id',check(table,tableRe,'library_config'),'--format','json',
      '--limit',String(limit),'--offset',String(offset),'--as','user'];
    if(filter) args.push('--filter-json',JSON.stringify(filter));
    for(const f of fieldIds) args.push('--field-id',f);
    const r=await cli(args);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    return {items:toRecords(r.data),has_more:Boolean(r.data.has_more),next_offset:r.data.next_offset};
  },
  async getRecord(base,table,recordId,{fieldIds=[]}={}){
    const id=check(recordId,recordRe,'library_record');
    const args=['base','+record-get','--base-token',check(base,tokenRe,'library_config'),
      '--table-id',check(table,tableRe,'library_config'),'--record-id',id,'--format','json','--as','user'];
    for(const f of fieldIds) args.push('--field-id',f);
    const r=await cli(args);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    const rec=toRecords(r.data).find(item=>item.record_id===id);
    if(!rec) throw Error('library_record');
    return rec;
  },
  async createRecord(base,table,fields){
    const r=await cli(['base','+record-upsert','--base-token',check(base,tokenRe,'library_config'),
      '--table-id',check(table,tableRe,'library_config'),'--json',JSON.stringify(fields),'--format','json','--as','user']);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    return r.data;
  },
  async batchCreateRecords(base,table,records){
    if(!Array.isArray(records)||!records.length||records.length>200) throw Error('library_config');
    const r=await cli(['base','+record-batch-create','--base-token',check(base,tokenRe,'library_config'),
      '--table-id',check(table,tableRe,'library_config'),'--json',JSON.stringify({create_records:records}),
      '--format','json','--as','user']);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    return r.data;
  },
  async batchUpdateRecords(base,table,updates){
    if(!Array.isArray(updates)||!updates.length||updates.length>200) throw Error('library_config');
    const records={};
    for(const [id,fields] of updates) records[check(id,recordRe,'library_record')]=fields;
    const r=await cli(['base','+record-batch-update','--base-token',check(base,tokenRe,'library_config'),
      '--table-id',check(table,tableRe,'library_config'),'--json',JSON.stringify({update_records:records}),
      '--format','json','--as','user']);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    return r.data;
  },
  async updateRecord(base,table,recordId,fields){
    const id=check(recordId,recordRe,'library_record');
    const r=await cli(['base','+record-upsert','--base-token',check(base,tokenRe,'library_config'),
      '--table-id',check(table,tableRe,'library_config'),'--record-id',id,
      '--json',JSON.stringify(fields),'--format','json','--as','user']);
    if(!r.ok || r.identity!=='user' || !r.data) throw Error('feishu_failed');
    return r.data;
  }
};
export async function createPlan(body){
 const r=await cli(['docs','+create','--as','user','--doc-format','markdown','--title','DR.WU 实验室试拍需求 '+new Date().toISOString().slice(0,10),'--content','-','--json'],undefined,body);
 const d=r.data,id=d?.document?.document_id||d?.document_id||d?.doc_id||d?.document?.id;
 if(!r.ok||r.identity!=='user'||!id||!tokenRe.test(id))throw Error('doc_missing');
 return origin+'/docx/'+id;
}
export async function createDigest(folder,content){
  const r=await cli(['docs','+create','--as','user','--parent-token',check(folder,tokenRe,'invalid_folder'),
    '--doc-format','markdown','--title','DR.WU 达尔肤｜可视化选题精选','--content','-','--json'],undefined,content);
  if(!r.ok || r.identity!=='user') throw Error('feishu_failed');
  return r.data;
}
export async function fetchDigest(docId){
  const r=await cli(['docs','+fetch','--as','user','--doc',check(docId,tokenRe,'digest_mismatch'),'--detail','with-ids','--json']);
  if(!r.ok || r.identity!=='user' || !r.data?.document) throw Error('feishu_failed');
  return r.data.document;
}
export async function updateDigest(docId,content,{blockId}={}){
  const args=['docs','+update','--as','user','--doc',check(docId,tokenRe,'digest_mismatch'),
    '--doc-format','markdown','--content','-','--json'];
  if(blockId) args.push('--command','block_replace','--block-id',check(blockId,tokenRe,'digest_mismatch'));
  else args.push('--command','append');
  const r=await cli(args,undefined,content);
  if(!r.ok || r.identity!=='user' || r.data?.result==='failed') throw Error('feishu_failed');
  return r.data;
}
export async function createNamedDoc(title,content){
  const name=String(title||'').replace(/[\r\n<>]/g,' ').trim().slice(0,100);
  if(!name) throw Error('doc_title');
  const r=await cli(['docs','+create','--as','user','--parent-position','my_library',
    '--doc-format','markdown','--title',name,'--content','-','--json'],undefined,content);
  const d=r.data,id=d?.document?.document_id||d?.document_id||d?.doc_id||d?.document?.id;
  if(!r.ok||r.identity!=='user'||!id||!tokenRe.test(id))throw Error('doc_missing');
  return id;
}
export async function overwriteNamedDoc(docId,content){
  const r=await cli(['docs','+update','--as','user','--doc',check(docId,tokenRe,'doc_missing'),
    '--command','overwrite','--doc-format','markdown','--content','-','--json'],undefined,content);
  if(!r.ok||r.identity!=='user'||r.data?.result==='failed')throw Error('doc_update_failed');
  return r.data;
}
export async function owner(appId){
  const w=await cli(['whoami']);
  if(w.profile!==profile || w.appId!==appId || w.identity!=='user' ||
     !/^ou_[\w]+$/.test(w.onBehalfOf?.openId || '')) throw new Error('feishu_auth');
  return w.onBehalfOf.openId;
}
export async function teamAccount(appId){
  const openId=await owner(appId);
  const r=await cli(['api','GET','/open-apis/authen/v1/user_info','--as','user']);
  const tenant=r.data?.tenant_key;
  if(!r.ok || r.identity!=='user' || r.data?.open_id!==openId ||
     typeof tenant!=='string' || !tenant.trim()) throw Error('feishu_auth');
  return {openId,tenant};
}
export async function botOpenId(){
  const r=await cli(['api','GET','/open-apis/bot/v3/info','--as','bot']);
  if(!r.ok || r.identity!=='bot' || !/^ou_[\w-]+$/.test(r.data?.open_id)) throw Error('bot_identity');
  return r.data.open_id;
}
export function fetchArgs(source,{scope,keywords,anchor}={}){
  if(!source.url.startsWith(origin+'/')||!/^https:\/\/[a-zA-Z0-9-]+\.feishu\.cn\/(wiki|docx)\/[a-zA-Z0-9]+$/.test(source.url)) throw new Error('invalid_source');
  const args=['docs','+fetch','--as','user','--doc',source.url,'--scope',scope];
  if(scope==='outline') return args;
  args.push('--doc-format','markdown');
  if(scope==='section' && /^[a-zA-Z0-9]{8,80}$/.test(anchor||'')) return [...args,'--start-block-id',anchor];
  if(scope==='keyword' && Array.isArray(keywords) && keywords.length>=1 && keywords.length<=4 &&
    keywords.every(k=>typeof k==='string' && /^[\p{L}\p{N}][\p{L}\p{N} %.-]{0,39}$/u.test(k)))
    return [...args,'--keyword',keywords.map(k=>k.replaceAll('.','\\.')).join('|')];
  throw new Error('invalid_scope');
}
export async function fetchDoc(source,options){
  const r=await cli(fetchArgs(source,options),options.signal);
  const doc=r.data?.document;
  if(!r.ok || r.identity!=='user' || typeof doc?.content!=='string') throw new Error('unreadable');
  return {content:doc.content,revision:doc.revision_id};
}

export async function visualSource(source){
 const r=await cli(['docs','+fetch','--as','user','--doc',source.url,'--scope','full','--doc-format','markdown']);
 if(!r.ok||r.identity!=='user'||!r.data?.document?.content)throw Error('unreadable');
 return r.data.document;
}
export async function visualAsset(token,name){
 if(!tokenRe.test(token)||!/^visual-[a-f0-9]+\.\w+$/.test(name))throw Error('asset');
 const r=await cli(['docs','+media-preview','--as','user','--token',token,'--output',name,'--overwrite']);
 if(!r.ok||r.identity!=='user'||!/^image\/(png|webp|jpeg)$/.test(r.data?.content_type))throw Error('preview_unavailable');
 return join(home,'run',name);
}
