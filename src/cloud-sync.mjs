import {pushNative} from './workbench.mjs';
import {wikiLink} from './wiki.mjs';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {home} from './bridge.mjs';
import {origin} from './config.mjs';
import {libraryConfig} from './library.mjs';
import {feishuBase} from './bridge.mjs';
import {createNamedDoc,overwriteNamedDoc,fetchDigest,updateDigest} from './bridge.mjs';
import {miaodaConfig,uploadFile,createWork} from './miaoda.mjs';
import {buildCatalogHtml,buildOverviewMarkdown,hashLibraryData,loadLibraryData} from './cloud-library.mjs';

const stateFile=join(home,'cloud-library-sync.json');

const specs=[
  {
    name:'教材与指南索引',
    key:'资料编号',
    pick:data=>data.books,
    fields:[
      ['资料编号','text'],['标题','text'],['类别','text'],['版本','text'],['作者或主编','text'],
      ['出版社','text'],['出版年','text'],['学科领域','text'],['所属系列','text'],['正文状态','text'],
      ['正文段数','number'],['正文字数','number'],['采集状态','text'],['原始入口','text'],
      ['全文链接','text'],['来源清单链接','text'],['备注','text']
    ]
  },
  {
    name:'开放论文索引',
    key:'资料编号',
    pick:data=>data.papers,
    fields:[
      ['资料编号','text'],['资料类型','text'],['标题','text'],['作者','text'],['年份','text'],
      ['DOI','text'],['原文链接','text'],['图注数','number'],['索引分段数','number'],
      ['是否综述','text'],['许可','text']
    ]
  },
  {
    name:'开放教材章节索引',
    key:'资料编号',
    pick:data=>data.chapters,
    fields:[
      ['资料编号','text'],['资料类型','text'],['标题','text'],['作者','text'],['年份','text'],
      ['DOI','text'],['原文链接','text'],['图注数','number'],['索引分段数','number'],
      ['是否综述','text'],['许可','text']
    ]
  },
  {
    name:'科学图库索引',
    key:'图库编号',
    pick:data=>data.figures,
    fields:[
      ['图库编号','text'],['论文编号','text'],['图号','text'],['论文标题','text'],['年份','text'],
      ['类型','text'],['图注','text'],['原图页','text'],['原图直链','text'],['许可','text'],
      ['图片文件','text']
    ]
  }
];

function textValue(value){
  if(Array.isArray(value))return value.map(textValue).join('');
  if(value&&typeof value==='object')return textValue(value.text??value.name??value.value??'');
  return String(value??'');
}

function cellValue(value,type){
  if(type==='number')return Number(value)||0;
  return textValue(value).trim();
}

function cleanRow(row,spec,{forCreate=false}={}){
  const out={};
  for(const [name,type] of spec.fields){
    const value=cellValue(row[name],type);
    if(forCreate&&value==='')continue;
    out[name]=value===''&&!forCreate?null:value;
  }
  return out;
}

function readState(file=stateFile){
  try{
    const value=JSON.parse(readFileSync(file,'utf8'));
    return value&&typeof value==='object'?value:{version:1,tables:{}};
  }catch{return {version:1,tables:{}};}
}

function writeState(state,file=stateFile){
  mkdirSync(dirname(file),{recursive:true});
  const tmp=file+'.tmp';
  writeFileSync(tmp,JSON.stringify(state,null,2),{mode:0o600});
  renameSync(tmp,file);
}

async function listAll(api,base,table){
  const out=[];
  for(let offset=0;;){
    const page=await api.listRecords(base,table,{limit:100,offset});
    out.push(...(page.items||[]));
    if(!page.has_more)return out;
    const next=Number.isInteger(page.next_offset)?page.next_offset:offset+(page.items?.length||0);
    if(next<=offset)throw Error('cloud_library_pagination');
    offset=next;
  }
}

function chunks(items,size=200,maxChars=14000){
  const out=[];
  let batch=[],chars=2;
  for(const item of items){
    const length=JSON.stringify(item).length+1;
    if(batch.length&&(batch.length>=size||chars+length>maxChars)){
      out.push(batch);
      batch=[];chars=2;
    }
    batch.push(item);chars+=length;
  }
  if(batch.length)out.push(batch);
  return out;
}

export async function syncRows(api,base,table,rows,spec,{existing=null}={}){
  const firstPass=existing||await listAll(api,base,table);
  const byKey=new Map();
  for(const rec of firstPass){
    const key=cellValue(rec.fields?.[spec.key],'text');
    if(key&&!byKey.has(key))byKey.set(key,rec);
  }
  const creates=[],updates=[];
  for(const row of rows){
    const key=cellValue(row[spec.key],'text');
    if(!key)continue;
    const rec=byKey.get(key);
    const clean=cleanRow(row,spec);
    if(!rec){
      creates.push(cleanRow(row,spec,{forCreate:true}));
      continue;
    }
    const changed={};
    for(const [name,type] of spec.fields){
      const wanted=clean[name];
      const actual=cellValue(rec.fields?.[name],type);
      if(type==='number'){
        if((Number(wanted)||0)!==(Number(actual)||0))changed[name]=wanted;
      }else if(String(wanted??'')!==String(actual)){
        changed[name]=wanted;
      }
    }
    if(Object.keys(changed).length)updates.push([rec.record_id,changed]);
  }
  for(const batch of chunks(creates))await api.batchCreateRecords(base,table,batch);
  for(const batch of chunks(updates))await api.batchUpdateRecords(base,table,batch);
  return {created:creates.length,updated:updates.length,unchanged:rows.length-creates.length-updates.length};
}

