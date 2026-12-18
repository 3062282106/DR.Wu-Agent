import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneData,sceneFile} from '../src/scene.mjs';
import {openAlex} from '../src/literature.mjs';
import {webResults,publicQuery} from '../src/web.mjs';
import {createResearch} from '../src/research.mjs';
import {createScience} from '../src/science.mjs';
const o={shape:'sphere',color:'#012abc',at:[0,0,0],to:[1,0,0],size:[1,1,1]};
const s={title:'水滴',before:'左',after:'右',note:'移动',objects:[o]};
test('scene only takes bounded geometry, strips active content',async()=>{
 for(const obj of [{at:[100,0,1]},{shape:'script'},{to:o.at},{size:[0,0,0]}])
   assert.throws(()=>sceneData({...s,objects:[{...o,...obj}]}));
 const file=await sceneFile({...s,note:'</script><script>alert(22)</script>',url:'bad.example'});
 assert.ok(file.includes('canvas'));
 assert.ok(!file.includes('</script><script>alert(22)'));
 assert.ok(!file.includes('bad.example'));
});
test('generated scene is delivered as HTML via science, not image',async()=>{
 let file;
 const run=createScience({check:async()=>'u',ask:async()=>({answer:JSON.stringify(s)})});
 const reply=await run('u','/交互 水滴移动',undefined,undefined,{actor:'u',gloss:async f=>{file=f}});
 assert.match(reply,/已发送/);
 assert.ok(file.includes('<!doctype html>'));
});
test('OpenAlex reconstructs ordered abstract, normalizes identifiers',async()=>{
 const [r]=await openAlex({terms:['皮肤']},undefined,async u=>{
  assert.equal(u.hostname,'api.openalex.org');
  return {ok:true,json:async()=>({results:[{title:'Skin optics',id:'https://openalex.org/W1',ids:{pmid:'https://pubmed.ncbi.nlm.nih.gov/23/'},doi:'https://doi.org/10.1/abc',abstract_inverted_index:{study:[1],Skin:[0]}}]})};
 });
 assert.equal(r.id,'23');assert.equal(r.abstract,'Skin study');assert.equal(r.doi,'10.1/abc');
});
test('web rejects unrelated terms and non-public links',()=>{
 assert.throws(()=>publicQuery('private','IFSCC 2026'));
 assert.throws(()=>publicQuery('123456789','123456789'));
 const rows=['https://127.0.0.1','http://x.com','https://example.feishu.cn','https://ifscc.org/news'];
 assert.equal(webResults(JSON.stringify(rows.map(url=>({url,title:'t',summary:'s'})))).length,1);
});
test('web citations and strict literature scope',async()=>{
 const r=createResearch({question:'/搜索 IFSCC 2026',web:async()=>[{url:'https://ifscc.org/',title:'IFSCC',summary:'test'}]});
 const t=r.tools.find(t=>t.name==='web_search');
 assert.match((await t.execute('id',{query:'IFSCC 2026'})).content[0].text,/W1/);
 assert.equal(r.pages.size,1);
 assert.ok(!createResearch({question:'/文献 皮肤'}).tools.some(t=>t.name==='web_search'));
});
