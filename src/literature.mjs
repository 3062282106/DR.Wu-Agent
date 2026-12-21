import { setTimeout as delay } from 'node:timers/promises';
import { Type } from 'typebox';

// Queries consist only of fixed, public terms. No user text or internal product names leave via E-utilities.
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
  外用:['topical','topically','cream','serum'],防晒:['sunscreen','photoprotection']
};
export function queryFor(terms,years,today=new Date()){
  if(!Array.isArray(terms)||!terms.length||terms.length>3 || terms.some(t=>!Object.hasOwn(vocabulary,t)) ||
    !Number.isInteger(years)||years<1||years>20) throw Error('invalid_terms');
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
    if(!/^\d+$/.test(id||'')||!title||!abstract||types.some(t=>/retract|preprint|expression of concern/i.test(t))) continue;
    const doi=[...(fields.AID||[]),...(fields.LID||[])].find(d=>d.endsWith(' [doi]'))?.split(' ')[0];
    rows.push({id,title,...(fields.PMC?.[0]?{pmcid:fields.PMC[0]}:{}),journal:fields.TA?.[0],date:fields.DP?.[0],types,doi,
      url:'https://pubmed.ncbi.nlm.nih.gov/'+id+'/',abstract:abstract.slice(0,2500),truncated:abstract.length>2500});
  }
  return rows;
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
  terms:Type.Array(Type.String({enum:Object.keys(vocabulary)}),{minItems:1,maxItems:3}),
  source:Type.Optional(Type.String({enum:['PubMed','Europe PMC','OpenAlex']})),
  years:Type.Optional(Type.Integer({minimum:1,maximum:20}))
},{additionalProperties:false});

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
      journal:r.journalInfo?.journal?.title,abstract:clean(r.abstractText).slice(0,2200),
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
    doi:r.doi?.replace(/^https?:\/\/doi\.org\//i,''),title:r.title,date:r.publication_date,types:[r.type],abstract}];
 }).slice(0,batch?Infinity:4);
}
