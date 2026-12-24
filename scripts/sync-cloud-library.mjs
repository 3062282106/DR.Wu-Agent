import {syncCloudLibrary} from '../src/cloud-sync.mjs';

const report=await syncCloudLibrary();
console.log(JSON.stringify(report,null,2));
const failed=Object.values(report.tables||{}).some(x=>x.error)
  ||Boolean(report.miaoda?.error)
  ||Boolean(report.doc?.error);
if(failed)process.exitCode=1;
