import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {openIndex,passageCounts} from './pmc-index.mjs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {home} from './bridge.mjs';
import {bookConfig} from './books.mjs';
import {origin as projectOrigin} from './config.mjs';

const rootDir=fileURLToPath(new URL('..',import.meta.url));
const text=(v,max=4000)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,max);
const listText=(v,max=400)=>[...new Set((Array.isArray(v)?v:[]).map(x=>text(x,120)).filter(Boolean))].join('、').slice(0,max);
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,16);
const acquisitionStatus={
  ingested:'已入库',needs_pdf:'待补PDF',metadata_mismatch:'书目信息待核对',access_blocked:'访问受限',
  needs_institution:'需机构访问',needs_permission:'需授权',needs_fulltext_review:'正文待复核'
};

export function bookRecords(db,sources=[],{sheetBase=''}={}){
  const byId=new Map((sources||[]).map(x=>[x.id,x]));
  const counts=new Map();
  for(const row of db.prepare('SELECT book,count(*) n,coalesce(sum(length(body)),0) chars FROM library GROUP BY book').all()){
    counts.set(row.book,{n:Number(row.n)||0,chars:Number(row.chars)||0});
  }
  const out=[];
  for(const row of db.prepare('SELECT id,item FROM editions').all()){
    let meta={};try{meta=JSON.parse(row.item)}catch{continue}
    const count=counts.get(row.id)||{n:0,chars:0};
    const first=(meta.locations||[])[0]||{};
    const src=byId.get(row.id)||{};
    const loc=first.sheet&&first.row?sheetBase?`${sheetBase}?sheet=${first.sheet}&range=C${first.row}`:'':'';
    const url=text(src.officialPage||src.fullTextUrl||src.rightsEvidenceUrl||'',500);
    const pdf=text(src.fullTextUrl||'',500);
    const note=[first.note,loc].filter(Boolean).join(' · ');
    out.push({
      资料编号:text(meta.id||row.id,80),
      标题:text(meta.title,500),
      类别:text(first.category||meta.kind,120),
      版本:text(meta.edition,120),
      作者或主编:text(meta.author,240),
      出版社:text(meta.publisher,160),
      出版年:text(meta.year,24),
      学科领域:listText((meta.locations||[]).map(x=>x.subject),160),
      所属系列:listText((meta.locations||[]).map(x=>x.series),240),
      正文状态:count.chars>0?'已有正文':'仅书目',
      正文段数:count.chars>0?count.n:0,
      正文字数:count.chars,
      采集状态:acquisitionStatus[src.status]||text(src.status||'待核对',80),
      原始入口:url,
      全文链接:pdf,
      来源清单链接:loc,
      备注:text(note,500)
    });
  }
  return out.sort((a,b)=>a.资料编号.localeCompare(b.资料编号));
}

export function openRecords(db){
  const out=[];
  for(const row of db.prepare('SELECT meta FROM docs').all()){
    let meta={};try{meta=JSON.parse(row.meta)}catch{continue}
    const count=Number(meta.count)||0;
    const isPaper=meta.kind==='开放论文';
    out.push({
      资料编号:text(meta.id,80),
      资料类型:text(meta.kind||'开放资料',80),
      标题:text(meta.title,600),
      作者:text(meta.authors,500),
      年份:text(meta.year,24),
      DOI:text(meta.doi,160),
      原文链接:text(meta.url,500),
      图注数:Number(meta.figureCount)||0,
      索引分段数:count,
      是否综述:isPaper?(meta.review?'是':'否'):'',
      许可:text(meta.license,240)
    });
  }
  return out.sort((a,b)=>(Number(b.年份)||0)-(Number(a.年份)||0)||a.标题.localeCompare(b.标题));
}

