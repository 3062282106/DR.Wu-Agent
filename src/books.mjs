import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {home,readBookSheet} from './bridge.mjs';
import {localJson,origin} from './config.mjs';

const digest=s=>createHash('sha256').update(s).digest('hex');
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim();
const fields=['category','title','edition','author','publisher','year','series','note'];
const headers=['序号','类别','教材名称','版本','作者/主编','出版社','年份','所属系列/方向','备注'];
const clean=v=>{
 if(v==null)return '';
 if(typeof v!=='string'&&typeof v!=='number')throw Error('books_cell');
 return String(v).trim();
};
function ensure(condition,reason='books_incomplete'){if(!condition)throw Error(reason)}
function readPage(data,revision,first,last){
 const r=data.ranges?.[0];
 ensure(data.revision===revision&&!data.has_more&&r&&!r.truncated&&r.actual_range==='A'+first+':I'+last);
 ensure(r.col_indices.join('')==='ABCDEFGHI'&&r.cells.length===last-first+1);
 return r.cells.map((cells,i)=>{
  ensure(r.row_indices[i]===first+i&&cells.length===9);
  return cells.map(c=>clean(c?.value));
 });
}
export async function readCatalog(cfg,info,read=readBookSheet){
 const {revision,sheets}=info;
 ensure(Number.isInteger(revision)&&info.token===cfg.token&&Object.keys(cfg.sheets).length);
 const rows=[],counts=[];
 for(const [id,name] of Object.entries(cfg.sheets)){
  const sheet=sheets.find(s=>s.sheet_id===id);
  ensure(sheet&&!sheet.is_hidden&&sheet.row_count>=3&&sheet.sheet_name===name,'books_sheet_changed');
  const cells=[];
  for(let start=1;start<=sheet.row_count;start+=200){
   const end=Math.min(start+199,sheet.row_count);
   const page=await read(cfg.token,id,'A'+start+':I'+end);
   cells.push(...readPage(page,revision,start,end));
  }
  ensure(headers.every((v,j)=>cells[2][j]===v),'books_header');
  const expected=Number(cells[1][0].match(/共\s*(\d+)\s*条/)?.[1])||null;
  const before=rows.length;
  for(let i=3;i<cells.length;i++){
   if(!cells[i].some(Boolean))continue;
   ensure(cells[i][2],'books_missing_title');
   const item=Object.fromEntries(fields.map((key,j)=>[key,cells[i][j+1]]));
   rows.push({...item,sheet:id,subject:name,row:i+1});
  }
  counts.push({name,expected,actual:rows.length-before});
 }
 ensure(rows.length>0);
 return {revision,rows,counts};
}

// A source row can move. A passage is bound to one bibliographic identity, never a row number.
export function consolidate(rows){
 const entries=new Map();
 for(const row of rows){
  const id='BK-'+digest(JSON.stringify([row.title,row.edition,row.author,row.publisher,row.year].map(norm))).slice(0,16);
  if(!entries.has(id)){
   const {title,edition,author,publisher,year}=row;
   entries.set(id,{id,title,edition,author,publisher,year,locations:[],kind:'书目'});
  }
  const e=entries.get(id);
  const {sheet,subject,category,series,note}=row;
  e.locations.push({sheet,subject,row:row.row,category,series,note});
  if(/共识|指南|标准/.test(category))e.kind='指南或共识';
  if(/章节条目|取书中/.test(note))e.kind='章节';
 }
 const list=[...entries.values()];
 for(const e of list){
  if(e.kind!=='章节')continue;
  const parents=list.filter(x=>x.kind==='书目'&&norm(e.title).startsWith(norm(x.title))&&
   (!e.edition||!x.edition||e.edition===x.edition)&&(!e.publisher||!x.publisher||e.publisher===x.publisher));
  if(parents.length===1)e.parentCandidate=parents[0].id;
 }
 return list;
}

function diff(old,rows){
 const remaining=[...old];
 const signature=r=>JSON.stringify([r.sheet,...fields.map(k=>r[k])]);
 const unmatched=rows.filter(r=>{
  const i=remaining.findIndex(x=>signature(x)===signature(r));
  if(i<0)return true;
  remaining.splice(i,1);return false;
 });
 const changes=[];
 for(const r of unmatched){
  const matches=remaining.filter(x=>x.sheet===r.sheet&&norm(x.title)===norm(r.title));
  const prior=matches.length===1?matches[0]:matches.find(x=>x.publisher===r.publisher&&x.author===r.author);
  if(prior)remaining.splice(remaining.indexOf(prior),1);
  changes.push({type:prior?'修改':'新增',title:r.title,subject:r.subject,row:r.row,
   ...(prior?{fields:fields.filter(k=>prior[k]!==r[k])}:{})});
 }
 return changes.concat(remaining.map(r=>({type:'移出',title:r.title,subject:r.subject,row:r.row})));
}

