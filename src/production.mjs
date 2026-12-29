import {designScene,sceneFile} from './scene.mjs';
import {selectDesign,designRecord,reviseParameters} from './visual-design.mjs';
import {stage} from './performance.mjs';
import {variants} from './visuals.mjs';
export async function renderSet({brief,context,question,preferences,dynamic,ask,generate,review,progress,previous,study,verify,onReview}){
 const format=dynamic?'three':'image';
 const guide=selectDesign(format,brief,question,preferences);
 if(guide)context=[context,guide.note].filter(Boolean).join('\n');
 if(previous)study=undefined;
 if(study)context=study.context+'\n'+(context||'');
 const total=dynamic?1:variants(question);
 const outputs=[],notes=new Set();
 const quick=/快速预览|跳过质检|免质检/.test(question);
 const playback=dynamic&&(quick||!/严格质检|深度复审|精审画面/.test(question));
 let scene,platePng,cover,revision;
 const onCover=image=>{cover=image};
 for(let n=0;n<total;n++){
  let fix='';
  for(let attempt=0;attempt<2;attempt++){
   let file;cover=undefined;
   const version=total>1?'第'+(n+1)+'/'+total+'张。只生成此张。'+(n?'保持观察目标，探索另一种取景和光线。':'突出最直接的表达。'):'';
   const input={brief:[brief,version,fix].filter(Boolean).join('\n'),context,preferences};
   if(!dynamic)progress?.stage((attempt?'按质检建议修订一次 · ':'')+'生成静态图 '+(n+1)+'/'+total);
   if(dynamic){
    try{
     scene=revision??await designScene(input,ask,progress,attempt?'画面复审修订 · ':'',study?.jpeg,guide);
     if(scene.mode==='plate'){
      const {referenceFor,plateFile}=await import('./plate-file.mjs');
      const previous=study?.jpeg??referenceFor(scene.ref,brief);
      progress?.stage(platePng?'复用已有底图，正在调整交互':previous?'GPT Image 正在参考原图生成观察视野':'GPT Image 正在生成观察视野');
      const png=platePng??=await generate({...input,previous,study:true,brief:'单张正方形全幅无字底图，禁止分屏、标尺、水印、标题与图注。'+scene.plate}).catch(()=>{throw Error('image_failed')});
      progress?.stage('3/4 正在合成 WebGL 光学效果和观察轨迹');
      file=await plateFile(scene,png);
     }else{
     stage('scene_bundle');
     progress?.stage(scene.mode==='plug-pair'?'3/4 正在打包双视野与同步定位线':'3/4 正在打包 '+scene.objects.length+' 个物体和动画');
     file=await sceneFile(scene);
     }
    }catch(e){if(['pi_network','pi_auth','pi_timeout','pi_busy','pi_quota','image_failed'].includes(e.message))throw e;throw Object.assign(Error('bad_scene'),{reason:e.reason})}
   }else{
    try{file=await generate({...input,previous:previous??study?.jpeg,study:!!study});}
    catch(e){throw Error(e.message==='image_large'?'image_large':'image_failed')}
   }
   if(!await verify())throw Error('feishu_auth');
   if(playback&&review){
    onReview?.();
    progress?.stage('4/4 本地试播，检查页面能否运行');
    stage('trial_start');
    try{
     const {frames,frameHints}=await import('./review.mjs');
     const rendered=await frames(file,progress,true,onCover);
     const hint=await frameHints(rendered,scene).catch(()=>'');
     if(hint)notes.add(hint);
    }
    catch(e){
     if(e.message==='render_error')throw Object.assign(Error('bad_scene'),{reason:'页面渲染异常'});
     notes.add(e.message==='still'?'抽样帧相似，请拖动进度条确认变化。':'本机未完成试播，请打开文件确认。');
    }finally{stage('trial_finish')}
   }
   if(review&&!quick&&!playback){
    onReview?.();
    progress?.stage(dynamic?'离线渲染并核对场景变化':'检查画面和对照一致性');
    let critique;
    try{critique=await review(file,brief,dynamic,undefined,progress,onCover);}
    catch(e){
     if(e.message==='render_error')critique='页面渲染异常，请简化结构并检查参数。';
     else if(e.message==='still')critique='抽样画面相同，请确保主体存在清晰的可见变化。';
     else notes.add('自动检查未完成，请人工核对画面。');
    }
    if(critique){
     if(attempt)throw Error('review_failed');
     if(dynamic)revision=reviseParameters(scene,critique);
     fix='上版质检意见，仅用于修正视觉问题：'+critique.slice(0,240);
     continue;
    }
   }
   outputs.push(file);break;
  }
 }
 return {scene,outputs,cover,design:designRecord(format,guide,scene),qa:!review?'未检查':notes.size?'检查异常':playback?'试播通过':quick?'未检查':'通过',notice:[...notes].join('')};
}
