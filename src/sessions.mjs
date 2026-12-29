import { createHash,randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync,mkdirSync,readdirSync,readFileSync,statSync,rmSync,writeFileSync,renameSync } from 'node:fs';
import { join } from 'node:path';
import { home } from './bridge.mjs';

export const retention=14*24*60*60*1000;

// Protect the bounded conversation under the current Windows account. No plaintext in process arguments.
export function dpapi(value,decrypt){
  const script=[
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())',
    '$result=[Security.Cryptography.ProtectedData]::'+(decrypt?'Unprotect':'Protect')+
      '($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($result))'
  ].join(';');
  return new Promise((resolve,reject)=>{
    const exe=[
      process.env.DW_POWERSHELL,
      join(process.env.ProgramFiles,'PowerShell','7','pwsh.exe'),
      join(process.env.USERPROFILE,'.cache','codex-runtimes','codex-primary-runtime','dependencies','native','powershell','pwsh.exe'),
      join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
    ].find(p=>p && existsSync(p));
    const child=execFile(exe,['-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:value.length>1024*1024?45000:12000,maxBuffer:Math.max(4*1024*1024,2*value.length)},(e,out)=>{
        if(e || !out.trim()) return reject(new Error('session_crypto'));
        resolve(Buffer.from(out.trim(),'base64'));
      });
    child.stdin.on('error',()=>{});
    // node:sqlite returns BLOBs as Uint8Array. Its toString() emits decimal
    // bytes even when passed 'base64', so normalise the view before encoding.
    const bytes=Buffer.isBuffer(value)?value:Buffer.from(value.buffer,value.byteOffset,value.byteLength);
    child.stdin.end(bytes.toString('base64'));
  });
}
export function conversationStore({dir=join(home,'conversations'),now=Date.now,crypt=dpapi,report=()=>{}}={}){
  mkdirSync(dir,{recursive:true});
  const key=id=>createHash('sha256').update(id).digest('hex');
  const file=id=>join(dir,key(id)+'.bin');
  const remove=id=>rmSync(file(id),{force:true});
  function sweep(){
    for(const item of readdirSync(dir,{withFileTypes:true})){
      if(!item.isFile() || !/^[a-f0-9]{64}\.bin(?:\.[0-9a-f-]{36}\.tmp)?$/.test(item.name)) continue;
      const target=join(dir,item.name);
      try{
        if(now()-statSync(target).mtimeMs>=retention){
          rmSync(target,{force:true});
          report('session_expired');
        }
      }catch{report('session_prune_failed');}
    }
  }
  sweep();
  const timer=setInterval(()=>{try{sweep();}catch{report('session_prune_failed');}},60*60*1000);
  timer.unref();
  return {remove,sweep,close:()=>clearInterval(timer),
    async save(id,memory,last){
      const data=Buffer.from(JSON.stringify({version:1,owner:key(id),last,memory}));
      const sealed=await crypt(data,false);
      const target=file(id),temp=target+'.'+randomUUID()+'.tmp';
      try{
        writeFileSync(temp,sealed,{mode:0o600,flag:'wx'});
        renameSync(temp,target);
      }finally{rmSync(temp,{force:true});}
    },
    async load(id){
      let sealed;
      try{sealed=readFileSync(file(id));}catch(e){if(e.code==='ENOENT') return;throw e;}
      const record=JSON.parse((await crypt(sealed,true)).toString('utf8'));
      if(record.owner!==key(id) || record.version!==1 || !Number.isFinite(record.last)) throw new Error('session_invalid');
      if(now()-record.last>=retention){remove(id);return;}
      return record;
    }
  };
}
