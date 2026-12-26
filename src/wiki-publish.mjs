import fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readWiki,wikiDir,validSlug,annotateWiki} from './wiki.mjs';
import {save,digest,validate} from './wiki-build.mjs';
import {wikiHtml} from './wiki-view.mjs';
import {miaodaConfig,uploadFile,createWork} from './miaoda.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
export function lint(pages){
 const ids=new Map(pages.map(p=>[p.topic.id,p]));
 const issues=[];
 if(!pages.length||ids.size!==pages.length)issues.push('empty_or_duplicate');
 for(const p of pages){
  const id=p.topic.id;
  if(!validSlug(id))issues.push('invalid_id');
  try{validate({...p.analysis,id},p)}catch{issues.push(id+' invalid_citation')}
  if(new Set(p.refs.map(x=>x.id)).size!==p.refs.length)issues.push(id+' duplicate_sources');
  for(const r of p.refs){
   if(!/^PMC\d+$/.test(r.id)||r.url!=='https://pmc.ncbi.nlm.nih.gov/articles/'+r.id+'/'||
     !/^https?:\/\/creativecommons\.org\/licenses\/by\/[234]\.0\/?$/.test(r.license)||!r.loc||!r.excerpt)issues.push(id+' source');
  }
  for(const r of p.related)if(!ids.get(r.id)?.related.some(x=>x.id===id))issues.push(id+' broken_link');
  for(const f of p.figures){
   if(!/^PMC\d+-[\w.-]+\.jpg$/.test(f.name)||!/^https?:\/\/creativecommons\.org\/licenses\/by\/[234]\.0\/?$/.test(f.license)||
     !/^https:\/\/pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC\d+\/figure\/[\w.-]+\/$/.test(f.figure))issues.push(id+' figure');
  }
 }
 return [...new Set(issues)];
}

export function exportWiki(pages=readWiki()){
 pages=annotateWiki(pages);
 const issues=lint(pages);
 if(issues.length)throw Error(issues.join(', '));
 const target=join(root,'output','科学专题Wiki.html');
 const html=wikiHtml(pages,name=>{
  const file=join(root,'output','science-images','thumbs',name);
  if(!fs.existsSync(file))return;
  const b=fs.readFileSync(file);
  if(b.length<=192*1024&&b[0]===255&&b[1]===216)return b;
 });
 fs.mkdirSync(join(root,'output'),{recursive:true});
 save(target,html);
 return {html,revision:digest(html),total:pages.length,sourceCount:new Set(pages.flatMap(x=>x.refs.map(r=>r.id))).size};
}

export async function publishWiki(bundle,{dir=wikiDir,config,upload=uploadFile,create=createWork}={}){
 const cfg=config||await miaodaConfig();
 if(!cfg)throw Error('miaoda_unconfigured');
 const file=join(dir,'miaoda.json');
 const prior=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
 const {html,revision,total,sourceCount}=bundle;
 if(prior.total>total)throw Error('wiki_incomplete');
 if(prior.revision===revision&&prior.site===cfg.baseUrl&&prior.id)return {skipped:true,total};
 const receipt=prior.site===cfg.baseUrl&&prior.revision===revision?prior:{site:cfg.baseUrl,revision,total};
 if(!receipt.htmlUrl){
  const uploaded=await upload(Buffer.from(html),'science-wiki-'+revision.slice(0,14)+'.html','text/html',cfg);
  receipt.htmlUrl=new URL(uploaded.fileUrl,cfg.baseUrl+'/').href;
  if(!receipt.htmlUrl.startsWith('https://'))throw Error('wiki_upload_url');
  save(file,JSON.stringify(receipt));
 }
 const work=await create({
  title:'DR.WU 科学专题 Wiki',type:'科学专题',sourceType:'bot',
  summary:total+' 个专题 · 选读 '+sourceCount+' 篇论文 · 可检索研究发现、不同研究的差异、待验证问题及配图。供内部学习，引用前核对原文。',
  htmlUrl:receipt.htmlUrl,agentRunId:'wiki-'+revision,createdAt:new Date().toISOString()
 },cfg);
 if(!work?.id)throw Error('wiki_receipt');
 save(file,JSON.stringify({...receipt,id:work.id,at:new Date().toISOString()}));
 return {total,sourceCount,skipped:false};
}
