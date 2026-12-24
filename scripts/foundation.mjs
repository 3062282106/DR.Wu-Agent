import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {load} from 'cheerio';
import {foundation,foundationFile} from '../src/foundation.mjs';
import {bookConfig,openBooks} from '../src/books.mjs';
import {parseFile,toPassages} from './acquire-books.mjs';
const db=foundation(foundationFile,true),dir='local/open/',inbox='local/approved-books/';
for(const path of [dir,inbox])fs.mkdirSync(path,{recursive:true});
const digest=b=>createHash('sha256').update(b).digest('hex');
const clean=s=>s.replace(/\s+/g,' ').trim();
let changed=0;
for(const f of fs.readdirSync(dir).filter(x=>/^PMC\d+\.xml$/.test(x))){
 try{
 const id=f.slice(0,-4),xml=fs.readFileSync(dir+f,'utf8'),hash=digest("fig3:"+xml);
 if(db.known(id,hash))continue;
 const p=JSON.parse(fs.readFileSync(dir+id+'.json'));
 const $=load(xml,{xmlMode:true}),m=$('article > front > article-meta').first();
 const license=m.find('permissions license').toString().match(/https?:\/\/creativecommons\.org\/licenses\/by\/[234]\.0\//)?.[0];
 if(!license||p.license!=='cc by'||p.pmcid!==id||m.find('article-id[pub-id-type="doi"]').first().text().trim().toLowerCase()!==p.doi.toLowerCase()||!xml.includes('</article>'))throw Error('identity/license');
 const blocks=[];let figureCount=0;
 $('article > body').first().find('p,fig,table-wrap').each((_,el)=>{
 const node=$(el);if(node.parents('fig,table-wrap').length||(el.tagName==='p'&&node.parents('p').length))return;
 const caption=el.tagName!=='p',chapter=node.parents('sec').get().reverse().map(e=>clean($(e).children('title').first().text())).filter(Boolean).join(' / ')||'正文';
 const label=caption?node.children('label').text():'';
 const text=clean(caption?node.children('caption').text():node.clone().find('fig,table-wrap').remove().end().text());
 if(text.length<20)return;
 const figure=el.tagName==='fig'&&/^[\w.-]+$/.test(node.attr('id')||'')?'https://pmc.ncbi.nlm.nih.gov/articles/'+id+'/figure/'+node.attr('id')+'/':undefined;
 if(figure)figureCount++;
 for(let i=0;i<text.length;i+=1250)blocks.push({chapter:chapter+(caption?' · Figure/Table 图注 '+label:''),page:'正文段 '+(blocks.length+1),text:text.slice(i,i+1250),caption,figure});
 });
 if(blocks.reduce((n,b)=>n+b.text.length,0)<2500)throw Error('partial');
 db.put({id,title:clean(p.title),doi:p.doi,year:p.pubYear,authors:p.authorString?.slice(0,180),license,url:'https://pmc.ncbi.nlm.nih.gov/articles/'+id+'/',kind:'开放论文',figureCount,review:/review/i.test(p.pubTypeList?.pubType?.join()||'')},hash,blocks);changed++;
 }catch(e){console.log(f,e.message)}
}
console.log({changed,docs:db.list().length,blocks:db.list().reduce((n,b)=>n+b.count,0)});
db.close();
const pdfs=fs.readdirSync(inbox).filter(x=>/\.pdf$/i.test(x));
if(pdfs.length){
 const books=openBooks(bookConfig());
 await books.sync();
 for(const f of pdfs)try{
 const id=f.slice(0,-4),item=books.edition(id);
 if(!item||!/^BK-[a-f0-9]{16}$/.test(id))throw Error('请以书目编号命名');
 const hash=digest(fs.readFileSync(inbox+f)),stamp=inbox+id+'.sha256';
 if(fs.existsSync(stamp)&&fs.readFileSync(stamp,'utf8')===hash&&books.search(id,1)[0]?.text)continue;
 const parsed=await parseFile(inbox+f,'pdf','');
 if(parsed.pages.filter(p=>p.lines.join('').length<50).length>Math.floor(parsed.pages.length*.1)||parsed.pages.reduce((n,p)=>n+p.lines.join('').length,0)<1800)throw Error('可能有扫描页或空白页，需复核');
 const entry={id,title:item.title,fullTextUrl:books.search(id,1)[0].locations[0].url.split('&range=')[0]+'#'+id};
 let chapter=item.title;
 const passages=parsed.pages.flatMap(p=>{
 const heading=p.lines.find(x=>/^(第[一二三四五六七八九十百\d]+章|chapter\s+\d+)/i.test(x)&&x.length<90);
 if(heading)chapter=heading;
 return toPassages({...entry,chapter},{kind:'pdf',pages:[p]})
 });
 if(!passages.length)throw Error('没有可用文本');
 books.importPassages(passages,{replaceSource:true});
 fs.writeFileSync(stamp,hash);console.log(id,passages.length)
 }catch(e){console.log(f,e.message)}
 books.close()
}
