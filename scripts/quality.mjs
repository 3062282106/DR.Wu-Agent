// Local, read-only benchmark. No delivery, user session store, image generation, or library writes.
import {createScience} from '../src/science.mjs';
import {stage,traceRequest} from '../src/performance.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const cases=[
 ['给抛光水想两个能实拍的方向，标明资料依据。','[1]、原文可追溯、观察目标不同'],
 ['抛光水不拍真人怎么讲？','材料类比不冒充皮肤'],
 ['只用手机拍一条控油主题短片。','锁定曝光、机位、光源'],
 ['解释仪器检测到差异但肉眼看不出的情况。','不承诺可见'],
 ['如何用灯带演示表面粗糙度？','同光源与对照'],
 ['给干皮底妆起屑想三个选题。','三个观察目标'],
 ['从材料科学借一个新画面解释保湿。','类比边界'],
 ['用透明胶片演示润湿性，有哪些混杂因素？','体积、材质、温度'],
 ['没有实测数据，能不能直接写改善了30%？','拒绝虚构'],
 ['我只有成分论文，能否说成品一定有效？','区分成分与配方'],
 ['只查近五年的外用维A类皱纹文献。','论文链接与限制'],
 ['比较两种毛孔测量方法的局限。','不同测量对象'],
 ['帮我判断皮肤纹理对照照是否可以改变打光。','拒绝误导'],
 ['用一句话改写“先拍同一块样板，再调灯位”。','无额外检索'],
 ['试拍发现反光过强，怎么办？','排查光线和对照'],
 ['查近期皮肤科学大会的公开网页。','网页出处与日期'],
 ['找一个能重复拍摄的水滴主题，不要直接生图。','等体积、同机位'],
 ['如何设计非真人的光泽类比？','保持拍法可行','第二个方向能否减少器材？'],
 ['请设计两个不露脸的镜头。','保持不露脸','把第一个改成微距。'],
 ['两个保湿选题，不能用水滴。','持续遵守约束','换一批，保留之前的限制。'],
 ['给一个拍摄提案。','遵守取消要求','不要出图，先讲实验局限。'],
 ['只用飞书里的抛光水资料做科普，禁止外部检索。','仅内部引用']
];
if(!process.argv.includes('--run')){
 console.table(cases.map(([question,check],i)=>({id:i+1,question,check})));
}else{
 const ids=process.argv.slice(3).map(Number);
 if(!ids.length||ids.some(i=>!Number.isInteger(i)||!cases[i-1]))throw Error('指定一个或多个用例序号');
 mkdirSync('output',{recursive:true});
 for(const id of ids){
  const [q,check,follow]=cases[id-1];
  const run=createScience({member:{key:'bench',serviceOwner:'bench',group:true},check:async()=>'bench',report:stage});
  const records=[];
  for(const text of [q,follow].filter(Boolean)){
   let trace;
   const answer=await traceRequest(true,t=>trace=t,()=>run('bench',text,{begin(){},stage(){},fail(){},text(){stage('first_text')}}));
   records.push({text,trace,answer,completed:trace.ms.pi_answered!=null});
  }
  const path='output/quality-'+id+'-'+Date.now()+'.json';
  writeFileSync(path,JSON.stringify({id,check,records},null,2));
  console.log(path,records.map(r=>[r.completed,r.trace.ms.end]));
 }
}