export function appendPmcRecords(papers,file){
  if(!existsSync(file))return papers;
  const ids=new Set(papers.map(p=>p.资料编号));
  const dois=new Set(papers.map(p=>p.DOI?.trim().toLowerCase()).filter(Boolean));
  const db=new DatabaseSync(file,{readOnly:true}),idx=openIndex(file);
  try{
    const meta=new Map((idx?.prepare('SELECT * FROM info').all()||[]).map(r=>[r.id,r]));
    const counts=new Map(passageCounts(db).map(r=>[r.pmcid,r]));
    for(const a of db.prepare('SELECT pmcid,title,doi,year,licenseUrl FROM articles ORDER BY pmcid').all()){
      const id=a.pmcid,doi=a.doi?.trim().toLowerCase(),n=counts.get(id);
      if(!/^PMC\d+$/.test(id)||ids.has(id)||(doi&&dois.has(doi))||!n)continue;
      ids.add(id);if(doi)dois.add(doi);
      const m=meta.get(id);
      const url=m?.license||a.licenseUrl||'';
      // Older imports retained structured abstract section names such as "Results".
      const body=n.lastBody!=null&&n.lastBody>=(m?.abstractEnd||0);
      papers.push({
        资料编号:id,资料类型:body?'PMC 候选论文':n.ocr?'PMC 历史 OCR · 待核对':'PMC 仅摘要',
        标题:text(a.title,600),作者:text(m?.authors,500),年份:text(a.year,24),DOI:text(a.doi,160),
        原文链接:'https://pmc.ncbi.nlm.nih.gov/articles/'+id+'/',图注数:m?.figures||0,
        索引分段数:n.segments,是否综述:m?.review?'是':'待核对',
        许可:/^https?:\/\/creativecommons\.org\//i.test(url)?text(url,240):'待核对'
      });
    }
    return papers.sort((a,b)=>(Number(b.年份)||0)-(Number(a.年份)||0)||a.标题.localeCompare(b.标题));
  }finally{db.close();idx?.close()}
}

export function figureRecords(index,foundationDb,hosted={}){
  const years=new Map();
  try{for(const row of foundationDb.prepare('SELECT id,meta FROM docs').all()){const m=JSON.parse(row.meta);years.set(row.id,text(m.year,24));}}catch{}
  const seen=new Set(),out=[];
  for(const f of index){
    const key=text(String(f.name||'').replace(/\.(?:jpe?g|png|webp)$/i,''),180);
    if(!key||seen.has(key))continue;seen.add(key);
    const figNo=text(f.label||key.split('-').pop(),60);
    const localName=text(f.name,180);
    const hostedUrl=text(hosted?.[localName]?.url,500);
    out.push({
      图库编号:key,
      论文编号:text(f.id,40),
      图号:figNo,
      论文标题:text(f.title,500),
      年份:years.get(f.id)||text(f.year,24),
      类型:text(f.type||'未分类',80),
      图注:text(f.caption,1000),
      原图页:text(f.figure,500),
      原图直链:hostedUrl||text(f.src,500),
      许可:text(f.license,240),
      图片文件:localName
    });
  }
  return out.sort((a,b)=>a.论文编号.localeCompare(b.论文编号)||a.图号.localeCompare(b.图号));
}

