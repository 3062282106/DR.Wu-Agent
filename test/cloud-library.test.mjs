import test from 'node:test';
import assert from 'node:assert/strict';
import {syncRows} from '../src/cloud-sync.mjs';
import {figureRecords} from '../src/cloud-library.mjs';
import {system} from '../src/agent.mjs';
import {createResearch} from '../src/research.mjs';

test('cloud table sync updates by stable id and creates only missing rows',async()=>{
  const created=[],updated=[];
  const existing=[{record_id:'rec_a',fields:{资料编号:'A',标题:'旧标题',正文字数:10}}];
  const api={
    async batchCreateRecords(base,table,records){created.push(...records)},
    async batchUpdateRecords(base,table,records){updated.push(...records)}
  };
  const spec={key:'资料编号',fields:[['资料编号','text'],['标题','text'],['正文字数','number']]};
  const result=await syncRows(api,'base','tbl',[
    {资料编号:'A',标题:'新标题',正文字数:10},
    {资料编号:'B',标题:'新增',正文字数:25}
  ],spec,{existing});
  assert.deepEqual(result,{created:1,updated:1,unchanged:0});
  assert.deepEqual(created,[{资料编号:'B',标题:'新增',正文字数:25}]);
  assert.deepEqual(updated,[['rec_a',{标题:'新标题'}]]);
});

test('figure cloud cache replaces fragile preview URL without altering stable figure id',()=>{
  const db={prepare:()=>({all:()=>[{id:'PMC1',meta:'{"year":"2026"}'}]})};
  const index=[{
    id:'PMC1',title:'Paper',label:'Figure 1',caption:'Caption',type:'机制与结构',
    figure:'https://pmc.ncbi.nlm.nih.gov/articles/PMC1/figure/F1/',
    src:'https://example.invalid/original.jpg',license:'CC BY 4.0',name:'PMC1-F1.jpg'
  }];
  const hosted={'PMC1-F1.jpg':{url:'https://miaoda.feishu.cn/cached.jpg'}};
  const rows=figureRecords(index,db,hosted);
  assert.equal(rows[0].图库编号,'PMC1-F1');
  assert.equal(rows[0].原图直链,'https://miaoda.feishu.cn/cached.jpg');
  assert.equal(figureRecords(index,db,{})[0].原图直链,'https://example.invalid/original.jpg');
});

test('visual creation asks first when broad and waits for explicit confirmation',()=>{
  assert.match(system,/尚未对齐时不要调用 visual_demo/);
  assert.match(system,/pendingVisual/);
  assert.match(system,/需求是否已经足够具体/);
  const research=createResearch({visual:async()=>({status:'ok'})});
  const tool=research.tools.find(x=>x.name==='visual_demo');
  assert.match(tool.description,/需求宽泛时先用文字给方向并等用户明确确认/);
});
