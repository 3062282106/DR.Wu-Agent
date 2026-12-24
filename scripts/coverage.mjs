import fs from 'node:fs';
import {foundation} from '../src/foundation.mjs';
import {bookConfig,openBooks,consolidate} from '../src/books.mjs';
const books=openBooks(bookConfig()),catalog=consolidate(books.snapshot().rows),db=foundation();
const map=JSON.parse(fs.readFileSync('local/science-topics.json'));
const lines=['# 指定书目与开放资料对照表','','按指定书目逐项选取主题词，在本机开放库检索。链接为相关知识线索，未核对具体论点，不代表取得指定版本，也不代表覆盖整书。','', '| 方向 | 指定书目 | 指定正文 | 检索主题 | 开放资料候选 |','|---|---|---|---|---|'];
const escape=t=>t.replaceAll('|','／').replaceAll('[','［').replaceAll(']','］');
let n=0;
for(const x of catalog){
 const q=map[x.id],hits=q?db.search(q):[];
 if(hits.length)n++;
 const links=hits.slice(0,2).map(h=>'['+escape(h.title)+']('+h.url+')').join('<br>');
 lines.push('| '+[x.locations[0].subject,escape(x.title),books.search(x.id,1)[0]?.text?'有，待核实':'缺',q||'待配主题',links||'待补'].join(' | ')+' |')
}
fs.writeFileSync('output/指定书目与开放资料对照表.md',lines.join('\n'));
console.log(n,catalog.length);db.close();books.close()
