import {DatabaseSync,backup} from 'node:sqlite';
import {join,resolve,relative,isAbsolute,extname,basename} from 'node:path';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setPriority,constants} from 'node:os';
try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const root=fileURLToPath(new URL('../',import.meta.url));
const home=join(process.env.LOCALAPPDATA,'DWScienceBot');
const arg=process.argv[2],target=resolve(process.argv[3]||join(root,'output','knowledge-backups',new Date().toISOString().replace(/\D/g,'')));
const dir=path=>fs.mkdirSync(path,{recursive:true});
const pathOf=key=>{
 const path=resolve(target,key);
 if(isAbsolute(key)||relative(target,path).startsWith('..')||isAbsolute(relative(target,path)))throw Error('bad_path');
 return path;
};
async function hash(path){
 const h=createHash('sha256');
 for await(const c of fs.createReadStream(path))h.update(c);
 return h.digest('hex');
}
function check(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  if(db.prepare('pragma quick_check').get().quick_check!=='ok')throw Error('sqlite_check');
 }finally{db.close()}
}
const manifest=join(target,'manifest.json');
if(arg==='--verify'){
 const {files}=JSON.parse(fs.readFileSync(manifest));
 for(const [key,h] of Object.entries(files)){
  const path=pathOf(key);
  if(h!==await hash(path))throw Error('checksum '+key);
  if(key.endsWith('.sqlite'))check(path);
 }
 console.log('verified',Object.keys(files).length);
}else{
 if(arg)throw Error('usage: local-backup.mjs [--verify directory]');
 if(fs.existsSync(target))throw Error('backup_exists');
 dir(target);
 const files={},xml={};
 async function copy(src,key){
  if(fs.lstatSync(src).isSymbolicLink())throw Error('unexpected_link');
  const dest=pathOf(key);
  fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL);
  files[key]=await hash(src);
 }
 for(const [name,base] of [['books',home],['foundation',home],['pmc-library',join(root,'local')],['pmc-index',join(root,'local')]]){
  const key=name+'.sqlite',source=new DatabaseSync(join(base,key),{readOnly:true});
  try{await backup(source,pathOf(key),{rate:512})}finally{source.close()}
  files[key]=await hash(pathOf(key));
 }
 const db=new DatabaseSync(pathOf('pmc-library.sqlite'),{readOnly:true});
 const sources=db.prepare('SELECT DISTINCT source FROM articles ORDER BY source').all();
 db.close();
 dir(pathOf('xml'));
 for(const [n,{source}] of sources.entries()){
  if(extname(source).toLowerCase()!=='.xml')throw Error('unexpected_source');
  const key='xml/'+n+'.xml';
  await copy(source,key);
  xml[key]=basename(source);
 }
 for(const [base,sub,re] of [['local','wiki',/\.(md|json|jsonl)$/],['local','wiki/versions',/\.json$/],['output','science-images',/^(?:PMC[\w.-]+\.jpg|index\.json|assets\.json)$/],['output','science-images/thumbs',/^PMC[\w.-]+\.jpg$/]]){
  dir(pathOf(sub));
  const src=join(root,base,sub);
  for(const item of fs.readdirSync(src,{withFileTypes:true}))if(item.isFile()&&re.test(item.name)&&item.name!=='miaoda.json')await copy(join(src,item.name),sub+'/'+item.name);
 }
 for(const k of ['publication-status.json','notice-history.jsonl']){
  const file=join(root,'local',k);
  if(fs.existsSync(file)){const b=fs.readFileSync(file);fs.writeFileSync(pathOf(k),b);files[k]=createHash('sha256').update(b).digest('hex')}
 }
 fs.writeFileSync(manifest,JSON.stringify({date:new Date(),files,xml},null,2));
 console.log(target,Object.keys(files).length,'files',sources.length,'xml');
}
