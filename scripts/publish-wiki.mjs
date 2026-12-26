import {exportWiki,publishWiki} from '../src/wiki-publish.mjs';
const result=exportWiki();
console.log({topics:result.total,studies:result.sourceCount,size:Buffer.byteLength(result.html)});
if(process.argv.includes('--publish')){
 console.log(await publishWiki(result));
 if(process.argv.includes('--overview')){
  const {syncCloudLibrary}=await import('../src/cloud-sync.mjs');
  const {doc}=await syncCloudLibrary({overviewOnly:true});
  if(doc?.error)throw Error(doc.error);
  console.log('overview',doc.skipped?'current':'updated');
 }
}
