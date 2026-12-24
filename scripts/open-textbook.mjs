import fs from 'node:fs';
import {load} from 'cheerio';
import {createHash} from 'node:crypto';
import {foundation,foundationFile} from '../src/foundation.mjs';
const books=[
 ['anatomy-physiology','6f01e267ceaa69f1dfcb54f30a34dfd9d49041cd','anatomy-and-physiology-2e'],
 ['biology-bundle','141ea7562aeccd7ac5ab6da3039d1acd03c56901','biology-2e'],
 ['chemistry-bundle','7226ca552f2687302b8aa68465f54ddb556f7401','chemistry-2e'],
 ['statistics','7d20d48ce0605348f4cfc3c9f78ab17eb2e2120a','statistics']
];
for(const [name,rev,slug] of books){
const repo='openstax/osbooks-'+name,dir='local/openstax/'+rev+'/';
fs.mkdirSync(dir,{recursive:true});
async function get(path){
 const f=dir+path.replaceAll('/','-');
 if(fs.existsSync(f))return fs.readFileSync(f,'utf8');
 const r=await fetch('https://raw.githubusercontent.com/'+repo+'/'+rev+'/'+path,{signal:AbortSignal.timeout(22000)});
 if(!r.ok)throw Error(String(r.status));
 const xml=await r.text();
 if(!/<\/(document|col:collection)>\s*$/.test(xml))throw Error('partial');
 fs.writeFileSync(f,xml);return xml
}
const catalog=await get('collections/'+slug+'.collection.xml');
if(!catalog.includes('md:license url="http://creativecommons.org/licenses/by/4.0/"'))throw Error('license');
const doc=load(catalog,{xmlMode:true});
const bookTitle=doc('metadata').first().find('md\\:title').first().text();
if(!bookTitle)throw Error('missing title');
const queue=[];
doc('col\\:subcollection').each((_,e)=>{
 const chapter=doc(e).children('md\\:title').text().trim();
 if(!chapter||slug==='biology-2e'&&!/^(The Study of Life|The Chemical Foundation of Life|Biological Macromolecules|Cell Structure|Structure and Function of Plasma Membranes|Metabolism|Cellular Respiration|Cell Communication|Cell Reproduction|Meiosis and Sexual Reproduction|Modern Understandings of Inheritance|DNA Structure and Function|Genes and Proteins|Gene Expression)$/.test(chapter))return;
 doc(e).children('col\\:content').children('col\\:module').each((_,m)=>{
 const key=doc(m).attr('document');if(/^m[0-9]+$/.test(key))queue.push([key,chapter])
 })
});
if(!queue.length)throw Error('missing modules');
console.log(bookTitle,queue.length);
const db=foundation(foundationFile,true);
async function run(){while(queue.length){
 const [key,chapter]=queue.shift(),id='OS-'+(name==='anatomy-physiology'?'':slug+'-')+key,path='modules/'+key+'/index.cnxml';
 try{
 const xml=await get(path),hash=createHash('sha256').update(chapter+xml).digest('hex');
 if(db.known(id,hash))continue;
 const $=load(xml,{xmlMode:true}),blocks=[],clean=s=>s.replace(/\s+/g,' ').trim();
 if($('metadata').text().indexOf(key)<0||/<md:license[^>]+by-nc/.test(xml))throw Error('metadata');
 $('document > content para,document > content caption').each((_,e)=>{
 const n=$(e);if(n.parents('para,caption').length)return;
 const text=clean(n.text());if(text.length<25)return;
 for(let i=0;i<text.length;i+=1200)blocks.push({chapter:chapter+' / '+n.closest('section').children('title').first().text()+(e.tagName==='caption'?' Figure 图注':''),page:key+' ¶'+(blocks.length+1),text:text.slice(i,i+1200),caption:e.tagName==='caption'})
 });
 if(!blocks.length&&slug==='statistics')$('document > content list > item').each((_,e)=>{
 const n=$(e),text=clean(n.clone().children('list').remove().end().text());
 if(text.length>=25)blocks.push({chapter:chapter+' / '+n.parent().children('title').first().text(),page:key+' ¶'+(blocks.length+1),text:text.slice(0,1200)})
 });
 db.put({id,title:'OpenStax '+bookTitle+' · '+clean($('document > title').text()),authors:'OpenStax, Rice University',license:'https://creativecommons.org/licenses/by/4.0/',kind:'开放教材章节',url:'https://github.com/'+repo+'/blob/'+rev+'/'+path},hash,blocks);
 }catch(e){console.log(key,e.message)}
}}
await Promise.all([run(),run(),run()]);console.log(db.list().filter(x=>x.id.startsWith('OS-')).length);db.close()
}
