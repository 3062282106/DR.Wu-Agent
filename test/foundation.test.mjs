import test from 'node:test';
import assert from 'node:assert/strict';
import {foundation,expression} from '../src/foundation.mjs';
import {createResearch} from '../src/research.mjs';
test('local search bilingual, adjacent, incremental, isolated',()=>{
 const d=foundation(':memory:',true),doc={id:'PMC1',title:'Skin model'};
 const blocks=['Start','Ceramides in the skin barrier','End'].map(text=>({text,chapter:'Methods'}));
 d.put(doc,'a',blocks);
 d.put({id:'PMC2',title:'Other'},'b',[{chapter:'Results',text:'Different'}]);
 assert.equal(d.known(doc.id,'a'),true);
 const [hit]=d.search('神经酰胺 屏障',true);
 assert.deepEqual(hit.adjacent.map(x=>x.text),['Start','End']);
 assert.deepEqual(d.search('TEWL'),[]);
 assert.equal(expression('***'),'');
 assert.throws(()=>d.put({...doc,id:'PMC3'},'a',blocks));
 d.put(doc,'updated',[{chapter:'Figure',text:'Filaggrin expression'}]);
 assert.deepEqual(d.search('神经酰胺'),[]);
 assert.equal(d.search('丝聚蛋白')[0].id,'PMC1');
 d.close();
});
test('restricted conversations omit local foundation tool',()=>{
 for(const question of ['','/文献 屏障','/搜索 TEWL'])assert(!createResearch({books:{},question}).tools.some(x=>x.name==='foundation_search'));
});
test('separate textbook, review and figure scopes',()=>{
 const db=foundation(':memory:',true);
 const body={chapter:'Results',text:'Skin structure and epidermis'};
 db.put({id:'OS-m1',title:'Anatomy'},'book',[body]);
 db.put({id:'PMC1',title:'Skin review',review:true},'review',[body]);
 db.put({id:'PMC2',title:'Mouse skin'},'study',[body,{...body,figure:'https://pmc.ncbi.nlm.nih.gov/articles/PMC2/figure/F1/'}]);
 for(const [scope,id] of [['figure','PMC2'],['review','PMC1'],['textbook','OS-m1']])
  assert.deepEqual(db.search('皮肤结构',false,scope).map(x=>x.id),[id]);
 assert.match(db.search('表皮',false,'figure')[0].warning,/动物/);
 db.close();
});
test('image scope excludes uncached figures and accepts bilingual queries',()=>{
 const db=foundation(':memory:',true);
 db.put({id:'PMC9',title:'Dermoscopic analysis'},'sample',[{chapter:'Figure',text:'Dermoscopy',figure:'https://pmc.ncbi.nlm.nih.gov/articles/PMC9/figure/F1/'}]);
 assert.equal(db.search('皮肤镜',false,'figure').length,1);
 assert.deepEqual(db.search('皮肤镜',false,'image'),[]);
 db.close();
});
