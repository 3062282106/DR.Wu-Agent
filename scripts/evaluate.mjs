import {cases,review,plan} from '../eval/communication.mjs';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {join} from 'node:path';
const file=join(process.env.LOCALAPPDATA,'DWScienceBot','feedback.sqlite');
const rows=[];
if(fs.existsSync(file)){
 const db=new DatabaseSync(file,{readOnly:true});
 try{rows.push(...db.prepare("select kind,reason,count(*) n from answers where vote='down' and expires_at>? group by kind,reason order by n desc").all(Date.now()))}
 finally{db.close()}
}
const groups=plan(rows);
const only=process.argv.includes('--badcases');
const answerFile=process.argv.find(s=>s.startsWith('--answers='))?.slice(10);
const answers=answerFile?JSON.parse(fs.readFileSync(answerFile,'utf8')):{};
const selected=cases.filter(c=>!only||groups.some(g=>g.cases.includes(c.id)));
const report=selected.map(c=>({...c,flags:Object.hasOwn(answers,c.id)?review(c.id,answers[c.id]):null}));
const pending=report.filter(r=>r.flags===null).length;
const flagged=report.filter(r=>r.flags?.length).length;
const summary={cases:report.length,screened:report.length-pending,flagged,pending,negative:rows.reduce((n,r)=>n+r.n,0)};
fs.mkdirSync('output',{recursive:true});
fs.writeFileSync('output/science-review.json',JSON.stringify({summary,groups,report},null,2));
console.log(summary);
if(flagged)process.exitCode=1;
