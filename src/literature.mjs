import { setTimeout as delay } from 'node:timers/promises';
import { Type } from 'typebox';

// Only public vocabulary and explicitly supplied bibliographic identifiers reach E-utilities.
const vocabulary={
  视黄醇:['retinol','retinaldehyde'],维A类:['retinoids','retinoid'],烟酰胺:['niacinamide','nicotinamide'],
  水杨酸:['salicylic acid'],杏仁酸:['mandelic acid'],果酸:['glycolic acid','alpha hydroxy acids'],
  透明质酸:['hyaluronic acid','hyaluronan'],PDRN:['polydeoxyribonucleotide','PDRN','polynucleotides'],
  维C:['ascorbic acid','vitamin C'],多肽:['peptide','peptides'],神经酰胺:['ceramide','ceramides'],
  皮肤:['skin','cutaneous','facial'],抗衰:['skin aging','skin ageing','photoaging','wrinkles'],
  皱纹:['wrinkles','wrinkle','fine lines'],弹性:['skin elasticity','skin firmness'],
  色斑:['melasma','hyperpigmentation'],毛孔:['facial pores','skin pores','pore size','enlarged pores'],
  粉刺:['acne','comedones','comedonal'],皮脂:['sebum','oily skin'],角质:['stratum corneum','exfoliation'],
  屏障:['skin barrier','transepidermal water loss','TEWL'],保湿:['skin hydration','moisturizer','moisturiser'],
  光泽:['skin radiance','skin gloss'],粗糙度:['skin roughness','skin texture'],
  偏振:['cross-polarized photography','polarized imaging','polarization imaging'],表面形貌:['surface topography','optical profilometry','surface metrology'],光学:['optical imaging','light scattering','reflectance'],材料:['polymer film','hydrogel','biomaterial'],润湿:['contact angle','wettability'],
  成像:['skin imaging','3D imaging','dermoscopy','optical profilometry','confocal microscopy'],
  拉曼:['Raman spectroscopy','confocal Raman'],皮肤超声:['high frequency ultrasound','skin ultrasound'],
  皮肤镜:['dermoscopy','dermatoscopy'],空间组学:['spatial transcriptomics','spatial omics'],
  红斑:['erythema','facial redness'],敏感肌:['sensitive skin'],角栓:['comedones','follicular plugs'],
  表皮:['epidermis','epidermal'],真皮:['dermis','dermal'],角质层:['stratum corneum'],
  角质形成细胞:['keratinocyte','keratinocytes'],成纤维细胞:['fibroblast','fibroblasts'],
  黑素细胞:['melanocyte','melanocytes'],黑色素:['melanin','melanogenesis'],
  胶原:['collagen'],弹性蛋白:['elastin'],细胞外基质:['extracellular matrix'],
  丝聚蛋白:['filaggrin'],脂质:['lipid','lipids'],紧密连接:['tight junctions','tight junction'],
  炎症:['inflammation','inflammatory'],氧化应激:['oxidative stress'],光老化:['photoaging','photoageing'],
  经皮水分流失:['transepidermal water loss','TEWL'],角质层含水量:['stratum corneum hydration','skin hydration','corneometry'],
  经皮渗透:['skin permeation','percutaneous absorption','skin penetration'],流变:['rheology','rheological'],
  乳液:['emulsion','emulsions'],成膜:['film formation','film forming'],摩擦:['friction','tribology'],
  重复性:['repeatability','reproducibility'],随机对照:['randomized controlled trial','randomised controlled trial'],
  半脸对照:['split face','split-face'],系统综述:['systematic review','meta-analysis'],
  外用:['topical','topically','cream','serum'],防晒:['sunscreen','photoprotection']
};
export function englishQuery(terms){
 if(!Array.isArray(terms)||!terms.length||terms.length>3||terms.some(t=>!Object.hasOwn(vocabulary,t)))throw Error('invalid_terms');
 return terms.map(t=>vocabulary[t][0]).join(' ');
}
// Build a client-side link from public vocabulary only. No search request or model call.
export function scholarLink(terms,years=5,year=new Date().getFullYear()){
 queryFor(terms,years);
 const q=terms.map(t=>'"'+vocabulary[t][0]+'"').join(' ');
 const url=new URL('https://scholar.google.com/scholar');
 url.search=new URLSearchParams({q,as_ylo:String(year-years+1),as_yhi:String(year)});
 return {query:q,url:url.href};
}
export function scholarReply(text){
 if(!/google\s*scholar|谷歌学术|谷歌学者|^\/scholar\b/i.test(text)||
    /不(?:用|要|查)|别|排除|随机|临床|双盲|人体|体外|特定|限定|关于上|刚才|上一|前面|这个|继续|第二个|pubmed|openalex|联网|分析|对比|总结|选题|综述|生成图片|飞书|https?:|同时|顺便|除了|以及|并且/i.test(text))return;
 if(!/检索式|检索词|搜索词|搜索式|关键词|检索链接|搜索链接|^\/scholar\b/i.test(text))return;
 const terms=Object.keys(vocabulary).filter(t=>text.toLowerCase().includes(t.toLowerCase())||
   vocabulary[t].some(w=>text.toLowerCase().includes(w.toLowerCase())))
   .filter(t=>t!=='皮肤'||!/(皮肤镜|皮肤超声)/.test(text))
   .filter(t=>!Object.keys(vocabulary).some(long=>long!==t&&long.includes(t)&&text.includes(long)));
 if(!terms.length||terms.length>3)return;
 const n=text.match(/近\s*(\d+|[一二两三四五六七八九十])\s*年/)?.[1];
 if(!n&&/\d{4}|近.{1,4}年/.test(text))return;
 const years=n?Number(n)||'零一二三四五六七八九十'.indexOf(n.replace('两','二')):5;
 if(years<1||years>100)return;
 const {query,url}=scholarLink(terms,years);
 return ['Google Scholar · '+terms.join(' × ')+' · 近 '+years+' 个自然年',query,url,'仅生成检索入口，未读取谷歌学术结果。'].join('\n');
}
export function paperMatch(a,b){
 const doi=s=>s?.trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//,'');
 const title=s=>s?.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 if(a.pmcid&&a.pmcid===b.pmcid)return true;
 if(a.doi&&b.doi)return doi(a.doi)===doi(b.doi);
 if(/^\d+$/.test(a.id)&&/^\d+$/.test(b.id))return a.id===b.id;
 return title(a.title)?.length>=24&&title(a.title)===title(b.title)&&
   (!a.date||!b.date||a.date.slice(0,4)===b.date.slice(0,4));
}
export function rankPapers(papers,terms,question=''){
 // Match the kind of study to the question. Publication type alone does not establish validity.
 const mechanism=/机制|信号通路|分子|细胞|基础科学|组织学|体外|离体/.test(question);
 const methods=/测量|仪器|重复性|应用科学|方法学|材料|配方|成膜|流变/.test(question);
 const human=/临床|人体|受试者|随机对照|人群|系统综述/.test(question);
 const score=p=>{
  const title=(p.title||'').toLowerCase();
  const hits=terms.filter(t=>vocabulary[t]?.some(w=>title.includes(w.toLowerCase()))).length;
  const design=[title,...(p.types||[])].join(' ');
  const fit=(mechanism&&/mechanism|pathway|in vitro|ex vivo|cellular|histolog|keratinocyte|fibroblast/i.test(design))||
   (methods&&/reproducib|repeatab|measurement|method|instrument|validation|formulation|rheolog/i.test(design))||
   (human&&/human|clinical|randomi[sz]ed|cohort|systematic review|meta.analysis/i.test(design));
  return hits*4+Number(!!p.pmcid)+(fit?2:0);
 };
 return papers.sort((a,b)=>score(b)-score(a)||String(b.date||'').localeCompare(a.date||''));
}
export function queryFor(terms,years,today=new Date()){
  if(!Array.isArray(terms)||!terms.length||terms.length>3 || terms.some(t=>!Object.hasOwn(vocabulary,t)) ||
    !Number.isInteger(years)||years<1||years>100) throw Error('invalid_terms');
  const groups=terms.map(t=>'('+vocabulary[t].map(v=>'"'+v+'"[Title/Abstract]').join(' OR ')+')');
  const start=new Date(today);
  start.setUTCFullYear(start.getUTCFullYear()-years);
  const date=d=>d.toISOString().slice(0,10).replaceAll('-','/');
  return groups.join(' AND ')+' AND ("'+date(start)+'"[dp] : "'+date(today)+'"[dp]) NOT (retracted publication[pt] OR retraction of publication[pt] OR preprint[pt])';
}
export function medline(text){
  const rows=[];
  for(const block of text.replace(/\r/g,'').trim().split(/\n\s*\n/)){
    const fields={};
    for(const line of block.replace(/\n {6}/g,' ').split('\n')){
      const match=line.match(/^([A-Z0-9]{2,4}) *- (.+)$/);
      if(match) (fields[match[1]]??=[]).push(match[2].replace(/\s+/g,' ').trim());
    }
    const id=fields.PMID?.[0],title=fields.TI?.[0],abstract=fields.AB?.join(' ');
    const types=fields.PT||[];
    if(!/^\d+$/.test(id||'')||!title||!abstract||/^(retracted|retraction|expression of concern)\b/i.test(title)||types.some(t=>/retract|preprint|expression of concern/i.test(t))) continue;
    const doi=[...(fields.AID||[]),...(fields.LID||[])].find(d=>d.endsWith(' [doi]'))?.split(' ')[0];
    rows.push({id,title,...(fields.PMC?.[0]?{pmcid:fields.PMC[0]}:{}),journal:fields.TA?.[0],date:fields.DP?.[0],types,doi,
      url:'https://pubmed.ncbi.nlm.nih.gov/'+id+'/',abstract:abstract.slice(0,2500),truncated:abstract.length>2500});
  }
  return rows;
}
// Parse IDs only, never fetch pasted URLs. Keep the tool scoped to this turn.
const doiPattern=/^10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,160}$/i;
export function paperInput(text){
 const ids=new Set();
 function addPM(id){ids.add(id);return 'PMID '+id;}
 function addDOI(raw){
  const id=raw.replace(/[.;]+$/,'').toLowerCase();
  if(!doiPattern.test(id))return raw;
  ids.add(id);return 'DOI '+id;
 }
 const normalized=text
   .replace(/https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/([1-9]\d{0,8})\/?(?=$|[\s，。；！？、）】])/gi,(_,id)=>addPM(id))
   .replace(/https:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,160})(?=$|[\s，。；！？、）】])/gi,(_,id)=>addDOI(id))
   .replace(/\bPMID\s*[:：]?\s*([1-9]\d{0,8})(?!\d)/gi,(_,id)=>addPM(id))
   .replace(/\bdoi\s*[:：]?\s*(10\.\d{4,9}\/[a-z0-9._;()/:+-]{1,160})(?![a-z0-9])/gi,(_,id)=>addDOI(id));
 if(doiPattern.test(text.trim()))addDOI(text.trim());
 return {normalized,ids:[...ids].slice(0,4)};
}
export async function lookupPaper(id,signal,call=request){
 let ids=[id];
 const doi=doiPattern.test(id);
 if(doi){
  const r=JSON.parse(await call('esearch',{term:'"'+id+'"[doi]',retmode:'json',retmax:'4'},signal));
  ids=r.esearchresult?.idlist;
  if(!Array.isArray(ids)||!ids.length)return;
 }
 if(ids.some(x=>!/^[1-9]\d{0,8}$/.test(x)))throw Error('invalid_id');
 const raw=await call('efetch',{id:ids.join(','),rettype:'medline',retmode:'text'},signal);
 return medline(raw).find(p=>ids.includes(p.id)&&(!doi||p.doi?.toLowerCase()===id.toLowerCase()));
}
let gate=Promise.resolve(),last=0;
export async function pubmedSnapshot(terms,call=request){
  const {esearchresult:r}=JSON.parse(await call('esearch',{term:queryFor(terms,5),retmode:'json',retmax:'9999',sort:'pub date'}));
  if(!Array.isArray(r?.idlist)||r.idlist.length!==Number(r.count)||new Set(r.idlist).size!==r.idlist.length||
    r.idlist.some(id=>!/^\d+$/.test(id)))throw Error('incomplete_pubmed_snapshot');
  return r.idlist;
}
export async function* historyPages(ids,call=request){
  for(let i=0;i<ids.length;i+=50){
    const page=ids.slice(i,i+50);
    const raw=await call('efetch',{id:page.join(','),rettype:'medline',retmode:'text'});
    const received=new Set([...raw.matchAll(/^PMID\s*- (\d+)/gm)].map(m=>m[1]));
    if(page.some(id=>!received.has(id)))throw Error('incomplete_pubmed_page');
    yield {records:medline(raw).filter(r=>page.includes(r.id)),remaining:ids.slice(i+page.length)};
  }
}
export async function batchPubmed(terms,since,limit=30){
  const term=queryFor(terms,5);
  const filter=since?{datetype:'edat',mindate:since.replaceAll('-','/'),maxdate:new Date().toISOString().slice(0,10).replaceAll('-','/')}:{};
  const result=JSON.parse(await request('esearch',{term,...filter,retmode:'json',retmax:String(limit),sort:'pub date'}));
  const ids=result.esearchresult?.idlist;
  if(!Array.isArray(ids)||ids.some(x=>!/^\d+$/.test(x)))throw Error('pubmed_unavailable');
  const records=ids.length?medline(await request('efetch',{id:ids.join(','),rettype:'medline',retmode:'text'})):[];
  return {records:records.filter(r=>ids.includes(r.id)),complete:Number(result.esearchresult.count)<=ids.length};
}
async function request(endpoint,params,signal){
  const url=new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'+endpoint+'.fcgi');
  url.search=new URLSearchParams({db:'pubmed',tool:'dw_science_bot',...params});
  const work=gate.then(async()=>{
    await delay(Math.max(0,last+400-Date.now()),undefined,{signal});
    last=Date.now();
    for(let attempt=0;;attempt++){
      const res=await fetch(url,{signal:AbortSignal.any([AbortSignal.timeout(15000),...(signal?[signal]:[])]),redirect:'error'});
      if(res.ok)return res.text();
      await res.body?.cancel();
      const wait=Math.max(1500*2**attempt,Number(res.headers.get('retry-after'))*1000 || 0);
      if(signal||attempt>=2||wait>30000||!(res.status===429||res.status>=500))throw Error('pubmed_unavailable '+res.status);
      await delay(wait);
      last=Date.now();
    }
  });
  gate=work.catch(()=>{});
  return work;
}
function topicFit(p){
  return !/\b(ionic liquids?|wastewater|industrial extraction|process optimization|adsorption kinetics|molecular docking only)\b/i.test(p.title);
}
export async function searchPubmed({terms,years=5},signal){
  const term=queryFor(terms,years);
  const data=JSON.parse(await request('esearch',{term,retmode:'json',retmax:'6',sort:'relevance'},signal));
  const ids=data.esearchresult?.idlist;
  if(!Array.isArray(ids) || ids.some(id=>!/^\d+$/.test(id))) throw Error('pubmed_unavailable');
  if(!ids.length) return [];
  const result=await request('efetch',{id:ids.join(','),rettype:'medline',retmode:'text'},signal);
  return medline(result).filter(p=>ids.includes(p.id)&&topicFit(p)).slice(0,3);
}
export const literatureParams=Type.Object({
  forFigures:Type.Optional(Type.Boolean()),
  terms:Type.Array(Type.String({enum:Object.keys(vocabulary)}),{minItems:1,maxItems:3}),
  source:Type.Optional(Type.String({enum:['PubMed','Europe PMC','OpenAlex','PubMed Central','bioRxiv','arXiv','Firecrawl','Google Scholar']})),
  years:Type.Optional(Type.Integer({minimum:1,maximum:100}))
},{additionalProperties:false});

