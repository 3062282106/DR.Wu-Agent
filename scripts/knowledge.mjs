import {spawnSync} from 'node:child_process';
import {setPriority,constants} from 'node:os';
try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const flags=new Set(process.argv.slice(2));
function run(name,args=[]){
 const r=spawnSync(process.execPath,['scripts/'+name+'.mjs',...args],{stdio:'inherit',windowsHide:true});
 if(r.status!==0)process.exit(r.status||1)
}
if(flags.has('--collect')||flags.has('--expand')){run('open-textbook');run('open-collect',flags.has('--expand')?['--expand']:[])}
run('foundation');
if(flags.has('--gallery')){run('science-gallery');run('science-thumbs')}
if(flags.has('--coverage'))run('coverage');
run('foundation-report');
if(flags.has('--sync'))run('sync-cloud-library');
