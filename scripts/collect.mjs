import {collectGroup,mergePapers} from '../src/articles.mjs';
import {evidence,nextCheckpoint} from '../src/evidence.mjs';
import {seed,rows,append,refreshDigest} from '../src/intake.mjs';
import {batchPubmed,pubmedSnapshot,historyPages} from '../src/literature.mjs';
import {home} from '../src/bridge.mjs';
import {readFileSync,existsSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
const write=process.argv.includes('--apply');
const daily=process.argv.includes('--daily');
const path=join(home,daily?'literature-daily.json':'pubmed-checkpoint.json');
const state=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{};
const name='文献研究库';
const existing=await rows(name);
const norm=v=>String(v||'').trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi.org\//,'');
const seen=new Set(existing.flatMap(r=>[norm(r.DOI),r.PMID,r.来源编号]).filter(Boolean));
const backfill=process.argv.includes('--backfill');
if(backfill&&daily)throw Error('incompatible_modes');
const pendingPath=join(home,'pubmed-history.json');
const pending=backfill&&write&&existsSync(pendingPath)?JSON.parse(readFileSync(pendingPath,'utf8')):{};
function save(){
 if(!write)return;
 writeFileSync(pendingPath+'.tmp',JSON.stringify(pending));
 renameSync(pendingPath+'.tmp',pendingPath);
}
let added=0;
const groups=[['杏仁酸','粉刺'],['粗糙度','成像','皮肤'],['毛孔','皮脂','皮肤']];
if(daily)groups.push(['屏障','保湿','外用'],['抗衰','皱纹','外用'],['拉曼','皮肤','外用']);
let gaps=0;
for(const terms of groups){
 const key=terms.join(' '),start=new Date(),since=state[key];
 if(backfill){
  pending[key]??=await pubmedSnapshot(terms);
  save();
  console.log(key,'待扫描 PMID',pending[key].length);
 }
 let merged;
 if(daily){
  const from=new Date(+start-14*86400000).toISOString().slice(0,10);
  const dates=state[key]??={PubMed:from,'Europe PMC':from,OpenAlex:from};
  const {records,coverage}=await collectGroup(terms,dates);
  for(const [source,status] of Object.entries(coverage)){
   dates[source]=nextCheckpoint(dates[source],status,+start);
   if(status.failed||!status.complete){gaps++;console.warn(key,source,'窗口待补齐');}
  }
  merged=[{records:mergePapers(records),complete:true}];
 }
 const pages=daily?merged:backfill?historyPages(pending[key]):[await batchPubmed(terms,since,since?200:30)];
 for await(const {records,complete,remaining} of pages){
 for(const p of records){
  const pmid=/^\d+$/.test(p.id)?p.id:undefined;
  const code=pmid?'PM-'+p.id:'EXT-'+p.id;
  if((!pmid&&!p.doi)||seen.has(code)||seen.has(p.id)||seen.has(norm(p.doi))||
     !/(clinical trial|randomi[sz]ed)/i.test(p.types.join()+(daily?' '+p.title:''))||
     !/skin|acne/i.test(p.title)||/\b(oral|isotretinoin|laser|surgery|injection|supplement|ingestion|dietary|intake|oral supplementation)\b/i.test(p.title) ||
     !/topical|cream|serum|split.face|moisturiz|applied to/i.test(p.abstract+' '+p.title))continue;
  if(write)await append(name,{论文标题:p.title,来源编号:code,发表日期:p.date,期刊:p.journal,PMID:pmid,DOI:p.doi,原始链接:p.url,研究类型:p.types.join(' / '),观察方法:(daily?p.sources.join(' / ')+' · ':'')+key+'（检索词）',证据范围:'仅摘要元数据，'+evidence(p),局限与待核项:'不能外推为达尔肤产品效果，待核实全文、对照和适用对象',入库时间:start.toISOString()},'来源编号');
  seen.add(p.id);if(p.doi)seen.add(norm(p.doi));added++;
  console.log(p.id,p.title);
 }
 if(backfill){pending[key]=remaining;save();continue;}
 if(daily)continue;
 if(!since || complete)state[key]=new Date(+start-3*86400000).toISOString().slice(0,10);
 else console.warn('增量超出上限，保留旧检查点',key);
 console.log(key,records.length,complete?'检索完成':'仅覆盖最近一批');
 }
}
console.log('新增论文',added);
if(backfill){
 if(write){for(const k of Object.keys(pending))delete pending[k];save();}
}else{
if(write){writeFileSync(path+'.tmp',JSON.stringify(state));renameSync(path+'.tmp',path);}
if(!daily)await seed(write);
if(write&&!daily)await refreshDigest();
if(gaps)process.exitCode=1;
}
