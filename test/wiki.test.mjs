import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {compile,validate,connect} from '../src/wiki-build.mjs';
import {lint,publishWiki} from '../src/wiki-publish.mjs';
import {wikiHtml} from '../src/wiki-view.mjs';
import {readWiki,wikiSearch,wikiBrief,wikiLink} from '../src/wiki.mjs';
import {createResearch} from '../src/research.mjs';

const dirFor=t=>{
 const dir=mkdtempSync(join(tmpdir(),'science-wiki-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 return dir;
};
const ref=n=>({id:'PMC'+n,title:'Study '+n,doi:'10.1000/'+n,year:'2025',loc:'原文段 9',excerpt:'An excerpt',
 license:'https://creativecommons.org/licenses/by/4.0/',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC'+n+'/'});
const sample=(id='barrier',n=1)=>({
 topic:{id,title:id==='barrier'?'屏障':'其他',keywords:[id],aliases:[],links:id==='barrier'?['hydration']:[]},
 revision:'v1',refs:[ref(n),ref(n+1)],figures:[],matched:2
});
const result=id=>({id,findings:[{text:'研究甲观察现象一',refs:[1]},{text:'研究乙观察现象二',refs:[2]}],
 comparison:{kind:'条件不同',text:'研究甲和研究乙观察时间不同',refs:[1,2]},gap:'观察条件能否统一？'});
test('incremental wiki reuses unchanged analyses, tracks history and preserves coherent pages on failure',async t=>{
 const dir=dirFor(t),sets=[sample(),sample('hydration',4)],calls=[];
 const generate=async arr=>{calls.push(arr.map(a=>a.id));return JSON.stringify(arr.map(a=>result(a.id)))};
 await compile(sets,{dir,generate});
 const pages=readWiki(dir);
 assert.deepEqual(lint(pages),[]);
 assert.equal(pages[1].related[0].id,'barrier');
 assert.match(readFileSync(join(dir,'barrier.md'),'utf8'),/hydration\.md/);
 assert.equal((await compile(sets,{dir,generate})).calls,0);
 sets[1].revision='v2';
 await compile(sets,{dir,generate});
 assert.deepEqual(calls,[['barrier','hydration'],['hydration']]);
 sets[1].revision='v3';
 await assert.rejects(compile(sets,{dir,generate:async()=>'[]'}),/incomplete_refresh/);
 assert.equal(JSON.parse(readFileSync(join(dir,'published.json'))).pages[1].revision,'v2');
});
test('reject fabricated reference numbers, broken links, and non-CC BY excerpts',()=>{
 const r=result('barrier'),s=sample();
 r.comparison.refs=[1,4];
 assert.throws(()=>validate(r,s),/wiki_reference/);
 const p=connect([{...s,analysis:result('barrier')}])[0];
 p.refs[0].license='https://creativecommons.org/licenses/by-nc/4.0/';
 p.related.push({id:'absent'});
 assert.deepEqual(lint([p]),['barrier source','barrier broken_link']);
});
test('Wiki search keeps context bounded, labels citations and respects restricted tools',()=>{
 const p=connect([{...sample(),analysis:result('barrier')}])[0];
 assert.equal(wikiSearch('研究一下屏障',[p])[0].topic.id,'barrier');
 assert.equal(wikiSearch('PMC2',[p]).length,1);
 const other={...p,topic:sample('hydration').topic,analysis:{text:'屏障'}};
 assert.deepEqual(wikiSearch('屏障',[other,p]),[p]);
 assert.deepEqual(wikiSearch('out-of-scope',[p]),[]);
 const brief=wikiBrief(p,r=>r.id);
 assert.deepEqual(brief.comparison.cites,['PMC1','PMC2']);
 assert(!JSON.stringify(brief).includes('An excerpt'));
 assert.equal(createResearch({books:{},question:'屏障'}).tools.filter(x=>x.name==='wiki_search').length,1);
 for(const question of ['','/搜索 屏障','/文献 TEWL'])assert(!createResearch({books:{},question}).tools.some(x=>x.name==='wiki_search'));
 p.refs[0].excerpt='<script>alert(1)</script>';
 assert.doesNotMatch(wikiHtml([p]),/<script>alert/);
});
test('a successful Wiki upload is reused on retry and publication is idempotent',async t=>{
 const dir=dirFor(t);
 let uploads=0,creates=0;
 const opt={dir,config:{baseUrl:'https://x.feishuapp.com/app/test'},
  upload:async()=>{uploads++;return {fileUrl:'/a.html'}},
  create:async()=>{if(++creates===1)throw Error('timeout');return {id:'w'}}};
 const bundle={html:'html',revision:'rev',total:3,sourceCount:9};
 await assert.rejects(publishWiki(bundle,opt),/timeout/);
 assert.equal(wikiLink(dir),'');
 await publishWiki(bundle,opt);
 assert.equal((await publishWiki(bundle,opt)).skipped,true);
 assert.equal(wikiLink(dir),'https://x.feishuapp.com/a.html');
 assert.deepEqual([uploads,creates],[1,2]);
 writeFileSync(join(dir,'miaoda.json'),JSON.stringify({id:'w',site:opt.config.baseUrl,htmlUrl:'https://x.feishuapp.com/a.html?private=value'}));
 assert.equal(wikiLink(dir),'');
});