const cleanMarkup=s=>String(s||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
const hasTerms=(terms,title,abstract)=>{
  const words=' '+(title+' '+abstract).toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ';
  return terms.every(t=>vocabulary[t].some(w=>words.includes(' '+w.toLowerCase()+' ')));
};
async function fetchEuropePmc(query,pageSize,signal,get){
  const url=new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
  url.search=new URLSearchParams({query,resultType:'core',format:'json',pageSize:String(pageSize)});
  const response=await get(url,{redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(12000),...(signal?[signal]:[])])});
  if(!response.ok)throw Error('epmc_unavailable');
  const data=await response.json();
  if(!Array.isArray(data.resultList?.result))throw Error('epmc_unavailable');
  return data.resultList.result;
}
function dateWindow(terms,years){
  const today=new Date();
  queryFor(terms,years,today);
  const from=new Date(today);
  from.setUTCFullYear(from.getUTCFullYear()-years);
  return {from:from.toISOString().slice(0,10),to:today.toISOString().slice(0,10)};
}

export async function pmcSearch({terms,years=5,forFigures=false},signal,get=fetch){
  const {from,to}=dateWindow(terms,years);
  const query=terms.map(t=>'('+vocabulary[t].map(w=>'TITLE_ABS:"'+w+'"').join(' OR ')+')').join(' AND ')+
    ' AND FIRST_PDATE:['+from+' TO '+to+'] AND HAS_ABSTRACT:Y AND IN_PMC:Y NOT PUB_TYPE:"Retracted Publication"'+(forFigures?' AND LICENSE:"cc by" AND HAS_FT:Y':'');
  const rows=await fetchEuropePmc(query,8,signal,get);
  return rows.flatMap(r=>{
    const types=r.pubTypeList?.pubType||[];
    if(!topicFit(r)||!/^PMC\d+$/.test(r.pmcid||'')||!r.title||!r.abstractText||
      /retract|preprint|expression of concern/i.test([r.title,...types].join(' ')))return [];
    const title=cleanMarkup(r.title),abstract=cleanMarkup(r.abstractText);
    if(!hasTerms(terms,title,abstract))return [];
    return [{pmcid:r.isOpenAccess==='Y'?r.pmcid:undefined,id:String(r.pmid||r.pmcid),title,doi:r.doi,date:r.firstPublicationDate,types,
      journal:r.journalInfo?.journal?.title,abstract:abstract.slice(0,2200),truncated:abstract.length>2200,
      url:'https://pmc.ncbi.nlm.nih.gov/articles/'+r.pmcid+'/'}];
  }).slice(0,4);
}

