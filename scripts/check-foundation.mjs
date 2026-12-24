import {foundation} from '../src/foundation.mjs';
const db=foundation();
try{
 const docs=db.list();
 console.log({papers:docs.filter(x=>x.kind==='开放论文').length,reviews:docs.filter(x=>x.review).length,figures:docs.reduce((n,x)=>n+(x.figureCount||0),0),chapters:docs.filter(x=>x.kind==='开放教材章节').length});
 for(const [q,scope] of [['皮肤结构','textbook'],['表皮','textbook'],['神经酰胺 屏障','review'],['TEWL','figure'],['光老化','review'],['丝聚蛋白','all'],['拉曼','figure']]){
  const start=performance.now(),hits=db.search(q,false,scope);
  console.log(q,scope,Math.round(performance.now()-start)+'ms',hits.length,hits[0]?.title.slice(0,75),hits[0]?.figure||'');
  if(!hits.length)process.exitCode=1;
 }
}finally{db.close()}
