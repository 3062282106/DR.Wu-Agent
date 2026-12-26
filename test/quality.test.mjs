import test from 'node:test';
import assert from 'node:assert/strict';
import {followupCache,traceRequest} from '../src/performance.mjs';
import {createScience} from '../src/science.mjs';
import {createResearch} from '../src/research.mjs';
import {noticeOf} from '../src/notices.mjs';
import {annotateWiki} from '../src/wiki.mjs';
import {delta} from '../src/wiki-audit.mjs';
import {describe,selectAssets} from '../src/visual-assets.mjs';
import {extractStudy} from '../src/study-evidence.mjs';
import {cases,review,plan} from '../eval/communication.mjs';
import {createAnswerFeedback} from '../src/feedback.mjs';
import {chatInput,piResult} from '../src/agent.mjs';
test('quota and throttling are distinguished without repeating the provider error text',()=>{
 assert.throws(()=>piResult({stopReason:'error',errorMessage:'usage_limit_reached private'}),{message:'pi_quota'});
 assert.throws(()=>piResult({stopReason:'error',errorMessage:'HTTP 429 Too Many Requests private'}),{message:'pi_busy'});
});
import {openingEvidence} from '../src/wiki.mjs';
test('a cache read on a request does not imply all its tokens were cached',()=>{
 const stats=followupCache([{conversationTurn:2,steps:[{first:true,input:990,read:10},{first:false,input:12,read:0}]}]);
 assert.equal(stats.initial.hitPercent,100);assert.equal(stats.initial.percent,1);
 assert.equal(stats.all.hitPercent,50);assert.equal(stats.all.uncached,1002);
});
test('chat packs the changing request last and keeps all substantive history and preferences',()=>{
 const common={sources:[{id:'a'}],history:[{turn:1,question:'甲',answer:'原文'}],specified:false};
 const payload={requestedFormat:'three',...common,preferences:{tone:'clinical'},question:'继续',pendingVisual:true,teamMemory:[],summary:[],timeline:[{turn:1,quote:'保留'}]};
 const data=JSON.parse(chatInput(payload));
 assert.deepEqual(Object.keys(data).slice(0,3),['specified','sources','history']);
 assert.equal(Object.keys(data).at(-1),'question');
 const {teamMemory,summary,...rest}=payload;
 assert.deepEqual(data,rest);
 assert.deepEqual(payload.summary,[]);
});
test('a loss of permission never leaves a visual tool stub or changes unrelated tool order',()=>{
 const tools=visual=>createResearch({books:{},visual,question:'能展开吗'}).tools.map(t=>t.name);
 const a=tools(undefined),b=tools(()=>{});
 assert.ok(!a.includes('visual_demo'));assert.ok(b.includes('visual_demo'));
 assert.deepEqual(b.slice(0,a.length),a);
});
test('topic seeding skips nonmatching, source-limited and editorial requests and uses actual excerpts',()=>{
 const page={topic:{id:'aging',title:'光老化',aliases:['抗衰'],keywords:[]},figures:[],
  refs:[1,2,3].map(n=>({id:'PMC'+n,doi:'d'+n,excerpt:'literal '+n,loc:'摘要'})),
  analysis:{comparison:{refs:[1,2]},findings:[{text:'conclusion',refs:[3]}]}};
 assert.deepEqual(openingEvidence('抗衰还有什么值得讲的？',[page]).map(r=>r.excerpt),['literal 1','literal 2']);
 let idea;
 page.analysis.gap='这个问题尚未确认？';
 const excerpts=openingEvidence('抗衰选题',[page],v=>{idea=v});
 assert.equal(idea,page.analysis.gap);
 assert.equal(JSON.stringify(excerpts).includes(idea),false);
 for(const q of ['抗衰方向，先不查资料','只用这篇说抗衰方向','基于飞书的抗衰选题','保湿方向','抗衰方向改写成口播']){
  assert.deepEqual(openingEvidence(q,[page]),[]);
 }
});
test('cache denominators omit the entire opening exchange and legacy requests',()=>{
 const a={first:true,input:10,read:30,write:10},b={first:false,read:100};
 const f=followupCache([{steps:[b]},{conversationTurn:1,steps:[a,b]},{conversationTurn:2,steps:[a,b]}]);
 assert.equal(f.initial.percent,60);assert.equal(f.all.percent,86.67);
 assert.equal(f.turns,1);assert.equal(f.continuation.calls,1);
 assert.equal(followupCache([]).initial.percent,null);
 assert.equal(followupCache([{conversationTurn:3,steps:[b,a,b],answerStart:1,answerEnd:2}]).all.percent,60);
});
test('a conversation restart excludes the next turn again',async()=>{
 const rows=[];
 const bot=createScience({check:async()=>'ou_test',openLibrary:()=>null,ask:async()=>({answer:'讨论方向',usage:{}})});
 for(const q of ['讨论方向','继续','/new','重新讨论'])await traceRequest(false,t=>rows.push(t),()=>bot('ou_test',q));
 assert.deepEqual(rows.map(x=>x.conversationTurn),[1,2,undefined,1]);
});
test('evidence pointers are exact, scoped and coalesce concurrent searches',async()=>{
 let calls=0;
 const abstract='We randomized 30 participants to placebo for 4 weeks. Outcome was measured at baseline.';
 const r=createResearch({question:'帮忙核对研究',search:async()=>{calls++;return [{id:'90000123',title:'Mock study',abstract}]}});
 const call=async(name,p)=>JSON.parse((await r.tools.find(t=>t.name===name).execute('x',p)).content[0].text);
 const params={terms:['屏障']};
 await Promise.all([call('pubmed_search',params),call('pubmed_search',params)]);
 assert.equal(calls,1);assert.equal(r.papers.size,1);
 const v=await call('study_evidence',{number:1});
 assert.equal(v.cite,'[P1]');assert.equal(v.evidence.effect,null);
 assert.match(v.excerpts[v.evidence.sample-1].quote,/30 participants/);
 assert.equal(v.evidence.sample,v.evidence.comparator);
 assert.ok((await call('study_evidence',{number:2})).error);
 assert.deepEqual(extractStudy([{loc:'Historical OCR',text:abstract}]).excerpts,[]);
});
test('direction of editorial links matters, no retracted topic enters search',()=>{
 const from=type=>noticeOf({commentCorrectionList:{commentCorrection:[{type,id:'1',source:'MED'}]}});
 assert.equal(from('Retraction of').status,null);assert.equal(from('Retraction in').status,'撤稿');
 assert.equal(from('Erratum in').status,'勘误');
 const pages=[{refs:[{loc:'Results'}],figures:[]}];
 assert.deepEqual(annotateWiki(pages,()=>from('Retraction in')),[]);
 assert.match(annotateWiki(pages,()=>from('Erratum in'))[0].refs[0].loc,/勘误/);
 assert.equal(pages[0].refs[0].loc,'Results');
 const d=delta({ids:['b','c'],comparison:'条件不同'},{ids:['a','b'],comparison:'证据分歧'});
 assert.deepEqual(d.added,['c']);assert.deepEqual(d.removed,['a']);assert.equal(d.changed,true);
});
test('a matching structure is required, instrument, specimen and scale stay distinct',()=>{
 const human={...describe('Human collagen, confocal image. Scale bar 50 µm'),figure:'A'};
 const animal={...describe('Mouse collagen, confocal'),figure:'B'};
 assert.deepEqual(human.modality,['共聚焦']);
 assert.deepEqual(human.structure,['胶原']);assert.match(human.scale,/50/);
 assert.equal(selectAssets('胶原 共聚焦',[animal,human])[0].figure,'A');
 assert.deepEqual(selectAssets('拉曼 胶原',[human]),[]);
 assert.deepEqual(selectAssets('角质层',[human]),[]);
 assert.deepEqual(describe('systemic hydration').modality,[]);
});
test('professional feedback retains archives but uses comparable denominators and the original operator',async t=>{
 let clock=Date.now();
 const ratings=createAnswerFeedback({file:':memory:',crypt:async x=>x,now:()=>clock});
 t.after(()=>ratings.close());
 const id=ratings.id();
 await ratings.capture({id,requesterId:'ou_user',chatId:'c',kind:'answer',question:'a',answer:'b'});
 await ratings.rate({vote:'down',id,chatId:'c',operator:'ou_user'});
 const bot=createScience({ratings,check:async()=>'owner',member:{key:'group',serviceOwner:'owner',group:true}});
 assert.match(await bot('group','/反馈 '+id+' 核对出处',null,null,{actor:'team',operator:'ou_user'}),/已补充/);
 clock+=15*86400000;
 const s=await ratings.summary();
 assert.equal(s.down,0);assert.equal(s.recent.length,1);
});
test('review never turns an omitted reason into an invented complaint',()=>{
 assert.equal(cases.length,new Set(cases.map(c=>c.id)).size);
 assert.deepEqual(review('voice','我关注的是对照组。'),[]);
 assert.deepEqual(review('direction','我建议先做分镜。'),['第一人称','提前制作']);
 assert.deepEqual(plan([{kind:'image',reason:null,n:3}])[0].cases,[]);
 assert.ok(plan([{kind:'three',reason:'fake',n:1}])[0].cases.includes('animation'));
});