export function loadLibraryData({homeDir=home,root=rootDir,sourceOrigin=projectOrigin}={}){
  const booksDb=new DatabaseSync(join(homeDir,'books.sqlite'),{readOnly:true});
  const foundationDb=new DatabaseSync(join(homeDir,'foundation.sqlite'),{readOnly:true});
  try{
    let sources=[];
    try{sources=JSON.parse(readFileSync(join(root,'local','acquisition','sources.json'),'utf8'))}catch{}
    let figureIndex=[];
    try{figureIndex=JSON.parse(readFileSync(join(root,'output','science-images','index.json'),'utf8'))}catch{}
    let hostedImages={};
    try{
      const value=JSON.parse(readFileSync(join(root,'output','science-images','miaoda-urls.json'),'utf8'));
      if(value?.version===1&&value.items&&typeof value.items==='object')hostedImages=value.items;
    }catch{}
    const cfg=bookConfig();
    const sheetBase=cfg?.token?`${sourceOrigin}/sheets/${cfg.token}`:'';
    const books=bookRecords(booksDb,sources,{sheetBase});
    const open=openRecords(foundationDb);
    const figures=figureRecords(Array.isArray(figureIndex)?figureIndex:[],foundationDb,hostedImages);
    const papers=appendPmcRecords(open.filter(x=>x.资料类型==='开放论文'),join(root,'local','pmc-library.sqlite'));
    const chapters=open.filter(x=>x.资料类型==='开放教材章节');
    const fullTextBooks=books.filter(x=>x.正文状态==='已有正文');
    const stats={
      books:books.length,booksWithText:fullTextBooks.length,booksMissingText:books.length-fullTextBooks.length,
      papers:papers.length,reviews:papers.filter(x=>x.是否综述==='是').length,chapters:chapters.length,
      candidates:papers.filter(x=>x.资料类型!=='开放论文').length,
      figures:figures.length,segments:[...papers,...chapters].reduce((n,x)=>n+x.索引分段数,0),
      bookCharacters:books.reduce((n,x)=>n+x.正文字数,0)
    };
    return {books,papers,chapters,figures,stats,generatedFor:'DR.WU 科传'};
  }finally{booksDb.close();foundationDb.close();}
}

export function hashLibraryData(data){
  return createHash('sha256').update(JSON.stringify({books:data.books,papers:data.papers,chapters:data.chapters,figures:data.figures,stats:data.stats})).digest('hex');
}

function jsonForScript(value){
  return JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
}

