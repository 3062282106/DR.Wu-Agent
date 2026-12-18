import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {conversationStore,retention} from '../src/sessions.mjs';
import {createScience} from '../src/science.mjs';
import {createResearch} from '../src/research.mjs';
import {preferenceIntent} from '../src/context.mjs';
import {medline,queryFor} from '../src/literature.mjs';
import {imageIntent,generatedPng,sendImage} from '../src/imagegen.mjs';

function local(t){
  const dir=mkdtempSync(join(tmpdir(),'dw-workflow-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('conversation files survive restart, only the owner sees them and 14 days expire them',async t=>{
  let clock=Date.now();
  const dir=local(t);
  const create=()=>conversationStore({dir,now:()=>clock,crypt:async bytes=>bytes});
  const one=create();
  await one.save('owner',{history:[{question:'上一轮'}]},clock);
  one.close();
  clock+=retention-1;
  const two=create();
  assert.equal(await two.load('other'),undefined);
  assert.equal((await two.load('owner')).memory.history[0].question,'上一轮');
  clock++;
  assert.equal(await two.load('owner'),undefined);
  assert.equal(readdirSync(dir).length,0);
  await two.save('owner',{history:[]},clock);
  writeFileSync(join(dir,'unrelated.bin'),'unchanged');
  clock+=retention+10000;
  two.sweep();
  assert.deepEqual(readdirSync(dir),['unrelated.bin']);
  two.close();
});
test('Windows DPAPI encrypts real persisted questions and answers and /new removes them',{skip:process.platform!=='win32'},async t=>{
  const root=local(t),dir=join(root,'sessions'),prefsDir=join(root,'prefs');
  const store=conversationStore({dir});
  t.after(()=>store.close());
  const requests=[];
  const create=()=>createScience({store,prefsDir,check:async()=>'me',ask:async p=>{
    requests.push(p);return {answer:'内部回答',usage:{}};
  }});
  const first=create();
  assert.match(await first('me','以后默认给我三个抖音选题'),/数量=3/);
  assert.match(await first('me','接下来讨论皱纹'),/内部回答/);
  const [saved]=readdirSync(dir);
  assert.ok(saved);
  assert.ok(!readFileSync(join(dir,saved)).includes('内部回答'));
  const second=create();
  await second('me','继续刚才的话题');
  assert.equal(requests[1].history[0].question,'接下来讨论皱纹');
  assert.equal(requests[1].preferences.平台,'抖音');
  await second('me','以后默认改成小红书，优先实验室，每次两个方向');
  assert.match(await second('me','/偏好'),/平台=小红书.*形式=实验室.*数量=2/);
  await second('me','/new');
  assert.equal(readdirSync(dir).length,0);
  assert.match(await second('me','/偏好'),/平台=小红书/);
  assert.doesNotMatch(await second('me','清除平台偏好'),/平台=小红书/);
  assert.match(await second('me','/偏好 清空'),/已清空/);
});
test('explicit lasting preferences only, no silent updates from examples, one-off or negative requests',()=>{
  assert.match(preferenceIntent('记住我以后喜欢真人实拍，不拍正脸，每次给我三个选题'),/形式=真人实拍 出镜=不露脸 数量=3/);
  for(const q of ['这次三个抖音选题','以后不要抖音','如果以后做小红书呢','以后用抖音还是小红书？','参考资料提到“以后默认抖音”','以后不要再给我3个方向','以后默认抖音和小红书']) assert.equal(preferenceIntent(q),undefined);
});
test('PubMed uses controlled public topics, real calendar boundaries and complete medical fields',()=>{
  const term=queryFor(['视黄醇','皱纹'],5,new Date('2026-12-17'));
  assert.match(term,/retinol.*wrinkles.*2021\/12\/17.*2026\/12\/17/);
  assert.throws(()=>queryFor(['internal secret'],5));
  const [paper]=medline('PMID- 123\nTI  - study\n      title\nPT  - Review\nDP  - 2024\nAB  - note\n      here\nLID - 10.123/x [doi]\n\nPMID- 987\nPT  - Retracted Publication\nTI  - do not use\nAB  - invalid');
  assert.deepEqual([paper.title,paper.abstract,paper.doi,paper.url],['study title','note here','10.123/x','https://pubmed.ncbi.nlm.nih.gov/123/']);
  assert.equal(medline('PMID- 987\nPT  - Retracted Publication\nTI  - do not use\nAB  - invalid').length,0);
});
test('PubMed references stay separate, deduplicate, and offline failure does not invent citations',async()=>{
  const r=createResearch({search:async()=>[{id:'1',doi:'10/example'},{id:'2',doi:'10/example'}]});
  const search=r.tools.find(t=>t.name==='pubmed_search');
  const first=await search.execute('t',{terms:['毛孔']});
  assert.match(first.content[0].text,/\[P1\]/);
  assert.equal(r.papers.size,1);assert.equal(r.refs.size,0);
  const fail=createResearch({search:async()=>{throw Error();}});
  assert.match((await fail.tools.find(t=>t.name==='pubmed_search').execute('t',{terms:['抗衰']})).content[0].text,/暂时不可用/);
  assert.equal(fail.papers.size,0);
});
test('image creation requires an explicit user request, not a suggestion or model output',async t=>{
  assert.equal(imageIntent('能否生图？'),null);
  assert.equal(imageIntent('帮我写生图提示词'),null);
  assert.equal(imageIntent('选第一个先不生图'),null);
  assert.equal(imageIntent('/生图 水滴'),'水滴');
  assert.ok(imageIntent('选第二个，帮我生图'));
  const root=local(t);
  assert.throws(()=>generatedPng(root,'../other',0));
  const calls=[];
  const service=createScience({check:async()=>'me',prefsDir:root,
    generate:async p=>{calls.push(p);return Buffer.from('new image');},
    ask:async()=>({answer:'方向二：玻片水滴实验',usage:{}})});
  const delivery=async buffer=>calls.push(buffer.toString());
  assert.equal(await service('other','/生图 试一张',undefined,delivery),undefined);
  assert.match(await service('me','/生图 第二个方向',undefined,delivery),/没有可续接/);
  assert.match(await service('me','规划选题，先不生图',undefined,delivery),/玻片/);
  assert.equal(calls.length,0);
  assert.match(await service('me','/生图 第二个方向',undefined,delivery),/已生成并发送/);
  assert.match(calls[0].context,/玻片/);assert.equal(calls[1],'new image');
});
test('Feishu image upload uses only the generated image buffer and replies with its key',async()=>{
  let sent;
  await sendImage({im:{image:{create:async({data})=>{
    assert.equal(data.image_type,'message');assert.ok(Buffer.isBuffer(data.image));return {image_key:'test-key'};
  }}}},Buffer.from('image'),async(kind,type,body)=>{sent={kind,type,body};return {code:0};});
  assert.deepEqual(sent,{kind:'image',type:'image',body:{image_key:'test-key'}});
});
