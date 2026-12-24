import {batchPubmed,europePMC,openAlex} from './literature.mjs';
const norm=s=>(s||'').toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//,'').replace(/\s+/g,'');
export function mergePapers(records){
 const map=new Map(),items=new Set();
 for(const p of records){
  const ids=[p.id,norm(p.doi),p.pmcid,norm(p.title)].filter(Boolean);
  const matches=[...new Set(ids.map(k=>map.get(k)).filter(Boolean))];
  const row=matches[0]||{...p,sources:[],keys:[]};
  items.add(row);
  for(const data of [...matches.slice(1),p]){
   if(data!==p)items.delete(data);
   row.sources=[...new Set([...row.sources,...(data.sources||[data.source])])];
   row.pmcid||=data.pmcid;
   row.types=[...new Set([...(row.types||[]),...(data.types||[])])];
   if(data.sections){row.sections=data.sections;delete row.textUnavailable;}
   row.doi||=data.doi;
   row.keys=[...new Set([...row.keys,...(data.keys||ids)])];
  }
  for(const key of row.keys)map.set(key,row);
 }
 return [...items].map(({keys,source,...p})=>p);
}
export async function collectGroup(terms,dates={}){
 const names=['PubMed','Europe PMC','OpenAlex'];
 const coverage=names.map(()=>({complete:false}));
 const res=await Promise.allSettled([
  batchPubmed(terms,dates.PubMed,dates.PubMed?200:35).then(x=>{coverage[0].complete=x.complete;return x.records}),
  europePMC({terms,batch:true,since:dates['Europe PMC'],coverage:coverage[1]}),
  openAlex({terms,batch:true,since:dates.OpenAlex,coverage:coverage[2]})
 ]);
 return {coverage:Object.fromEntries(names.map((n,i)=>[n,{...coverage[i],failed:res[i].status==='rejected'}])),
  failed:names.filter((n,i)=>res[i].status==='rejected'),records:res.flatMap((r,i)=>r.status==='fulfilled'?r.value.map(p=>({...p,source:names[i]})):[])};
}
const strip=s=>s.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
export function extractArticle(xml){
 if(!/<body[ >]/.test(xml)||!/<\/article>/.test(xml))throw Error('incomplete');
 const blocks=(name,content)=>[...content.matchAll(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>','g'))].map(m=>m[1]);
 const body=blocks('body',xml)[0]||'';
 const figures=['fig','table-wrap'].flatMap(k=>blocks(k,body).slice(0,16).map(b=>({
  kind:k==='fig'?'figure':'table',label:strip(blocks('label',b)[0]||'').slice(0,60),
  caption:strip(blocks('caption',b)[0]||'').slice(0,400),
  rows:blocks('tr',b).slice(0,5).map(row=>strip(row).slice(0,260))
 })));
 const excerpts=blocks('p',body.replace(/<(fig|table-wrap)\b[^>]*>[\s\S]*?<\/\1>/g,'')).map(strip)
  .filter(p=>/imaging|instrument|profilomet|visia|antera|measur|randomi|dermoscop|limitation|photograph|microscop/i.test(p)).slice(0,8).map(x=>x.slice(0,550));
 return {excerpts,figures};
}
export async function readArticle(id,signal,visual=false){
 if(!/^PMC\d+$/.test(id))throw Error('no_pmc');
 const sources=['https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&retmode=xml&id='+id.slice(3),
 'https://www.ebi.ac.uk/europepmc/webservices/rest/'+id+'/fullTextXML'];
 if(visual)sources.reverse();
 for(const url of sources){
  try{
   const res=await fetch(url,{redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(9500),...(signal?[signal]:[])])});
   if(!res.ok)continue;
   const chunks=[];let len=0;
   for await(const b of res.body){
    if((len+=b.length)>8*1024**2)throw Error('large');
    chunks.push(b);
   }
   const xml=Buffer.concat(chunks).toString();
   if(/article-type="retraction"/.test(xml))throw Error('retracted');
   const {excerpts,figures}=extractArticle(xml);
   if(excerpts.length||figures.length)return {url:'https://pmc.ncbi.nlm.nih.gov/articles/'+id+'/',excerpts,figures,...(visual?{pictures:await import('./scientific-reference.mjs').then(m=>m.externalFigures(xml,id)).catch(()=>[])}:{})};
  }catch(e){if(signal?.aborted||e.message==='retracted')throw e;}
 }
 throw Error('unavailable');
}
