import test from 'node:test';
import assert from 'node:assert/strict';
import {openBooks,passageHash} from '../src/books.mjs';
import {createScience} from '../src/science.mjs';
import {createResearch} from '../src/research.mjs';

function setup(t){
 const cfg={token:'sample',sheets:{a:'药学',b:'皮肤医学'}};
 const base=[1,'教材','示例教材','第1版','作者','甲社',2020,'基础',''];
 const data={a:[base,[...base.slice(0,3),'第2版',...base.slice(4)]],
  b:[[...base],[2,'指南/共识','示例指南'],[3,'书','示例教材：Example Chapter','','','甲社','','','章节条目']]};
 const state={rev:1,pages:0,reads:0,now:10};
 const read=async (token,id,range)=>{
  assert.equal(token,cfg.token);
  if(state.denied)throw Error('denied');
  if(!id){
   state.reads++;
   return {token,revision:state.rev,sheets:Object.keys(data).map(k=>({sheet_id:k,sheet_name:cfg.sheets[k],row_count:3+data[k].length}))};
  }
  state.pages++;
  const headers=['序号','类别','教材名称','版本','作者/主编','出版社','年份','所属系列/方向','备注'];
  const rows=[[],['共 8 条'],state.badHeader?[]:headers,...data[id]];
  const [,first,last]=range.match(/^A(\d+):I(\d+)$/);
  const cells=rows.slice(first-1,+last).map(row=>Array.from({length:9},(_,j)=>({value:row[j]})));
  return {revision:state.rev+(state.drift&&id==='b'?1:0),ranges:[{cells,actual_range:range,truncated:state.short,
   row_indices:cells.map((_,i)=>+first+i),col_indices:[...'ABCDEFGHI']}]};
 };
 const books=openBooks(cfg,{file:':memory:',read,now:()=>state.now});
 t.after(()=>books.close());
 return {state,data,books};
}
test('shared refresh deduplicates identical editions across sheets and tracks moves and revisions',async t=>{
 const {books,state,data}=setup(t);
 await Promise.all([books.sync(),books.sync()]);
 assert.equal(state.pages,2);
 const first=books.search('第1版')[0];
 assert.equal(first.locations.length,2);
 assert.match(first.locations[0].url,/sheet=a&range=C4$/);
 assert.equal(books.stats().editions,4);
 assert.equal(books.search('指南')[0].kind,'指南或共识');
 assert.equal(books.search('example chapter')[0].parentCandidate,undefined);
 await books.sync();assert.equal(state.reads,1);
 await books.sync(true);assert.equal(state.pages,2);
 state.now+=300001;state.rev++;
 data.a.reverse();
 data.a[0][3]='第3版';
 data.a.push([3,'书','另一本书']);
 data.b.splice(1,1);
 const snap=await books.sync();
 assert.deepEqual(snap.changes.map(x=>x.type),['修改','新增','移出']);
 assert.equal(books.snapshot(1).rows[1].edition,'第2版');
 assert.equal(books.search('第1版')[0].id,first.id);
 assert.equal(books.search('第1版')[0].locations[0].row,5);
 assert.equal(books.search('第2版').length,0);
});
test('a partial page, schema change or revision drift cannot replace the last good snapshot',async t=>{
 const {books,state,data}=setup(t);
 await books.sync();state.rev++;
 for(const key of ['short','badHeader','drift','denied']){
  state[key]=true;
  await assert.rejects(books.sync(true));
  assert.equal(books.stats().revision,1);
  state[key]=false;
 }
 data.a.push(...Array.from({length:200},(_,i)=>[i+3,'书','书目'+i]));
 await books.sync();
 assert.equal(books.stats().rows,205);
 assert.equal(books.search('书目199')[0].locations[0].row,205);
});
test('FTS connects approved passages to editions and references and rejects stale review',async t=>{
 const {books,data,state}=setup(t);
 await books.sync();
 const book=books.search('第2版')[0].id;
 const guide=books.search('指南')[0].id;
 const p={teamApproved:true,book,chapter:'示例章',page:'25',text:'检索用样本 skin surface',related:[guide,'PMID:12345','DOI:10.1234/abc']};
 assert.throws(()=>books.importPassages([p,{...p,teamApproved:false}]),/not_approved/);
 assert.equal(books.stats().passages,0);
 assert.throws(()=>books.importPassages([p,p]),/duplicate_locator/);
 books.importPassages([p]);
 for(const q of ['检索用','skin surface','示例教材 样本','PMID:12345','DOI:10.1234/abc',book]){
  const hit=books.search(q)[0];
  assert.equal(hit.status,'已有正文，未核实',q);
  assert.deepEqual(hit.related,p.related);
 }
 assert.deepEqual(books.search('")*'),[]);
 const reviewed={...p,verifiedHash:passageHash(p)};
 books.importPassages([reviewed]);
 assert.throws(()=>books.importPassages([{...reviewed,text:'变更'}]),/review_changed/);
 assert.equal(books.search('样本')[0].status,'已核实片段');
 assert.equal(books.stats().verified,1);
 data.a[1][3]='修订版';state.rev++;
 await books.sync(true);
 assert.equal(books.stats().verified,0);
 assert.equal(books.search('样本').length,0);
 assert.equal(books.search('修订版')[0].status,'仅书目');
});
test('bot shortcuts skip model, search returns grounded references and honors restricted scopes',async t=>{
 const {books,state}=setup(t);
 let calls=0;
 const service=createScience({books,check:async()=>'me',ask:async(payload,_,r)=>{
  calls++;
  const tool=r.tools.find(t=>t.name==='book_search');
  if(calls>1)return {answer:tool?'泄露':'限定查询'};
  const {content}=await tool.execute('a',{query:'第1版'});
  const hit=JSON.parse(content[0].text).results[0];
  assert.equal(hit.status,'仅书目');
  assert.equal(hit.text,undefined);
  assert.equal(hit.locations,undefined);
  return {answer:'可查 [B1]，尚无正文。'};
 }});
 assert.match(await service('me','教材库状态'),/5 条记录，合并后 4 项/);
 assert.match(await service('me','查书目 示例指南'),/仅书目.*皮肤医学第5行/);
 assert.match(await service('me','刷新教材库'),/管理员私聊/);
 assert.equal(calls,0);
 assert.match(await service('me','有什么教材可参考'),/教材与指南索引\n\[B1\].*第1版.*药学第4行、皮肤医学第4行.*清单 r1/);
 assert.equal(await service('me','/文献 皮肤'),'限定查询');
 state.denied=true;
 assert.match(await service('me','刷新教材库',null,null,{admin:true}),/未使用旧索引/);
 assert.match(await service('me','查书目 示例指南'),/未使用旧索引/);
 const research=createResearch({books});
 await assert.rejects(research.tools.find(t=>t.name==='book_search').execute('x',{query:'指南'}),/source_blocked/);
});

test('catalog links can be traced both ways without inventing passages or confirming candidate chapters',async t=>{
 const {books,data}=setup(t);
 data.a.pop();
 await books.sync();
 const book=books.search('第1版')[0].id;
 const guide=books.search('指南')[0].id;
 const chapter=books.search('chapter')[0];
 assert.equal(chapter.parentCandidate,book);
 assert.deepEqual(books.search(book)[0].chapterCandidates,[chapter.id]);
 books.link([{book,related:[guide,'PMID:12345']}]);
 assert.deepEqual(books.search(guide)[0].related,[book]);
 assert.equal(books.search('PMID:12345')[0].id,book);
 assert.equal(books.search(book)[0].status,'仅书目');
 assert.throws(()=>books.link([{book,related:['BK-unknown']}]),/books_relation/);
 assert.equal(books.stats().passages,0);
});