export async function bioRxiv({terms,years=5},signal,get=fetch){
  const {from,to}=dateWindow(terms,years);
  const query=terms.map(t=>'('+vocabulary[t].map(w=>'TITLE_ABS:"'+w+'"').join(' OR ')+')').join(' AND ')+
    ' AND FIRST_PDATE:['+from+' TO '+to+'] AND HAS_ABSTRACT:Y AND SRC:PPR AND PUBLISHER:"bioRxiv" NOT PUB_TYPE:"Retracted Publication"';
  const rows=await fetchEuropePmc(query,8,signal,get);
  return rows.flatMap(r=>{
    const types=r.pubTypeList?.pubType||[];
    const publisher=r.bookOrReportDetails?.publisher;
    if(!topicFit(r)||r.source!=='PPR'||!/^PPR\d+$/.test(r.id||'')||!r.title||!r.abstractText||
      (publisher&&!/biorxiv/i.test(publisher))||
      /retract|expression of concern/i.test([r.title,...types].join(' ')))return [];
    const title=cleanMarkup(r.title),abstract=cleanMarkup(r.abstractText);
    if(!hasTerms(terms,title,abstract))return [];
    const doi=r.doi&&doiPattern.test(r.doi)?r.doi:undefined;
    return [{id:r.id,title,doi,date:r.firstPublicationDate,preprint:true,types:['Preprint','bioRxiv'],
      journal:'bioRxiv（预印本）',abstract:abstract.slice(0,2200),truncated:abstract.length>2200,
      url:doi?'https://doi.org/'+doi:'https://europepmc.org/article/PPR/'+r.id}];
  }).slice(0,4);
}

