import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {library} from '../src/library.mjs';
import {imagePrompt} from '../src/imagegen.mjs';
import {createScience} from '../src/science.mjs';
import {provision,schema,parseToken} from '../scripts/init-library.mjs';

function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'dw-lib-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const state={dir,writes:0,rows:[
    {record_id:'recA',fields:{创意标题:'水滴微距',使用状态:['待使用'],拍摄方法:'平视镜头'}},
    {record_id:'recB',fields:{创意标题:'仪器观察',使用状态:['待使用'],拍摄方法:'固定位置'}},
    {record_id:'recC',fields:{创意标题:'旧题',使用状态:['已使用']}},
    {record_id:'recD',fields:{创意标题:'待定',使用状态:['待核实']}}
  ]};
  const api={
    async listRecords(base,table,{filter,limit,offset=0}){
      assert.equal(base,'appA');assert.equal(table,'tblA');
      assert.deepEqual(filter,{logic:'and',conditions:[['使用状态','intersects',['待使用']]]});
      const page=state.rows.slice(offset,offset+limit);
      return {items:page,has_more:offset+page.length<state.rows.length,next_offset:offset+page.length};
    },
    async getRecord(base,table,id){
      assert.equal(base,'appA');assert.equal(table,'tblA');
      return state.rows.find(r=>r.record_id===id);
    },
    async updateRecord(base,table,id,fields){
      assert.equal(base,'appA');assert.equal(table,'tblA');
      const record=state.rows.find(r=>r.record_id===id);
      if(state.offline) throw Error('network');
      state.writes++;
      Object.assign(record.fields,fields);
      if(state.lostAck) throw Error('lost_ack');
      return {record_id:id};
    }
  };
  state.db=library({dir,api,config:{base:'appA',tables:{可视化灵感库:'tblA'}}});
  state.respond=createScience({prefsDir:dir,check:async()=>'owner',openLibrary:()=>state.db,
    generate:async input=>{state.input=input;if(state.fail) throw Error('fail');return Buffer.from('img');},
    ask:async()=>({answer:'已了解',usage:{}})});
  state.run=q=>state.respond('owner',q,undefined,async()=>{if(state.uploadFail) throw Error('upload');});
  return state;
}
test('no mandatory caption in new image prompts',()=>{
  const prompt=imagePrompt({brief:'水滴'});
  assert.doesNotMatch(prompt,/AI 示意|非实测/);
  assert.match(prompt,/默认无字/);
});
test('only the chosen idea changes after successful generation, even if delivery fails',async t=>{
  const s=setup(t);
  const answer=await s.run('/灵感');
  assert.match(answer,/仪器观察/);assert.doesNotMatch(answer,/旧题|待定/);
  assert.equal(s.writes,0);
  assert.match(await s.run('/同步'),/没有待处理记录/);
  s.fail=true;
  assert.match(await s.run('/生图 第二个方向'),/没有返回可用图片/);
  assert.equal(s.writes,0);
  s.fail=false;s.uploadFail=true;
  assert.match(await s.run('/生图 灵感2，竖版'),/回传飞书[\s\S]*已使用/);
  assert.equal(s.writes,1);
  assert.match(s.input.context,/固定位置/);
  assert.doesNotMatch(s.input.context,/水滴微距/);
  assert.deepEqual(s.rows[0].fields.使用状态,['待使用']);
  assert.ok(s.rows[1].fields.Demo编号);
  assert.ok(s.rows[1].fields.使用时间);
  assert.match(await s.run('/生图 灵感2'),/已变动/);
  assert.doesNotMatch(await s.run('/灵感'),/仪器观察/);
});
test('failed sync retries only the state change, lost acknowledgement is idempotent',async t=>{
  for(const type of ['offline','lostAck']){
    const s=setup(t);
    const ref=(await s.db.list('微距'))[0];
    s[type]=true;
    await assert.rejects(s.db.mark('owner',ref));
    assert.deepEqual(await s.db.list('微距'),[]);
    await assert.rejects(s.db.ready(ref),/idea_pending/);
    const file=readdirSync(s.dir)[0];
    assert.doesNotMatch(readFileSync(join(s.dir,file),'utf8'),/水滴|owner|平视/);
    s[type]=false;
    await s.db.flush('other');
    assert.equal(readdirSync(s.dir).length,1);
    assert.equal(await s.db.flush('owner'),true);
    assert.equal(s.writes,1);
    assert.equal(readdirSync(s.dir).length,0);
  }
});
test('object-shaped select values and /同步 flush message work cleanly',async t=>{
  const s=setup(t);
  s.rows[0].fields.使用状态={name:'待使用'};
  const ideas=await s.db.list('微距');
  assert.equal(ideas.length,1);
  s.offline=true;
  await assert.rejects(s.db.mark('owner',ideas[0]));
  s.offline=false;
  assert.match(await s.run('/同步'),/已完成待回写/);
  assert.equal(s.writes,1);
});
test('a human edit invalidates the selection, freeform requests cannot write the table',async t=>{
  const s=setup(t);
  await s.run('/灵感');
  s.rows[0].fields.拍摄方法='变更';
  assert.match(await s.run('/生图 灵感1'),/已变动/);
  assert.equal(s.input,undefined);
  await s.run('/生图 一滴透明水滴');
  assert.equal(s.writes,0);
});
test('CLI setup uses eight separate schemas, verifies and resumes without duplicate writes',async()=>{
  let config,created=0;
  const tables=[],sets={};
  const baseApi={
    async createBase(_folder,_name,tableName,fields){
      created++;
      const id='tbl0';
      sets[id]=fields;
      tables.push({id,name:tableName});
      return {base_token:'baseX'};
    },
    async getBase(base){assert.equal(base,'baseX');return {base_token:'baseX'};},
    async listTables(base){assert.equal(base,'baseX');return [...tables];},
    async createTable(base,{name,fields}){
      assert.equal(base,'baseX');created++;
      const id='tbl'+tables.length;
      sets[id]=fields;
      const tbl={id,name};
      tables.push(tbl);
      return tbl;
    },
    async listFields(_base,tableId){return sets[tableId];}
  };
  let digestBody='<title id="docX">精选</title><p id="blk1"></p>';
  const settings={
    baseApi,
    config:{folder:"DemoFolder",tables:{}},
    save:c=>{config=structuredClone(c);},
    create:async(_folder,content)=>{created++;digestBody='<title id="docX">精选</title><p>'+content+'</p>';return {document_id:'docX'};},
    readDoc:async id=>({document_id:id,content:digestBody}),
    writeDoc:async(_id,content)=>{created++;digestBody='<title id="docX">精选</title><p>'+content+'</p>';}
  };
  const result=await provision(settings);
  assert.equal(tables.length,8);
  assert.deepEqual(tables.map(t=>t.name),Object.keys(schema));
  assert.deepEqual(await provision({...settings,config}),result);
  assert.equal(created,9);
});
test('CLI setup adopts existing colleague-created base and digest without folder_mismatch and populates empty digest',async()=>{
  assert.equal(parseToken('https://example.feishu.cn/base/Hkpj123?table=tbl1','base'),'Hkpj123');
  assert.equal(parseToken('https://example.feishu.cn/docx/VDRe456','docx'),'VDRe456');
  const tables=[],sets={};
  let wroteDigest=0,digestBlock='';
  const baseApi={
    async createBase(){assert.fail('should not create base');},
    async getBase(base){return {base_token:base};},
    async listTables(){return [{id:'tblDefault',name:'数据表'},...tables];},
    async createTable(_base,{name,fields}){
      const id='tbl'+tables.length;
      sets[id]=fields;
      const tbl={id,name};
      tables.push(tbl);
      return tbl;
    },
    async listFields(_base,tableId){return sets[tableId];}
  };
  let content='<title id="docAdopt">DR.WU 达尔肤｜可视化选题精选</title><p id="blkEmpty"></p>';
  let config={base:'baseAdopt',digest:'docAdopt',tables:{}};
  const result=await provision({
    baseApi,
    create:async()=>assert.fail('should not create digest'),
    readDoc:async id=>({document_id:id,content}),
    writeDoc:async(_id,body,{blockId})=>{
      wroteDigest++;digestBlock=blockId;
      content='<title id="docAdopt">DR.WU 达尔肤｜可视化选题精选</title><p>'+body+'</p>';
    },
    config,
    save:c=>{config=structuredClone(c);}
  });
  assert.equal(tables.length,8);
  assert.equal(wroteDigest,1);
  assert.equal(digestBlock,'blkEmpty');
  assert.match(content,/baseAdopt\?table=tbl0/);
  assert.deepEqual(await provision({
    baseApi,create:async()=>assert.fail(),readDoc:async id=>({document_id:id,content}),
    writeDoc:async()=>assert.fail('should not overwrite populated digest'),config,save:()=>{}
  }),result);
});
