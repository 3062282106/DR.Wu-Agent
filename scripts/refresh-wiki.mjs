// One explicit, resumable offline job. No timer or model calls on the chat path.
import {spawnSync} from 'node:child_process';
const flags=process.argv.slice(2);
const get=k=>flags.find(x=>x.startsWith('--'+k+'='))?.split('=')[1];
const imports=flags.filter(x=>!x.startsWith('--'));
function run(name,...args){
 const r=spawnSync(process.execPath,['scripts/'+name+'.mjs',...args],{stdio:'inherit',windowsHide:true});
 if(r.status!==0)throw Error('wiki_step_failed: '+name);
}
if(get('collect'))run('expand-science',get('collect'));
if(imports.length)run('import-pmc',...imports);
run('index-pmc');
run('science-gallery','--pmc');
run('science-thumbs','--pmc');
if(flags.includes('--check-notices'))run('check-notices');
run('visual-assets');
run('wiki','--limit='+(get('limit')||24));
run('publish-wiki');
if(flags.includes('--publish')){
 run('sync-science-images');
 run('sync-cloud-library');
 run('publish-wiki','--publish','--overview');
}