export async function arxivSearch({terms,years=5},signal,get=fetch){
  const {from}=dateWindow(terms,years);
  const url=new URL('https://export.arxiv.org/api/query');
  url.search=new URLSearchParams({
    search_query:terms.map(t=>'('+vocabulary[t].map(w=>'all:"'+w+'"').join(' OR ')+')').join(' AND '),
    start:'0',max_results:'8',sortBy:'relevance'
  });
  const response=await get(url,{redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(12000),...(signal?[signal]:[])])});
  if(!response.ok)throw Error('arxiv_unavailable');
  const xml=await response.text();
  const cheerio=await import('cheerio');
  const $=cheerio.load(xml,{xmlMode:true});
  const results=[];
  $('feed > entry').each((_,entry)=>{
    if(results.length>=4)return;
    const node=$(entry);
    const rawId=cleanMarkup(node.children('id').first().text());
    const shortId=rawId.match(/arxiv\.org\/abs\/([\w.-]+(?:\/\d+)?)/i)?.[1];
    const title=cleanMarkup(node.children('title').first().text());
    const abstract=cleanMarkup(node.children('summary').first().text());
    const date=cleanMarkup(node.children('published').first().text()||node.children('updated').first().text()).slice(0,10);
    if(!shortId||!title||!abstract||!topicFit({title})||/retract|withdrawn|expression of concern/i.test(title))return;
    if(date&&date<from)return;
    if(!hasTerms(terms,title,abstract))return;
    const rawDoi=cleanMarkup(node.children().filter((_,c)=>c.tagName==='arxiv:doi').first().text());
    const doi=rawDoi&&doiPattern.test(rawDoi)?rawDoi:undefined;
    results.push({id:'arXiv:'+shortId,title,doi,date,preprint:true,types:['Preprint','arXiv'],
      journal:'arXiv（预印本）',abstract:abstract.slice(0,2200),truncated:abstract.length>2200,
      url:'https://arxiv.org/abs/'+shortId});
  });
  return results;
}

