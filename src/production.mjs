import {designScene,sceneFile} from './scene.mjs';
import {stage} from './performance.mjs';
import {variants} from './visuals.mjs';
export async function renderSet({brief,context,question,preferences,dynamic,ask,generate,review,progress,previous,verify,onReview}){
 const total=dynamic?1:variants(question);
 const outputs=[],notes=new Set();
 const quick=/快速预览|跳过质检|免质检/.test(question);
 let scene;
 for(let n=0;n<total;n++){
  let fix='';
  for(let attempt=0;attempt<2;attempt++){
   let file;
   const version=total>1?'第'+(n+1)+'/'+total+'张。只生成此张。'+(n?'保持观察目标，探索另一种取景和光线。':'突出最直接的表达。'):'';
   const input={brief:[brief,version,fix].filter(Boolean).join('\n'),context,preferences};
   if(!dynamic)progress?.stage((attempt?'按质检建议修订一次 · ':'')+'生成静态图 '+(n+1)+'/'+total);
   if(dynamic){
    try{
     scene=await designScene(input,ask,progress,attempt?'画面复审修订 · ':'');
     stage('scene_bundle');
     progress?.stage('场景校验通过，正在打包 '+scene.objects.length+' 个物体和动画');
     file=await sceneFile(scene);
    }catch(e){if(['pi_network','pi_auth','pi_timeout'].includes(e.message))throw e;throw Object.assign(Error('bad_scene'),{reason:e.reason})}
   }else{
    try{file=await generate({...input,previous});}
    catch(e){throw Error(e.message==='image_large'?'image_large':'image_failed')}
   }
   if(!await verify())throw Error('feishu_auth');
   if(dynamic&&review&&quick){
    try{await (await import('./review.mjs')).frames(file)}catch{throw Error('bad_scene')}
   }
   if(review&&!quick){
    onReview?.();
    progress?.stage(dynamic?'离线渲染并核对场景变化':'检查画面和对照一致性');
    let critique;
    try{critique=await review(file,brief,dynamic,undefined,progress);}
    catch(e){
     if(e.message==='render_error')critique='页面渲染异常，请简化结构并检查参数。';
     else if(e.message==='still')critique='抽样画面相同，请确保主体存在清晰的可见变化。';
     else notes.add('自动检查未完成，请人工核对画面。');
    }
    if(critique){
     if(attempt)throw Error('review_failed');
     fix='上版质检意见，仅用于修正视觉问题：'+critique.slice(0,240);
     continue;
    }
   }
   outputs.push(file);break;
  }
 }
 return {scene,outputs,qa:quick||!review?'未检查':notes.size?'检查异常':'通过',notice:[...notes].join('')};
}
