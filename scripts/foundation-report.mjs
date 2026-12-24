import fs from 'node:fs';
import {foundation} from '../src/foundation.mjs';
import {bookConfig,openBooks,consolidate} from '../src/books.mjs';
const db=foundation(),papers=db.list(),books=openBooks(bookConfig());
const catalog=consolidate(books.snapshot().rows),stats=books.stats();
const items=catalog.map(x=>[x.title,[x.edition,x.year,x.publisher,x.id].filter(Boolean).join(' · '),books.search(x.id,1)[0]?.text?'待核实正文':'待补原文']);
books.close();db.close();
const ready=items.filter(x=>x[2]==='待核实正文').length;
const chapters=papers.filter(x=>x.kind==='开放教材章节').length;
const summary='指定资料 '+ready+' / '+items.length+' 份有正文 · 补充教材 '+chapters+' 节 · 开放论文 '+(papers.length-chapters)+' 篇 · 开放库分段 '+papers.reduce((n,x)=>n+x.count,0)+' · 清单 r'+stats.revision;
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const rows=[...papers.map(x=>[x.title,[x.year,x.id,x.doi,'CC BY'].join(' · '),x.kind,x.url]),...items];
const html=`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>科传资料目录</title>
<style>body{font:16px/1.6 system-ui;color:#183d40;background:#f5f8f7;max-width:960px;margin:5vh auto;padding:0 4%}input,select,article{border:1px solid #dae6e2;background:white;padding:13px;border-radius:9px;font:inherit;color:inherit}article{margin:10px 0;overflow-wrap:anywhere}small,p{color:#52706b}a,b{color:#09685f}header{position:sticky;top:0;padding:12px 0;background:#f5f8f7}input{width:52%}</style>
<h1>科传资料目录</h1><p>${summary}</p><header><input placeholder="搜索标题、出版社、DOI 或编号"><select><option value="">全部资料</option><option>开放教材章节</option><option>开放论文</option><option>待核实正文</option><option>待补原文</option></select> <span></span></header>
${rows.map(([t,m,k,u])=>'<article><small>'+k+'</small><br><b>'+esc(t)+'</b><br><small>'+esc(m)+'</small> '+(u?'<a href="'+u+'" target="_blank" rel="noopener">原文 ↗</a>':'')+'</article>').join('')}
<script>const q=document.querySelector('input'),s=document.querySelector('select');function update(){let n=0;for(const a of document.querySelectorAll('article')){a.hidden=(s.value&&a.firstChild.textContent!==s.value)||!a.textContent.toLowerCase().includes(q.value.trim().toLowerCase());if(!a.hidden)n++}document.querySelector('span').textContent=n+' 条'}q.oninput=s.onchange=update;update()</script></html>`;
fs.mkdirSync('output',{recursive:true});fs.writeFileSync('output/科传资料目录.html',html);console.log(summary);
if(process.argv.includes('--sync'))await import('./sync-cloud-library.mjs');
