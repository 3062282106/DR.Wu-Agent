import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {foundation,mergeHits} from '../src/foundation.mjs';
import {openPmcLibrary,importPmcArticles} from '../src/pmc-library.mjs';
import {buildIndex} from '../src/pmc-index.mjs';
import {paperAssets} from '../src/pmc-assets.mjs';
import {appendPmcRecords} from '../src/cloud-library.mjs';
import {syncCloudLibrary} from '../src/cloud-sync.mjs';
import {createResearch} from '../src/research.mjs';

test('missing local library cannot replace a larger shared catalog',async()=>{
 await assert.rejects(syncCloudLibrary({
  state:{tables:{开放论文索引:{count:2}}},libraryConfig:{base:'test'},
  data:{books:[],papers:[{}],chapters:[],figures:[]},
  api:{listTables(){assert.fail('must stop before remote operations')}}
 }),/cloud_library_incomplete:开放论文索引/);
});

test('unified search returns ranked distinct studies with stable citation scope',()=>{
 const tools=createResearch({books:{},question:'查找皮肤屏障资料'}).tools;
 assert.equal(tools.filter(t=>t.name==='foundation_search').length,1);
 assert(!tools.some(t=>t.name==='pmc_library_search'));
 const a={id:'PMC1',doi:'10.1111/a',title:'Skin',text:'Skin barrier'};
 const b={...a,id:'PMC2',doi:'10.1111/A'};
 const c={...a,id:'PMC3',doi:'',title:'Skin barrier'};
 const hits=mergeHits('皮肤屏障',[a],[b,c,{...c,id:'PMC4'},{...c,id:'PMC5'}]);
 assert.equal(hits.length,3);
 assert.equal(hits[0].id,'PMC3');
 assert.equal(new Set(hits.map(x=>x.doi.toLowerCase()||x.id)).size,3);
});

test('two real SQLite indexes expose passages, review scope, structured abstracts and safe cloud metadata',t=>{
 const dir=mkdtempSync(join(tmpdir(),'papers-')),file=join(dir,'pmc-library.sqlite');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const db=openPmcLibrary(file);
 const row={pmcid:'PMC12',pmid:'12',doi:'10.1000/test',title:'Mouse skin barrier',
  year:'2023',journal:'Journal',licenseUrl:'',licenseText:'private license text',source:'local-only-filename',
  passages:[{section:'Background',ordinal:0,text:'Lipid'},{section:'Results',ordinal:1,text:'Ceramide skin barrier'}]};
 importPmcArticles(db,[row,{...row,pmcid:'PMC13',doi:'10.1000/other',passages:row.passages.slice(0,1)},
  {...row,pmcid:'PMC14',doi:'',passages:[{section:'Historical OCR / unverified',ordinal:0,text:'old report'}]}]);
 db.close();
 buildIndex(file,[{id:'PMC12',type:'review-article',abstractEnd:1},{id:'PMC13',abstractEnd:1}],
  [{id:'PMC12',title:row.title,figure:'https://pmc.ncbi.nlm.nih.gov/articles/PMC12/figure/F1/',label:'Fig. 1',caption:'Raman microscopy'}]);
 const both=foundation(':memory:',true,file);
 try{
  const [hit]=both.search('神经酰胺 屏障',true,'review');
  assert.equal(hit.id,'PMC12');
  assert.match(hit.warning,/动物/);
  assert.equal(hit.adjacent[0].chapter,'Abstract · Background');
  assert.match(both.search('10.1000/other')[0].status,/摘要/);
  assert.match(both.search('PMC14')[0].status,/OCR/);
  assert.equal(both.search('拉曼',false,'figure')[0].page,'Fig. 1');
  assert.deepEqual(both.search('拉曼',false,'image'),[]);
  assert.deepEqual(both.search('屏障',false,'textbook'),[]);
 }finally{both.close()}
 const rows=appendPmcRecords([{资料编号:'PMC99',DOI:'10.1000/TEST',标题:'original'}],file);
 assert.equal(rows.length,3);
 assert.equal(rows.find(r=>r.资料编号==='PMC13').资料类型,'PMC 仅摘要');
 assert.match(rows.find(r=>r.资料编号==='PMC14').资料类型,/OCR/);
 assert.doesNotMatch(JSON.stringify(rows),/local-only-filename|private license text|old report/);
});

test('extract eligible figures from the right version and exclude restricted or clinical images',()=>{
 const make=(id,license,caption)=>'<article><front><article-meta><article-id pub-id-type="pmcid">'+id+
  '</article-id><article-id pub-id-type="pmcid-ver">'+id+'.2</article-id><title-group><article-title>Skin study</article-title></title-group>'+
  '<contrib-group><contrib contrib-type="author"><name><surname>Li</surname></name></contrib></contrib-group>'+
  '<permissions><license xlink:href="https://creativecommons.org/licenses/'+license+'/4.0/"/></permissions>'+
  '</article-meta></front><body><fig id="F1"><caption>'+caption+'</caption><graphic xlink:href="s1.jpg"/></fig></body></article>';
 const caption='Microscopy showing stratum corneum in the model';
 const rows=paperAssets('<pmc-articleset>'+make('PMC1','by',caption)+make('PMC2','by-nc',caption)+
  make('PMC3','by',caption+' and a clinical photograph')+'</pmc-articleset>');
 assert.deepEqual(rows.map(x=>x.figures.length),[1,0,0]);
 assert.match(rows[0].figures[0].src,/PMC1\.2\/s1\.jpg$/);
});
