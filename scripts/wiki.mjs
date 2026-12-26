import {compile,definitions,evidenceSets,instructions} from '../src/wiki-build.mjs';
import {audit} from '../src/wiki-audit.mjs';
import {setPriority,constants} from 'node:os';
try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const limit=Number(process.argv.find(x=>x.startsWith('--limit='))?.split('=')[1]||24);
if(!Number.isInteger(limit)||limit<0||limit>100)throw Error('wiki_limit');
const sets=evidenceSets(definitions());
console.log('sources',sets.map(s=>s.topic.id+'='+s.refs.length).join(' '));
if(process.argv.includes('--audit'))console.log(audit(sets));
else if(!process.argv.includes('--preview')){
 const result=await compile(sets,{limit,force:process.argv.includes('--force'),generate:async payload=>{
  const {askPi}=await import('../src/agent.mjs');
  return (await askPi(payload,undefined,{tools:[],stats:{calls:0}},instructions,120000)).answer;
 }});
 console.log(result,audit(sets));
 if(result.errors.length)process.exitCode=1;
}
