import {origin,localJson} from '../src/config.mjs';
import { readFileSync,writeFileSync,renameSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDigest,feishuBase,fetchDigest,updateDigest,home,owner } from '../src/bridge.mjs';
import { libraryConfig } from '../src/library.mjs';

export const schema=JSON.parse(readFileSync(new URL('../docs/library-schema.json',import.meta.url),'utf8'));
const intro=readFileSync(new URL('../docs/可视化选题精选.md',import.meta.url),'utf8');
const defaultFolder=localJson('folder',undefined);
const numericFields=new Set(['同组样本量','同组百分位','播放量','点赞量','收藏量','评论量','分享量']);
const id=value=>{
  if(!/^[a-zA-Z0-9]+$/.test(value||'')) throw Error('unverified_id');
  return value;
};
export function parseToken(value,kind){
  if(!value) return;
  const trimmed=value.trim();
  if(/^[a-zA-Z0-9]+$/.test(trimmed)) return trimmed;
  if(!trimmed.startsWith(origin+'/')) throw Error('unverified_id');
  const m=trimmed.slice(origin.length).match(new RegExp('^/'+kind+'/([a-zA-Z0-9]+)(?:[?#].*)?$'));
  if(m) return m[1];
  throw Error('unverified_id');
}
function fields(names){
  return names.map(name=>{
    if(name==='使用状态') return {name,type:'select',multiple:false,
      options:['待使用','已使用','待核实','已停用'].map(opt=>({name:opt}))};
    if(numericFields.has(name)) return {name,type:'number'};
    return {name,type:'text'};
  });
}
function hasExpectedFields(expected,actual){
  return expected.every(exp=>{
    const found=actual.find(f=>f.name===exp.name && f.type===exp.type);
    if(!found) return false;
    if(exp.type==='select' && Array.isArray(found.options)){
      return exp.options.every(o=>found.options.some(a=>a.name===o.name));
    }
    return true;
  });
}
function emptyParagraphId(content=''){
  const body=content.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi,'').replace(/<p\b[^>]*>\s*<\/p>/gi,'').trim();
  if(body) return null;
  const match=content.match(/<title\b[^>]*>[\s\S]*?<\/title>\s*<p\b[^>]*\bid="([a-zA-Z0-9]+)"[^>]*>\s*<\/p>\s*$/i);
  return match?.[1];
}
export async function provision({
  baseApi=feishuBase,create=createDigest,readDoc=fetchDigest,writeDoc=updateDigest,
  config=libraryConfig()||{tables:{}},save
}){
  config.tables||={};
  const folder=config.folder??defaultFolder;
  if(config.folder!==undefined && !/^[a-zA-Z0-9]+$/.test(config.folder)) throw Error('folder_mismatch');
  const entries=Object.entries(schema);
  if(!config.base){
    const [firstName,firstCols]=entries[0];
    const created=await baseApi.createBase(id(folder),'DR.WU 达尔肤｜科传研究与创意库',firstName,fields(firstCols));
    config.base=id(created.base_token||created.app_token);
    save(config);
  }
  const actual=await baseApi.getBase(id(config.base));
  if(actual?.base_token!==config.base) throw Error('base_mismatch');
  const tables=await baseApi.listTables(config.base);
  for(const [name,columns] of entries){
    let table=tables.find(t=>t.name===name);
    const existingId=table?.id||table?.table_id;
    if(config.tables[name] && config.tables[name]!==existingId) throw Error('table_mismatch');
    if(!table){
      table=await baseApi.createTable(config.base,{name,fields:fields(columns)});
    }
    const tableId=id(table.id||table.table_id);
    const check=await baseApi.listFields(config.base,tableId);
    if(!hasExpectedFields(fields(columns),check)) throw Error('field_mismatch');
    config.tables[name]=tableId;
    save(config);
  }
  const tableUrl=origin+'/base/'+config.base+'?table='+config.tables['可视化灵感库'];
  const digestBody='[查看待使用创意与研究来源]('+tableUrl+')\n\n'+intro;
  if(!config.digest){
    const d=await create(id(folder),digestBody);
    const token=d.document?.document_id||d.document_id||d.doc_id||d.document?.id||
      (d.url||d.document?.url||'').match(/\/docx\/([A-Za-z0-9]+)/)?.[1];
    config.digest=id(token);
    save(config);
  }
  const doc=await readDoc(id(config.digest));
  if(doc?.document_id!==config.digest) throw Error('digest_mismatch');
  const emptyBlock=emptyParagraphId(doc.content);
  if(emptyBlock!==null){
    await writeDoc(config.digest,digestBody,{blockId:emptyBlock||undefined});
  }
  return [tableUrl,origin+'/docx/'+config.digest];
}
function cliArgs(argv){
  const args={};
  for(let i=0;i<argv.length;i++){
    const k=argv[i];
    if(k==='--base' && argv[i+1]) args.base=argv[++i];
    else if(k==='--digest' && argv[i+1]) args.digest=argv[++i];
    else if(k==='--folder' && argv[i+1]) args.folder=argv[++i];
    else if(k==='--base-url' && argv[i+1]) args.baseUrl=argv[++i];
    else if(k==='--digest-url' && argv[i+1]) args.digestUrl=argv[++i];
  }
  return args;
}
if(pathToFileURL(process.argv[1]).href===import.meta.url){
  const path=join(home,'library.json');
  try{
    if(!process.env.DW_APP) throw Error('app_required');
    await owner(process.env.DW_APP);
    const opts=cliArgs(process.argv.slice(2));
    const current=libraryConfig()||{tables:{}};
    if(opts.folder) current.folder=id(opts.folder);
    if(opts.base||process.env.DW_LIBRARY_BASE) current.base=parseToken(opts.base||process.env.DW_LIBRARY_BASE,'base');
    if(opts.digest||process.env.DW_LIBRARY_DIGEST) current.digest=parseToken(opts.digest||process.env.DW_LIBRARY_DIGEST,'docx');
    if(opts.baseUrl) current.baseUrl=opts.baseUrl;
    if(opts.digestUrl) current.digestUrl=opts.digestUrl;
    const urls=await provision({config:current,save:config=>{
      writeFileSync(path+'.tmp',JSON.stringify(config,null,2),{mode:0o600});
      renameSync(path+'.tmp',path);
    }});
    console.log(urls.join('\n'));
  }catch(e){
    console.error(/^[a-z_]+$/.test(e.message)?e.message:'library_setup_failed');
    process.exitCode=1;
  }
}
