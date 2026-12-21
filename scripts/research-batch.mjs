import {collectGroup,mergePapers,readArticle} from '../src/articles.mjs';
import {evidence,nextCheckpoint} from "../src/evidence.mjs";
import {existsSync,readFileSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
const groups=[['杏仁酸','粉刺'],['粗糙度','成像','皮肤'],['毛孔','皮脂','皮肤'],['屏障','保湿','外用']];
const file='output/research-index.json';
const prior=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{dates:{},candidates:[]};
const rows=[],failures=[],dates=prior.dates,truncated=[];
const now=Date.now(),initial=new Date(now-14*86400000).toISOString().slice(0,10);
const sample=process.argv.includes('--sample');

for(const terms of groups){
 const key=terms.join(' ');
 const since=dates[key]??={PubMed:initial,'Europe PMC':initial,OpenAlex:initial};
 const {failed,records,coverage}=await collectGroup(terms,sample?{}:since);
 if(!sample)for(const [name,status] of Object.entries(coverage)){
   since[name]=nextCheckpoint(since[name],status,now);
   if(!status.failed&&!status.complete)truncated.push({key,name});
 }
 console.log(terms.join(' '),records.length,failed);
 failures.push(...failed.map(source=>({source,terms})));
 rows.push(...records);
}
if(failures.length===groups.length*3)throw Error('no sources');
const list=mergePapers([...rows,...(sample?[]:prior.candidates)]);
for(const p of list)p.screening=evidence(p);
mkdirSync('output',{recursive:true});
const path='output/research-'+Date.now()+'.json';
let count=0,attempts=0;
for(const p of list.filter(x=>!x.sections&&x.pmcid&&/skin|acne|topical|moistur/i.test(x.title))){
 if(count>=6||attempts++>=12)break;
 try{p.sections=await readArticle(p.pmcid);count++;console.log(p.pmcid,p.sections.figures.length)}
 catch{p.textUnavailable=true}
 await wait(500);
}
writeFileSync(path+'.tmp',JSON.stringify({groups,failures,truncated,dates,candidates:list},null,2));
renameSync(path+'.tmp',path);console.log(path,rows.length,list.length,count);

if(!sample){writeFileSync(file+'.tmp',readFileSync(path));renameSync(file+'.tmp',file)}
console.log('incomplete windows',truncated.length);