function tableId(table){
  return table?.id||table?.table_id||table?.table?.id||table?.table?.table_id||'';
}

async function ensureTable(api,base,spec,state,tables){
  let found=tables.find(x=>x.name===spec.name||x.id===state.tables?.[spec.name]?.id);
  if(!found){
    const fields=spec.fields.map(([name,type])=>({name,type}));
    const created=await api.createTable(base,{name:spec.name,fields});
    const id=tableId(created);
    if(id)found={id,name:spec.name};
    else{
      const after=await api.listTables(base);
      found=after.find(x=>x.name===spec.name);
    }
  }
  if(!found?.id)throw Error('cloud_library_table_missing:'+spec.name);
  state.tables[spec.name]={id:found.id,name:spec.name};
  return found.id;
}

function fingerprint(value){
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
}

function digestLine(data,{updatedAt,links,miaodaUrl}){
  const stats=data.stats;
  return [
    '科学资料库｜更新 '+updatedAt.replace('T',' ').slice(0,16)+' UTC',
    `教材与指南 ${stats.books} 项（已有正文 ${stats.booksWithText}，待补正文 ${stats.booksMissingText}）`,
    `论文 ${stats.papers} 篇（含 PMC 候选 ${stats.candidates||0} 篇，引用前请核对原文）`,
    `开放教材章节 ${stats.chapters} 节`,
    `科学图库 ${stats.figures} 条`,
    ...links.map(x=>x.name+' '+x.url),
    ...(miaodaUrl?['妙搭可搜索页 '+miaodaUrl]:[])
  ].join(' · ');
}

function markedBlock(document){
  for(const match of String(document?.content||'').matchAll(/<p id="([a-zA-Z0-9_-]+)">([\s\S]*?)<\/p>/g)){
    if(match[2].replace(/<[^>]+>/g,'').trim().startsWith('科学资料库｜'))return match[1];
  }
  return '';
}

async function upsertDigestOverview(cfg,line,fetcher=fetchDigest,updater=updateDigest){
  const document=await fetcher(cfg.digest);
  const blockId=markedBlock(document);
  if(blockId){
    await updater(cfg.digest,line,{blockId});
    return {id:cfg.digest,blockId,mode:'digest-existing'};
  }
  await updater(cfg.digest,line);
  const after=await fetcher(cfg.digest);
  const created=markedBlock(after);
  if(!created)throw Error('digest_overview_missing');
  return {id:cfg.digest,blockId:created,mode:'digest-appended'};
}