// FTS5 tokens for Chinese and Latin text. Query strings are never interpreted as SQL or FTS operators.
const tokens=s=>norm(s).match(/[\p{Script=Han}]|[[\p{L}\p{N}]--\p{Script=Han}]+/gv)||[];
const words=s=>tokens(s).join(' ');
const match=s=>norm(s).split(/\s+/).map(words).filter(Boolean).slice(0,10).map(w=>'"'+w+'"').join(' AND ');
export function passageHash(p){
 const fields=[p.book,p.chapter,p.page,p.text,p.related||[]];
 if(p.sourceUrl)fields.push(p.sourceUrl);
 return digest(JSON.stringify(fields));
}
export function openBooks(cfg,{file=join(home,'books.sqlite'),read=readBookSheet,now=Date.now}={}){
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS snapshots(rev INTEGER PRIMARY KEY,stamp INTEGER,data TEXT);
 CREATE TABLE IF NOT EXISTS editions(id TEXT PRIMARY KEY,item TEXT);
 CREATE VIRTUAL TABLE IF NOT EXISTS library USING fts5(book UNINDEXED,locator UNINDEXED,title,metadata,body,raw UNINDEXED);
 CREATE TABLE IF NOT EXISTS links(book TEXT,locator TEXT,target TEXT,PRIMARY KEY(book,locator,target));
 CREATE INDEX IF NOT EXISTS target_book ON links(target);
 CREATE TABLE IF NOT EXISTS binding(token TEXT PRIMARY KEY);`);
 db.prepare('INSERT INTO binding SELECT ? WHERE NOT EXISTS (SELECT 1 FROM binding)').run(cfg.token);
 ensure(db.prepare('SELECT token FROM binding').get().token===cfg.token,'books_wrong_source');
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result}
  catch(e){db.exec('ROLLBACK');throw e}
 }
 const latest=()=>db.prepare('SELECT rev FROM snapshots ORDER BY rev DESC LIMIT 1').get()?.rev;
 const snapshot=(rev=latest())=>{
  if(rev==null)return;
  const row=db.prepare('SELECT * FROM snapshots WHERE rev=?').get(rev);
  if(row)return {...JSON.parse(row.data),stamp:row.stamp};
 };
 const add=db.prepare('INSERT INTO library(book,locator,title,metadata,body,raw) VALUES(?,?,?,?,?,?)');
 function update(data){
  const entries=consolidate(data.rows);
  return atomic(()=>{
   const old=snapshot();
   if(old&&old.revision>=data.revision)return old;
   const changes=diff(old?.rows||[],data.rows);
   db.prepare('INSERT INTO snapshots VALUES(?,?,?)').run(data.revision,now(),JSON.stringify({...data,changes}));
   db.exec("DELETE FROM library WHERE locator='';DELETE FROM editions");
   const insert=db.prepare('INSERT INTO editions VALUES(?,?)');
   for(const e of entries){
    insert.run(e.id,JSON.stringify(e));
    const meta=[e.edition,e.author,e.publisher,e.year,...e.locations.flatMap(l=>[l.subject,l.category,l.series,l.note])];
    add.run(e.id,'',words(e.title),words(meta.join(' ')),'','');
   }
   return snapshot();
  });
 }
 let pending,checked=-Infinity;
 async function sync(force=false){
  if(pending)return pending;
  if(!force&&now()-checked<300000&&latest()!=null)return snapshot();
  checked=-Infinity;
  pending=(async()=>{
   const info=await read(cfg.token);
   ensure(info.token===cfg.token&&Number.isInteger(info.revision)&&info.revision>=(latest()??0));
   const result=info.revision===latest()?snapshot():update(await readCatalog(cfg,info,read));
   checked=now();return result;
  })().finally(()=>{pending=undefined});
  return pending;
 }
 function edition(id){
  const row=db.prepare('SELECT item FROM editions WHERE id=?').get(id);
  return row&&JSON.parse(row.item);
 }
 function replaceLinks(book,locator,related){
  ensure(edition(book)&&Array.isArray(related)&&related.length<=12&&related.every(id=>typeof id==='string'&&id!==book&&
   (edition(id)||/^PMID:[1-9]\d{0,8}$|^DOI:10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,160}$/i.test(id))),'books_relation');
  db.prepare('DELETE FROM links WHERE book=? AND locator=?').run(book,locator);
  for(const target of new Set(related))db.prepare('INSERT INTO links VALUES(?,?,?)').run(book,locator,target);
 }
 function link(entries){
  ensure(Array.isArray(entries)&&entries.length,'books_empty');
  atomic(()=>{
   for(const {book,related} of entries)replaceLinks(book,'',related);
  });
 }
 function importPassages(passages,{replaceSource=false}={}){
  ensure(Array.isArray(passages)&&passages.length,'books_empty');
  return atomic(()=>{
   if(replaceSource){
    const {book,sourceUrl}=passages[0];
    ensure(sourceUrl&&passages.every(p=>p.book===book&&p.sourceUrl===sourceUrl),'books_source');
    for(const row of db.prepare("SELECT locator,raw FROM library WHERE book=? AND locator<>''").all(book)){
     const old=JSON.parse(row.raw);
     if(old.sourceUrl!==sourceUrl)continue;
     ensure(!old.verified,'books_review_changed');
     db.prepare('DELETE FROM links WHERE book=? AND locator=?').run(book,row.locator);
     db.prepare('DELETE FROM library WHERE book=? AND locator=?').run(book,row.locator);
    }
   }
   const seen=new Set();
   for(const p of passages){
    const entry=edition(p.book);
    ensure(entry&&p.teamApproved===true,'books_not_approved');
    ensure([p.chapter,p.page,p.text].every(s=>typeof s==='string'&&s.trim())&&p.text.length<=2400&&p.chapter.length<=200&&p.page.length<=80,'books_passage');
    const related=p.related||[];
    const key=JSON.stringify([p.chapter,p.page]);
    ensure(!seen.has(p.book+key),'books_duplicate_locator');
    seen.add(p.book+key);
    if(replaceSource)ensure(!db.prepare('SELECT 1 FROM library WHERE book=? AND locator=?').get(p.book,key),'books_locator_conflict');
    replaceLinks(p.book,key,related);
    const hash=passageHash(p);
    ensure(!p.verifiedHash||p.verifiedHash===hash,'books_review_changed');
    ensure(!p.sourceUrl||/^https?:\/\/[^\s]+$/i.test(p.sourceUrl),'books_source');
    const raw={chapter:p.chapter,page:p.page,text:p.text,related,sourceUrl:p.sourceUrl||'',verified:hash===p.verifiedHash,hash};
    db.prepare('DELETE FROM library WHERE book=? AND locator=?').run(p.book,key);
    add.run(p.book,key,words(entry.title),words([entry.edition,p.chapter,p.page,...related].join(' ')),words(p.text),JSON.stringify(raw));
   }
  });
 }
 function search(query,limit=5){
  const q=match(query.slice(0,160));
  if(!q)return [];
  const byId=/^BK-[a-f0-9]{16}$/.test(query);
  const hits=db.prepare(`SELECT l.book,l.raw,e.item FROM library l JOIN editions e ON e.id=l.book
    WHERE ${byId?'l.book=?':'library MATCH ?'} ORDER BY ${byId?'':'bm25(library,0,0,5,1,2,0),'}l.book,l.locator DESC LIMIT ?`)
    .all(byId?query:q,Math.min(60,2*limit));
  if(/^(PMID:|DOI:)/i.test(query)){
   const linked=db.prepare("SELECT DISTINCT book,item FROM links JOIN editions ON id=book WHERE target=? COLLATE NOCASE LIMIT 30").all(query);
   for(const row of linked)if(!hits.some(h=>h.book===row.book))hits.push(row);
  }
  const bodies=new Set(hits.filter(h=>h.raw).map(h=>h.book));
  const rev=latest();
  const hasBody=db.prepare("SELECT 1 FROM library WHERE book=? AND locator<>'' LIMIT 1");
  return hits.filter(h=>h.raw||!bodies.has(h.book)).slice(0,limit).map(({raw,item})=>{
   const e=JSON.parse(item),p=raw?JSON.parse(raw):null;
   const locations=e.locations.map(l=>({subject:l.subject,row:l.row,category:l.category,
    url:origin+'/sheets/'+cfg.token+'?sheet='+l.sheet+'&range=C'+l.row}));
   const parentTitle=e.parentCandidate&&edition(e.parentCandidate)?.title;
   const status=p?(p.verified?'已核实片段':'已有正文，未核实'):hasBody.get(e.id)?'已有正文，本次仅命中书目':'仅书目';
   const links=db.prepare(`SELECT target AS id FROM links WHERE book=? AND locator=''
    UNION SELECT book FROM links WHERE target=? LIMIT 12`).all(e.id,e.id);
   const chapterCandidates=db.prepare("SELECT id FROM editions WHERE json_extract(item,'$.parentCandidate')=? LIMIT 8").all(e.id).map(x=>x.id);
   const related=[...new Set([...(p?.related||[]),...links.map(x=>x.id)])].filter(id=>!id.startsWith('BK-')||edition(id));
   return {...e,locations,status,revision:rev,parentTitle,chapterCandidates,related,
    ...(p?{chapter:p.chapter,page:p.page,text:p.text,sourceUrl:p.sourceUrl}:{})};
  });
 }
 function stats(){
  const data=snapshot();
  if(!data)return;
  const count=sql=>db.prepare(sql).get().n;
  return {revision:data.revision,counts:data.counts,rows:data.rows.length,
   editions:count('SELECT count(*) n FROM editions'),
   chapters:count("SELECT count(*) n FROM editions WHERE json_extract(item,'$.kind')='章节'"),
   passages:count("SELECT count(*) n FROM library JOIN editions ON id=book WHERE locator<>''"),
   verified:count("SELECT count(*) n FROM library JOIN editions ON id=book WHERE locator<>'' AND json_extract(NULLIF(raw,''),'$.verified')=1")};
 }
 return {sync,stats,search,snapshot,edition,link,importPassages,close:()=>db.close()};
}
export const bookConfig=()=>localJson('books',null);


export function bookLine(b,link=true){
 const at=b.locations.map(l=>l.subject+'第'+l.row+'行').join('、');
 return [b.cite,b.title,b.edition||(b.kind==='书目'?'版次未列':''),b.publisher,b.year,b.chapter,b.page,b.status,
  b.parentTitle&&'所属书候选《'+b.parentTitle+'》待确认',at,'清单 r'+b.revision].filter(Boolean).join(' · ')+
  (link?'\n'+b.locations[0].url:'')+(link&&b.sourceUrl?(b.sourceUrl.endsWith('#'+b.id)?'\n授权 PDF · '+b.id:'\n原文 '+b.sourceUrl):'');
}

export async function bookCommand(text,books,admin,verify,progress){
 const refresh=/^(刷新教材库|同步教材清单)$/.test(text);
 const find=text.match(/^(?:查书目|\/书目)\s+(.{1,100})$/u);
 if(!refresh&&!find&&!/^(教材库状态|书目库状态|教材库有什么)[？?]?$/.test(text))return;
 if(refresh&&!admin)return '请由管理员私聊刷新教材库。';
 if(!books)return '教材库未接入。';
 progress?.stage('正在核对飞书教材清单版本');
 const prev=refresh?books.stats()?.revision:undefined;
 let data;
 try{data=await books.sync(refresh)}
 catch{return '暂时无法核对教材清单，未使用旧索引。请检查飞书授权、分表名称和表头。'}
 if(!await verify())throw Error('feishu_auth');
 if(find){
  const hits=books.search(find[1].trim(),6);
  return hits.length?'教材与指南索引（最多 6 条）\n'+hits.map(b=>bookLine(b)).join('\n\n'):'清单未命中，可以缩短关键词再查。';
 }
 const s=books.stats();
 const delta=prev===data.revision?'清单版本未变。':['新增','修改','移出'].map(k=>k+data.changes.filter(x=>x.type===k).length).join('，');
 return ['教材与指南索引 r'+s.revision+' · '+s.rows+' 条记录，合并后 '+s.editions+' 项，含 '+s.chapters+' 个章节条目。',
  '已收录 '+s.passages+' 段正文，其中 '+s.verified+' 段经人工核实。',
  ...s.counts.map(c=>c.name+' '+c.actual+' 条'+(c.expected!=null&&c.expected!==c.actual?'（表头写 '+c.expected+' 条）':'')),
  refresh?delta:'输入「查书目 药剂学」可查看版本和飞书原行。'].join('\n');
}
