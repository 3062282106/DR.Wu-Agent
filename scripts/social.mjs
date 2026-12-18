import {rank} from '../src/social.mjs';
import {rows,append} from '../src/intake.mjs';
import {readFileSync} from 'node:fs';
const selected=rank(JSON.parse(readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'')));
console.log('候选数',selected.length);
if(process.argv.includes('--apply')){
 const name='社媒爆款库',old=await rows(name);
 for(const row of selected)if(!old.some(r=>r.来源编号===row.来源编号||r.原始链接===row.原始链接))await append(name,row,'来源编号');
}else console.table(selected.map(r=>[r.素材标题,r.比较分组,r.同组百分位]));