export async function syncCloudLibrary(options={}){
  const api=options.api||feishuBase;
  const statePath=options.stateFile||stateFile;
  const state=options.state||readState(statePath);
  state.version=1;
  state.tables=state.tables||{};
  const cfg=options.libraryConfig||libraryConfig();
  if(!cfg?.base)throw Error('library_config');
  const data=options.data||loadLibraryData();
  // Miaoda publishes a complete revision. A missing local database or image
  // directory must not silently publish a smaller replacement catalog.
  for(const spec of specs){
    const prior=state.tables[spec.name]?.count;
    if(prior>spec.pick(data).length&&!options.allowShrink)throw Error('cloud_library_incomplete:'+spec.name);
  }
  const dataHash=options.dataHash||hashLibraryData(data);
  const now=options.now||new Date().toISOString();
  const tables=options.overviewOnly?[]:await api.listTables(cfg.base);
  const report={base:cfg.base,tables:{},doc:null,miaoda:null};
  if(state.miaoda?.htmlUrl&&state.miaoda?.appUrl){
    try{state.miaoda.htmlUrl=new URL(state.miaoda.htmlUrl,state.miaoda.appUrl).href}catch{}
  }

  for(const spec of specs){
    const rows=spec.pick(data);
    const tableHash=fingerprint(rows);
    if(options.overviewOnly){
      if(!state.tables[spec.name]?.id||state.tables[spec.name]?.hash!==tableHash)throw Error('sync_catalog_first');
      continue;
    }
    const table=await ensureTable(api,cfg.base,spec,state,tables);
    const result=await syncRows(api,cfg.base,table,rows,spec);
    Object.assign(state.tables[spec.name],{id:table,name:spec.name,hash:tableHash,count:rows.length});
    state.updatedAt=now;
    writeState(state,statePath);
    report.tables[spec.name]={table,...result,count:rows.length,skipped:false};
  }

  const links=specs.map(spec=>({
    name:spec.name,
    url:`${origin}/base/${cfg.base}?table=${encodeURIComponent(state.tables[spec.name].id)}`
  }));
  const wiki=wikiLink();
  if(wiki)links.unshift({name:'科学专题 Wiki',url:wiki});

  if(!options.overviewOnly)try{
    const config=options.miaodaConfig?await options.miaodaConfig():await miaodaConfig();
    if(!config)throw Error('miaoda_unconfigured');
    let native;
    try{native=await pushNative(data,config)}
    catch(e){if(e.message!=='science_http_404'||state.native)throw e;}
    if(native){
      state.native={...native,appUrl:config.baseUrl};
      writeState(state,statePath);
      report.miaoda={...state.native,mode:'native'};
    }else if(state.miaoda?.hash===dataHash&&state.miaoda?.htmlUrl){
      report.legacy=true;
      report.miaoda={...state.miaoda,skipped:true};
    }else{
      if(state.miaoda?.workId)throw Error('science_upgrade_required');
      const html=buildCatalogHtml(data,{updatedAt:now,tableLinks:links});
      const uploaded=options.uploadFile
        ?await options.uploadFile(Buffer.from(html),'drwu-science-library-'+dataHash.slice(0,12)+'.html','text/html',config)
        :await uploadFile(Buffer.from(html),'drwu-science-library-'+dataHash.slice(0,12)+'.html','text/html',config);
      const htmlUrl=new URL(uploaded.fileUrl,config.baseUrl).href;
      const payload={
        title:'DR.WU 科传科学资料库 · 可搜索版',
        type:'知识库目录',
        summary:`教材与指南 ${data.stats.books} 项 · 开放论文 ${data.stats.papers} 篇 · 开放教材 ${data.stats.chapters} 节 · 科学图库 ${data.stats.figures} 条`,
        htmlUrl,
        agentRunId:'cloud-library-'+dataHash,
        sourceType:'bot',
        createdAt:now
      };
      const work=options.createWork
        ?await options.createWork(payload,config)
        :await createWork(payload,config);
      if(!work.id)throw Error('miaoda_receipt');
      state.miaoda={hash:dataHash,workId:work.id||'',htmlUrl,appUrl:config.baseUrl,createdAt:now};
      writeState(state,statePath);
      report.miaoda={...state.miaoda,skipped:false};
    }
  }catch(error){
    report.miaoda={error:String(error?.message||error)};
  }

  const miaodaUrl=state.native?.appUrl||state.miaoda?.htmlUrl||'';
  const docHash=fingerprint({dataHash,links,miaodaUrl});
  try{
    if(state.doc?.hash===docHash&&state.doc?.id){
      report.doc={id:state.doc.id,url:state.doc.url||`${origin}/docx/${state.doc.id}`,skipped:true};
    }else if(state.doc?.mode?.startsWith('digest')&&cfg.digest){
      const line=digestLine(data,{updatedAt:now,links,miaodaUrl});
      const written=await upsertDigestOverview(cfg,line);
      state.doc={id:written.id,url:cfg.digestUrl||`${origin}/docx/${written.id}`,hash:docHash,updatedAt:now,mode:written.mode,blockId:written.blockId};
      writeState(state,statePath);
      report.doc={id:state.doc.id,url:state.doc.url,skipped:false,mode:written.mode};
    }else{
      const markdown=buildOverviewMarkdown(data,{
        updatedAt:now,tableLinks:links,miaodaUrl,
        docUrl:state.doc?.id?`${origin}/docx/${state.doc.id}`:''
      });
      try{
        let id=state.doc?.id;
        if(id&&state.doc.mode==='document'&&id!==cfg.digest)await overwriteNamedDoc(id,markdown);
        else if(id)throw Error('unknown_doc');
        else id=await createNamedDoc('DR.WU 科传科学资料库 · 云端总览',markdown);
        state.doc={id,url:`${origin}/docx/${id}`,hash:docHash,updatedAt:now,mode:'document'};
        writeState(state,statePath);
        report.doc={id,url:state.doc.url,skipped:false,mode:'document'};
      }catch(error){
        if(state.doc?.id||!cfg.digest||error.message!=='feishu_quota')throw error;
        const line=digestLine(data,{updatedAt:now,links,miaodaUrl});
        const written=await upsertDigestOverview(cfg,line);
        state.doc={id:written.id,url:cfg.digestUrl||`${origin}/docx/${written.id}`,hash:docHash,updatedAt:now,mode:written.mode,blockId:written.blockId};
        writeState(state,statePath);
        report.doc={id:state.doc.id,url:state.doc.url,skipped:false,mode:written.mode};
      }
    }
  }catch(error){
    report.doc={error:String(error?.message||error)};
  }

  report.updatedAt=now;
  report.dataHash=dataHash;
  report.stats=data.stats;
  report.stateFile=statePath;
  return report;
}

export {stateFile};
