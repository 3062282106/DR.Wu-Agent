import {existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {home} from '../src/bridge.mjs';
import {createAnswerFeedback} from '../src/feedback.mjs';
import {reportMarkdown,syncReport} from '../src/feedback-report.mjs';
import {miaodaConfig} from '../src/miaoda.mjs';
if(!existsSync(join(home,'feedback.sqlite')))throw Error('feedback_unavailable');
const ratings=createAnswerFeedback();
try{
 const summary=await ratings.summary();
 mkdirSync('output',{recursive:true});
 writeFileSync('output/反馈看板.md',reportMarkdown(summary),'utf8');
 console.log('output/反馈看板.md');
 if(process.argv.includes('--sync'))console.log('Confirmed revision',await syncReport(summary,await miaodaConfig()));
}finally{ratings.close()}