export async function europePMC({terms,years=5,batch=false,since,coverage},signal,get=fetch){
  const today=new Date();
  queryFor(terms,years,today);
  const from=new Date(today);
  from.setUTCFullYear(from.getUTCFullYear()-years);
  if(since && Date.parse(since)>+from)from.setTime(Date.parse(since));
  const query=terms.map(t=>'('+vocabulary[t].map(w=>'TITLE_ABS:"'+w+'"').join(' OR ')+')').join(' AND ')+
    ' AND FIRST_PDATE:['+from.toISOString().slice(0,10)+' TO '+today.toISOString().slice(0,10)+'] AND HAS_ABSTRACT:Y AND (SRC:MED OR SRC:PMC) NOT PUB_TYPE:"Retracted Publication"';
  const url=new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
  url.search=new URLSearchParams({query,resultType:'core',format:'json',pageSize:batch?'35':'8'});
  const response=await get(url,{redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(12000),...(signal?[signal]:[])])});
  if(!response.ok)throw Error('epmc_unavailable');
  const data=await response.json();
  if(!Array.isArray(data.resultList?.result))throw Error('epmc_unavailable');
  if(coverage && batch && since){
    for(let n=1;n<10 && data.resultList.result.length<data.hitCount && data.nextCursorMark;n++){
      if(url.searchParams.get('cursorMark')===data.nextCursorMark)break;
      url.searchParams.set('cursorMark',data.nextCursorMark);
      const next=await get(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!next.ok)throw Error('epmc_unavailable');
      const page=await next.json();
      if(!page.resultList?.result?.length)break;
      data.resultList.result.push(...page.resultList.result);
      data.nextCursorMark=page.nextCursorMark;
    }
  }
  if(coverage)coverage.complete=data.hitCount<=data.resultList.result.length;
  return data.resultList.result.flatMap(r=>{
    const types=r.pubTypeList?.pubType||[];
    if(!topicFit(r)||!['MED','PMC'].includes(r.source)||! /^(PMC)?\d+$/.test(r.id)||!r.title||!r.abstractText||
      /retract|preprint|expression of concern/i.test([r.title,...types].join(' ')))return [];
    const clean=s=>s.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    const words=(' '+clean(r.title+' '+r.abstractText).toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ');
    if(!terms.every(t=>vocabulary[t].some(w=>words.includes(' '+w.toLowerCase()+' '))))return [];
    return [{pmcid:r.isOpenAccess==="Y"?r.pmcid:undefined,id:String(r.pmid||r.id),title:clean(r.title),doi:r.doi,date:r.firstPublicationDate,types,
      journal:r.journalInfo?.journal?.title,abstract:clean(r.abstractText).slice(0,2200),truncated:clean(r.abstractText).length>2200,
      url:'https://europepmc.org/article/'+r.source+'/'+r.id}];
  }).slice(0,batch?Infinity:4);
}

