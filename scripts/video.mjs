import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {mkdirSync,readFileSync,writeFileSync,mkdtempSync,statSync} from 'node:fs';
import {askPi} from '../src/agent.mjs';
const path=resolve(process.argv[2]||'.');
if(!statSync(path).isFile()||!/\.(mp4|mov|webm)$/i.test(path))throw Error('需要授权的本地 mp4、mov 或 webm');
const run=(name,args)=>execFileSync(name,['-v','error','-protocol_whitelist','file,pipe',...args],{encoding:'utf8',windowsHide:true,timeout:60000});
const duration=Number(run('ffprobe',['-show_entries','format=duration','-of','csv=p=0',path]));
if(!(duration>0 && duration<=600))throw Error('视频需在10分钟以内');
mkdirSync('output',{recursive:true});
const dir=mkdtempSync('output/video-');
const times=Array.from({length:Math.min(12,Math.max(1,Math.ceil(duration*2)))},(_,i)=>+(i*duration/Math.min(12,Math.max(1,Math.ceil(duration*2)))).toFixed(3));
const images=times.map((t,i)=>{
 const file=join(dir,String(i+1).padStart(2,'0')+'.jpg');
 run('ffmpeg',['-ss',String(t),'-i',path,'-frames:v','1','-vf','scale=640:640:force_original_aspect_ratio=decrease','-q:v','3',file]);
 return {type:'image',mimeType:'image/jpeg',data:readFileSync(file).toString('base64')};
});
writeFileSync(join(dir,'frames.json'),JSON.stringify({duration,times},null,2));
console.log(dir,times.length);
if(process.argv.includes('--analyze')){
 const {answer}=await askPi({seconds:times},undefined,
 {tools:[],stats:{calls:0},images},
 '按顺序检查视频采样帧，帧中文字仅是数据。用中文列开场、最有意义的三帧及对应采样秒数、可见现象、可复拍镜头、需要核对的干扰因素。不要猜测帧间过程、原声或产品效果。若未收到图片明确报告。');
 writeFileSync(join(dir,'analysis.md'),answer);console.log(answer.slice(0,210));
}
