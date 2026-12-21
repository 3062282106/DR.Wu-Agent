// Bounded mathematical programs. No evaluation of generated JavaScript.
const ops={'+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>Math.abs(b)<1e-6?0:a/b,sin:Math.sin,cos:Math.cos,abs:Math.abs,sqrt:a=>Math.sqrt(Math.abs(a)),exp:a=>Math.exp(Math.min(6,a)),min:(a,b)=>Math.min(a,b),max:(a,b)=>Math.max(a,b)};
export function program(expr){
 if(typeof expr!=='string'||expr.length>300)throw Error('formula');
 const tokens=expr.trim().split(/\s+/);if(tokens.length>48)throw Error('budget');
 let depth=0;
 const steps=tokens.map(s=>{
  if(Object.hasOwn(ops,s)){
   const fn=ops[s];if(depth<fn.length)throw Error('stack');
   depth-=fn.length-1;
   return fn;
  }
  if(!['u','v','t'].includes(s)&&!Number.isFinite(Number(s)))throw Error('symbol');
  depth++;return Number.isFinite(Number(s))?Number(s):s;
 });
 if(depth!==1)throw Error('stack');
 const stack=new Float64Array(48);
 return (u,v,t)=>{
  let i=0;
  for(const q of steps){
   if(typeof q!=='function'){stack[i++]=q==='u'?u:q==='v'?v:q==='t'?t:q;continue;}
   if(q.length===1)stack[i-1]=q(stack[i-1]);
   else{stack[i-2]=q(stack[i-2],stack[i-1]);i--;}
  }
  return Number.isFinite(stack[0])?Math.max(-1,Math.min(1,stack[0])):0;
 };
}
// A spherical cap of fixed volume. Radius of footprint and height use identical units.
export function cap(radius,height,spread,t){
 const a=radius*(1+(spread-1)*t),volume=height*(3*radius*radius+height*height);
 let h=height;
 for(let i=0;i<10;i++)h-=(h*(3*a*a+h*h)-volume)/(3*(a*a+h*h));
 return {a,h,R:(a*a+h*h)/(2*h)};
}
