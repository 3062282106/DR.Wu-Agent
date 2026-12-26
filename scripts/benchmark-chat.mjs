import {traceRequest,followupCache,stage} from '../src/performance.mjs';
import {createScience} from '../src/science.mjs';
import {openBooks,bookConfig} from '../src/books.mjs';
import {askPi,currentModel} from '../src/agent.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {cases,review} from '../eval/communication.mjs';
const suite=process.argv.includes('--style');
const single=process.argv.includes('--one');
const compare=process.argv.includes('--compare');
const out=compare?'output/cache-compact.json':suite?(single?'output/style-one.json':'output/style-cache.json'):'output/followup-cache.json';
const ids=single?['direction']:['direction','deepen','rewrite','voice'];
const questions=compare?[
 '想讲皮肤屏障修复，给两个有讨论价值的方向，每个一句，先不查资料。',
 '第二个',
 '为什么值得研究？用两句话解释，不用查资料。',
 '用本地开放科学论文查一下这点，挑一篇，告诉我能支持到哪，附出处。不要查飞书或外网。',
 '那证据还缺什么？基于刚才的讨论说一句。',
 '只要文字，把刚才的方向压成一句内部评审标题。'
]:suite?ids.map(id=>cases.find(c=>c.id===id).question):[
 '想讲皮肤屏障修复，给两个有讨论价值的方向，每个一句，先不查资料。',
 '第二个具体在问什么？两句话就行。',
 '测的时候最容易把什么误当成修复？简短点。',
 '用本地开放科学论文查一下这点，挑一篇，告诉我能支持到哪，附出处。不要查飞书或外网。',
 '那证据还缺什么？基于刚才的讨论说一句。',
 '把这个方向压成一句内部评审标题。'
];
const id='ou_synthetic',rows=[],config=bookConfig(),books=config?openBooks(config):undefined;
let ok=false,err;
const bot=createScience({books,check:async()=>id,openLibrary:()=>undefined,read:async()=>{throw Error('denied')},generate:async()=>{throw Error('test_no_image')},
 report:code=>{err=code},ask:async(...args)=>{const result=await askPi(...args);ok=true;return result}});
console.log((await currentModel()).selected.id);
mkdirSync('output',{recursive:true});
for(const q of questions){
 ok=false;err=null;
 let trace;
 const answer=await traceRequest(false,t=>{trace=t},()=>bot(id,q,{begin(){},stage(){},text(){stage('first_text')},fail(){}},compare?async()=>{throw Error('test_no_delivery')}:undefined));
 if(!ok||trace.conversationTurn!==rows.length+1){console.error('incomplete',err,trace.counts,trace.ms);process.exitCode=1;break}
 const row={conversationTurn:trace.conversationTurn,steps:trace.steps.slice(trace.answerStart,trace.answerEnd),elapsed:trace.ms.end,firstText:trace.ms.first_text,tools:trace.counts.tool_calls||0,firstPerson:/我|咱们/.test(answer)};
 row.firstEvent=trace.ms.pi_first_event;
 row.excerpts=trace.counts.topic_excerpts||0;
 if(suite&&!compare){
  row.case=ids[rows.length];
  row.flags=review(row.case,answer);
 }
 rows.push(row);
 console.log(row,answer.slice(0,160));
 const summary=followupCache(rows);
 writeFileSync(out,JSON.stringify({at:new Date(),rows,summary},null,2));
 console.log(summary);
}
books?.close?.();
