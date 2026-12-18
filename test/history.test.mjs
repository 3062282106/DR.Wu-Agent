import test from 'node:test';
import assert from 'node:assert/strict';
import {historyPages,pubmedSnapshot} from '../src/literature.mjs';
test('history resumes after 50 IDs',async()=>{
 const ids=Array.from({length:51},(_,i)=>String(i+1));
 const fetchPage=async(_,p)=>p.id.split(',').map(id=>'PMID- '+id+'\nTI  - Study\nAB  - Text').join('\n\n');
 const first=(await historyPages(ids,fetchPage).next()).value;
 assert.equal(first.records.length,50);
 assert.deepEqual(first.remaining,['51']);
 const last=(await historyPages(first.remaining,fetchPage).next()).value;
 assert.equal(last.records[0].id,'51');
 assert.deepEqual(last.remaining,[]);
});
test('reject partial responses',async()=>{
 await assert.rejects(pubmedSnapshot(['皮肤'],async()=>JSON.stringify({esearchresult:{count:'2',idlist:['1']}})),/incomplete_pubmed_snapshot/);
 await assert.rejects(historyPages(['1','2'],async()=>'PMID- 1').next(),/incomplete_pubmed_page/);
});