export async function openAlex({terms,years=5,batch=false,since,coverage},signal,get=fetch){
 const end=new Date(),start=new Date(end);
 queryFor(terms,years,end);
 start.setUTCFullYear(end.getUTCFullYear()-years);
 if(since && Date.parse(since)>+start)start.setTime(Date.parse(since));
 const url=new URL('https://api.openalex.org/works');
 url.search=new URLSearchParams({
  search:terms.map(t=>'('+vocabulary[t].map(v=>'"'+v+'"').join(' OR ')+')').join(' AND '),
  filter:'from_publication_date:'+start.toISOString().slice(0,10)+',to_publication_date:'+end.toISOString().slice(0,10)+',is_retracted:false,has_abstract:true,type:article|review',
  select:'id,ids,title,doi,publication_date,type,abstract_inverted_index','per_page':batch?'35':'8'
 });
 async function pageRequest(){
  for(let i=0;;i++){
   const response=await get(url,{redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(14000),...(signal?[signal]:[])])});
   if(response.status!==429||i>=(batch?3:1))return response;
   const after=Number(response.headers?.get('retry-after'))||2**i;
   if(after>12 || (!batch && after>2))return response;
   await delay(Math.max(1,after)*1000+100,undefined,{signal:signal||undefined});
  }
 }
 const res=await pageRequest();
 if(!res.ok)throw Error('openalex_'+res.status);
 const data=await res.json();
 if(coverage && batch && since){
  for(let i=2;i<=10 && data.results.length<data.meta?.count;i++){
   url.searchParams.set('page',String(i));
   const next=await pageRequest();
   if(!next.ok)throw Error('openalex_'+next.status);
   const page=await next.json();
   if(!page.results?.length)break;
   data.results.push(...page.results);
  }
 }
 if(coverage)coverage.complete=data.meta?.count<=data.results.length;
 return data.results.flatMap(r=>{
  if(!/^https:\/\/openalex.org\/W\d+$/.test(r.id)||!r.title||!topicFit(r)||/retract|expression of concern/i.test(r.title))return [];
  const words=[];
  for(const [word,positions] of Object.entries(r.abstract_inverted_index||{}))
   for(const i of positions)if(Number.isInteger(i)&&i>=0&&i<640)words[i]=word;
  const abstract=words.join(' ').trim().slice(0,2200);
  const text=' '+(r.title+' '+abstract).toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ';
  if(!abstract||!terms.every(t=>vocabulary[t].some(w=>text.includes(' '+w.toLowerCase()+' '))))return [];
  return [{pmcid:r.ids?.pmcid?.match(/PMC\d+/)?.[0],id:r.ids?.pmid?.match(/\/(\d+)\/?$/)?.[1]||r.id.split('/').pop(),url:r.id,
    doi:r.doi?.replace(/^https?:\/\/doi\.org\//i,''),title:r.title,date:r.publication_date,types:[r.type],abstract,truncated:words.length>=640||abstract.length>=2200}];
 }).slice(0,batch?Infinity:4);
}