export function buildCatalogHtml(data,{updatedAt='',tableLinks=[],sourceOrigin=projectOrigin}={}){
  const payload={books:data.books,papers:data.papers,chapters:data.chapters,figures:data.figures,stats:data.stats,tableLinks};
  const meta={updatedAt,sourceOrigin};
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DR.WU 科传科学资料库</title>
<style>
:root{--ink:#173331;--muted:#627c78;--line:#d9e5e2;--soft:#f2f7f6;--accent:#0f766e;--paper:#fff}
*{box-sizing:border-box}body{margin:0;background:#edf4f2;color:var(--ink);font:15px/1.6 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:1180px;margin:0 auto;padding:18px 18px 50px}header{border-bottom:1px solid var(--line);padding-bottom:14px;margin-bottom:16px}
h1{font-size:clamp(22px,3vw,32px);margin:8px 0 4px;letter-spacing:.01em}small,.muted{color:var(--muted)}
.top{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}.brand{font-size:12px;letter-spacing:.16em;color:var(--muted)}
.stats{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 2px}.stat{background:var(--paper);border:1px solid var(--line);border-radius:9px;padding:7px 11px;font-size:13px}.stat b{color:var(--accent);font-size:16px}
.links{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.links a{color:var(--accent);text-decoration:none;background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:5px 10px;font-size:13px}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 8px}.tabs button{border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:8px;padding:7px 13px;cursor:pointer;font:inherit}.tabs button[aria-selected="true"]{background:var(--accent);border-color:var(--accent);color:#fff}
.toolbar{display:flex;gap:8px;flex-wrap:wrap;position:sticky;top:0;background:linear-gradient(#edf4f2 78%,transparent);padding:9px 0;z-index:2}.toolbar input,.toolbar select{border:1px solid var(--line);border-radius:8px;background:var(--paper);padding:9px 10px;font:inherit;color:var(--ink)}.toolbar input{flex:1;min-width:210px}.toolbar select{min-width:150px}
.result{font-size:13px;color:var(--muted);margin:5px 0 10px}.list{display:grid;gap:9px}.item{background:var(--paper);border:1px solid var(--line);border-radius:11px;padding:13px 15px}.item h3{font-size:16px;line-height:1.45;margin:0 0 5px;font-weight:650;overflow-wrap:anywhere}.item p{margin:4px 0;overflow-wrap:anywhere}.meta{font-size:13px;color:var(--muted)}.badge{display:inline-block;background:var(--soft);border:1px solid var(--line);border-radius:99px;padding:1px 8px;font-size:12px;color:#315f59;margin-right:5px}.ok{background:#e7f5ee;color:#166534;border-color:#bfe3ce}.links-inline a{color:var(--accent);margin-right:10px;text-decoration:none}
.figure{display:grid;grid-template-columns:minmax(110px,180px) 1fr;gap:13px;align-items:start}.figure img{width:100%;height:126px;object-fit:contain;background:#f5f8f7;border-radius:7px;border:1px solid var(--line)}.figure .noimg{width:100%;height:126px;border:1px dashed var(--line);border-radius:7px;display:grid;place-items:center;color:var(--muted);font-size:12px}.figure h3{font-size:14px}
.more{display:block;margin:16px auto 0;border:1px solid var(--line);background:var(--paper);color:var(--accent);border-radius:9px;padding:9px 18px;cursor:pointer;font:inherit}.more[hidden]{display:none}
.notice{font-size:12px;color:var(--muted);margin-top:18px;border-top:1px solid var(--line);padding-top:12px}
@media(max-width:620px){main{padding:12px 10px 34px}.figure{grid-template-columns:1fr}.figure img,.figure .noimg{height:180px}.toolbar{position:static}}
</style>
<main>
<header><div class="brand">DR.WU · 达尔肤科传 · 科学资料云库</div><h1>科学资料库</h1>
<div class="top"><small id="updated"></small><small>本页由机器人资料索引同步生成 · 供内部检索与查阅</small></div>
<div class="stats" id="stats"></div><div class="links" id="links"></div></header>
<div class="tabs" id="tabs" role="tablist"></div>
<div class="toolbar"><input id="q" type="search" placeholder="搜索标题、作者、DOI、图注…"><select id="filter"><option value="">全部筛选</option></select></div>
<div class="result" id="result"></div><div class="list" id="list"></div><button class="more" id="more" hidden>加载更多</button>
<div class="notice">资料以原始论文、教材和规范出处为准；图注与机器分段未经人工逐条核实，开放论文与图库请按许可与原文核对。<br>本机保存正文、图片缓存和检索索引；本页、飞书多维表格和飞书文档为云端查阅副本。</div>
</main>
<script id="library-data" type="application/json">${jsonForScript(payload)}</script>
<script id="library-meta" type="application/json">${jsonForScript(meta)}</script>
<script>
(()=>{
const data=JSON.parse(document.getElementById('library-data').textContent),meta=JSON.parse(document.getElementById('library-meta').textContent);
const $=id=>document.getElementById(id),list=$('list'),q=$('q'),filter=$('filter'),more=$('more'),tabs=$('tabs');
const views={
 books:{label:'教材与指南',items:data.books,search:x=>[x.资料编号,x.标题,x.类别,x.作者或主编,x.出版社,x.学科领域,x.所属系列].join(' '),filters:[['正文状态',['已有正文','仅书目']]],render:cardBook},
 papers:{label:'开放论文',items:data.papers,search:x=>[x.资料编号,x.标题,x.作者,x.年份,x.DOI].join(' '),filters:[['是否综述',['是','否']]],render:cardPaper},
 chapters:{label:'开放教材',items:data.chapters,search:x=>[x.资料编号,x.标题,x.作者].join(' '),filters:[],render:cardPaper},
 figures:{label:'科学图库',items:data.figures,search:x=>[x.论文编号,x.图号,x.论文标题,x.类型,x.图注,x.许可].join(' '),filters:[['类型',['显微与仪器','机制与结构','指标与结果','未分类']]],render:cardFigure}
};
let tab='books',shown=80;
const stats=[['教材与指南',data.stats.books],['已有正文',data.stats.booksWithText],['开放论文',data.stats.papers],['其中综述',data.stats.reviews],['开放教材章节',data.stats.chapters],['科学图库',data.stats.figures]];
$('stats').replaceChildren(...stats.map(([k,v])=>{const el=document.createElement('span');el.className='stat';const b=document.createElement('b');b.textContent=v;el.append(b,' ',k);return el}));
$('links').replaceChildren(...(data.tableLinks||[]).map(x=>{const a=document.createElement('a');a.href=x.url;a.target='_blank';a.rel='noopener';a.textContent=x.name;return a}));
$('updated').textContent='更新于 '+meta.updatedAt;
for(const [key,v] of Object.entries(views)){const b=document.createElement('button');b.role='tab';b.textContent=v.label+' '+v.items.length;b.dataset.key=key;b.onclick=()=>{tab=key;shown=80;sync();render()};tabs.append(b)}
function sync(){for(const b of tabs.children)b.setAttribute('aria-selected',String(b.dataset.key===tab));const v=views[tab],f=filter.value;filter.replaceChildren();const all=document.createElement('option');all.value='';all.textContent='全部筛选';filter.append(all);const spec=v.filters.find(x=>x[1].includes(f));for(const [_,opts] of v.filters){for(const o of opts){const op=document.createElement('option');op.value=o;op.textContent=o;filter.append(op)}}if(spec)filter.value=f}
function matches(x,v,term){if(!term)return true;return v.search(x).toLowerCase().includes(term)}
function make(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function link(url,label){if(!/^https?:\\/\\//i.test(url||''))return null;const a=make('a',undefined,label);a.href=url;a.target='_blank';a.rel='noopener';return a}
function card(children,links=[]){const box=make('article','item');box.append(...children);if(links.filter(Boolean).length){const p=make('p','meta links-inline');p.append(...links.filter(Boolean));box.append(p)}return box}
function cardBook(x){const b=make('h3',undefined,x.标题);const meta=make('p','meta',[x.类别,x.版本,x.作者或主编,x.出版社,x.出版年].filter(Boolean).join(' · '));const detail=make('p','meta',x.正文状态==='已有正文'?(x.正文段数+' 段 · '+x.正文字数.toLocaleString()+' 字 · '+x.采集状态):(x.采集状态+(x.备注?' · '+x.备注:'')));return card([b,meta,detail],[link(x.原始入口,'原始入口'),link(x.全文链接,'全文链接'),link(x.来源清单链接,'来源清单')])}
cardBook.prefix=null;
function cardPaper(x){const b=make('h3',undefined,x.标题);const bits=[x.资料类型,x.作者,x.年份,x.DOI].filter(Boolean).join(' · ');const meta=make('p','meta',bits);const detail=make('p','meta',x.图注数+' 条图注 · '+x.索引分段数+' 个索引段'+(x.是否综述==='是'?' · 综述':''));return card([b,meta,detail],[link(x.原文链接,'原文出处'),link(x.DOI?'https://doi.org/'+x.DOI:'','DOI')])}
function esc(s){return String(s||'')}
function cardFigure(x){const wrap=make('div','figure');const media=make('div');if(/^https:\\/\\//i.test(x.原图直链)){const img=document.createElement('img');img.loading='lazy';img.alt=x.图号||'论文配图';img.src=x.原图直链;img.onerror=()=>img.replaceWith(make('div','noimg','原图加载受限，请打开原图页'));media.append(img)}else media.append(make('div','noimg','无缓存缩略图'));const body=make('div');body.append(make('h3',undefined,x.论文编号+' · '+x.图号+' · '+x.类型),make('p',undefined,x.图注),make('p','meta',[x.论文标题,x.作者,x.年份].filter(Boolean).join(' · ')));const l=link(x.原图页,'PMC 原图页');if(l)body.append(l);wrap.append(media,body);const box=make('article','item');box.append(wrap);return box}
function current(){const v=views[tab],term=q.value.trim().toLowerCase(),f=filter.value;return v.items.filter(x=>matches(x,v,term)&&(!f||x.正文状态===f||x.是否综述===f||x.类型===f))}
function render(){const v=views[tab],all=current(),part=all.slice(0,shown);list.replaceChildren(...part.map(x=>v.render(x)));$('result').textContent='共 '+all.length+' 条，当前显示 '+part.length+' 条';more.hidden=part.length>=all.length}
more.onclick=()=>{shown+=80;render()};q.oninput=()=>{shown=80;render()};filter.onchange=()=>{shown=80;render()};sync();render();
})();
</script></html>`;
}

const md=(v)=>String(v||'').replace(/([\[\]()<>])/g,' ').replace(/\s+/g,' ').trim();
const mdLink=(label,url)=>url?`[${md(label)}](${url})`:md(label);

export function buildOverviewMarkdown(data,{updatedAt='',tableLinks=[],miaodaUrl='',docUrl=''}={}){
  const {books,papers,reviews,chapters,figures}=data.stats;
  const full=books?data.books.filter(x=>x.正文状态==='已有正文'):[];
  const missing=data.books.filter(x=>x.正文状态!=='已有正文');
  const notable=papers?data.papers.filter(x=>x.是否综述==='是'&&Number(x.年份)>=2022).slice(0,12):[];
  const lines=[
    '# DR.WU 科传科学资料库 · 云端总览',
    '',
    `> 更新时间：${updatedAt}。本机保留正文、图片缓存和检索索引，本页与多维表格是云端查阅副本。`,
    '',
    '## 快速入口',
    ''
  ];
  for(const t of tableLinks) lines.push(`- ${mdLink(t.name,t.url)}`);
  if(miaodaUrl) lines.push(`- ${mdLink('妙搭资料库 · 可搜索筛选版',miaodaUrl)}`);
  lines.push('- 使用说明：多维表格按资料编号持续更新；Miaoda 页面可直接搜索标题、作者、DOI、图注与资料类型。','',
    '## 当前收录',
    '',
    `- 教材与指南清单：${books} 项，其中 ${data.stats.booksWithText} 项已有正文，${data.stats.booksMissingText} 项仅有书目或待补正文。`,
    `- 论文共 ${papers} 篇，含 ${data.stats.candidates||0} 篇 PMC 候选资料。已标记综述 ${reviews} 篇，引用前请核对原文。`,
    `- 开放教材章节：${chapters} 节。`,
    `- 科学图库：${figures} 张有缩略图与原文图页的开放论文配图；未计数为整篇论文的唯一结论。`,
    `- 本机索引分段：${data.stats.segments.toLocaleString()} 段；教材/指南正文：${data.stats.bookCharacters.toLocaleString()} 字。`,
    '',
    '## 已有正文的指南与共识',
    ''
  );
  for(const x of full) lines.push(`- ${mdLink(x.标题,x.原始入口||x.全文链接)}（${x.正文段数} 段，约 ${x.正文字数.toLocaleString()} 字）`);
  if(!full.length)lines.push('- 暂无。');
  lines.push('','## 优先补缺','');
  if(missing.length){
    const pick=missing.slice(0,12);
    for(const x of pick) lines.push(`- ${md(x.标题)}（${x.资料编号}）：${x.采集状态}`);
    if(missing.length>pick.length)lines.push(`- 另有 ${missing.length-pick.length} 项待补正文，详见「教材与指南」多维表格并按「正文状态」筛选。`);
  }else lines.push('- 目前清单内均有正文。');
  lines.push('','## 推荐先读的开放综述','');
  for(const x of notable) lines.push(`- ${md(x.年份)} · ${mdLink(x.标题,x.原文链接)}${x.DOI?' · DOI '+x.DOI:''}`);
  if(!notable.length)lines.push('- 暂无符合条件的综述记录。');
  lines.push('',
    '## 同步和维护规则','',
    '- 飞书多维表格保存结构化索引；飞书云文档与妙搭页面用于查阅。三者均由本机索引同步生成，不影响机器人实时检索耗时。',
    '- 新资料先进入资料清单或本地正文索引，再运行云端同步；未核实正文与图注不会被标成已验证。',
    '- 开放论文与配图按原文许可和 PMC 页面核对；品牌内部资料按飞书原有权限访问，不在本页复制全文。',
    '- 自动同步不注册定时任务，需在资料更新后手动运行一次，或由负责人明确触发。');
  if(docUrl) lines.push('',`本页文档：${docUrl}`);
  return lines.join('\n');
}

export {rootDir};
