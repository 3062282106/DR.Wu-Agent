import * as T from 'three';
import {noise as grain} from './math-scene.mjs';

// Convex Voronoi polygons on a common curved substrate. The same seed, UVs,
// colour and neighbours are used for the entire animation.
function clipped(poly,a,b){
 const dx=b.x-a.x,dz=b.z-a.z;
 const f=([x,z])=>(x-.5*(a.x+b.x))*dx+(z-.5*(a.z+b.z))*dz;
 const out=[];
 for(let i=0;i<poly.length;i++){
  const p=poly[i],q=poly[(i+1)%poly.length],u=f(p),v=f(q);
  if(u<=0)out.push(p);
  if((u<=0)!==(v<=0)){
   const t=u/(u-v);
   out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);
  }
 }
 return out;
}
export function mosaicGeometry(o,index){
 const [w,,d]=o.size,cols=o.columns??9,rows=o.rows??Math.min(18,Math.max(2,Math.round(cols*d/w)));
 const tissue=o.finish==='tissue';
 const noise=o.irregularity??.86;
 const scale=Math.min(w/cols,d/rows);
 const yaw=(o.rotate?.[1]??0)*Math.PI/180,cos=Math.cos(yaw),sin=Math.sin(yaw);
 // Distort boundaries in shared coordinates to preserve the neighbouring
 // edges of two separate patches meeting on a crease.
 function reliefAt(u,v){
  const a=(u*w*cos+v*d*sin+o.at[0])/scale,b=(-u*w*sin+v*d*cos+o.at[2])/scale;
  const shift=k=>noise*(.34*grain(.73*a+k,.66*b)+.091*grain(2*a,2*b+k)+.033*grain(5*a+k,5*b));
  const dx=shift(51),dz=shift(-23);
  const taper=tissue?Math.min(1,Math.max(0,(.5-Math.abs(u))*cols*3),Math.max(0,(.5-Math.abs(v))*rows*3)):1;
  return [(dx*cos-dz*sin)*scale/w*taper,(dx*sin+dz*cos)*scale/d*taper,
    noise*(.28*grain(a+7,b)+.093*grain(4*a,4*b)+.041*grain(7*a,7*b))];
 }
 let seed=(index+31)*937;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 const sites=Array.from({length:cols*rows},(_,i)=>({
  x:((i%cols+.5+noise*.88*(rand()-.5))/cols-.5)*w,
  z:((Math.floor(i/cols)+.5+noise*.88*(rand()-.5))/rows-.5)*d,
  phase:rand()*6.28
 }));
 const start=[],end=[],pigment=[],uv=[],indices=[];
 const gap=o.gap??.068,finish=o.endGap??gap,fold=o.bend??.16,relief=o.ripple??.18;
 const warp=(x,z)=>.55*Math.sin(7*x+z*4)+.31*Math.cos(12*z-4*x)+.14*Math.cos(22*x+17*z);
 for(const a of sites){
  let poly=[[-w/2,-d/2],[-w/2,d/2],[w/2,d/2],[w/2,-d/2]];
  for(const b of sites)if(a!==b)poly=clipped(poly,a,b);
  const edge=[];
  for(let j=0;j<poly.length;j++){
   const p=poly[j],q=poly[(j+1)%poly.length];
   for(const t of [.028,.13,.25,.37,.5,.63,.75,.87,.972])edge.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);
  }
  const {phase}=a;
  const shade=tissue?.92+noise*.11*Math.cos(phase):.71+noise*.33*Math.cos(phase);
  function point(x,z,rise,luma,top){
   const u=x/w,v=z/d;
   const [cx,cz,radius]=o.region??[0,0,1];
   const falloff=o.region?1-T.MathUtils.smoothstep(Math.hypot(2*u-cx,2*v-cz)/radius,0,1):1;
   const micro=noise*(.042*Math.sin(22*u+11*v+phase)+.019*Math.sin(69*u-45*v+phase)+.009*Math.cos(129*v+u*67));
   const [du,dv,dh]=reliefAt(u,v);
   const margin=Math.min((.5-Math.abs(u))*cols,(.5-Math.abs(v))*rows);
   const edgeRoll=(tissue?.19:1)*(1-T.MathUtils.smoothstep(margin,0,.52));
   for(const dst of [start,end]){
    const t=dst===end?falloff:0;
    const spacing=T.MathUtils.lerp(gap,finish,t);
    // Keep intentional changes in gap size, but join lower rings in compact tissues.
    const k=tissue&&gap===finish&&spacing<.1?1-(rise<0?-.015:spacing*.34):1-spacing;
    const xx=(a.x+(x-a.x)*k)/w,zz=(a.z+(z-a.z)*k)/d;
    const y=T.MathUtils.lerp(fold,o.endBend??fold,t)*(1-4*xx*xx)
       +T.MathUtils.lerp(relief,o.endRipple??relief,t)*warp(xx,zz);
    dst.push(xx+du,y+rise*(tissue?.7:.42)+(micro*top+dh)*(tissue?.46:1)-edgeRoll*(.36+.12*Math.abs(T.MathUtils.lerp(relief,o.endRipple??relief,t))),zz+dv);
   }
   const c=shade*(tissue?.48+.52*luma:luma)*(1+micro*(tissue?1:2.3))*(1-.78*edgeRoll);
   pigment.push(c,c*(.94+.05*top),c*(.9+.08*top));
   uv.push(u+.5,v+.5);
  }
  const base=start.length/3,N=edge.length;
  point(a.x,a.z,.43,1,1);
  const rings=[[.21,.421,1,1],[.43,.42,.99,1],[.67,.415,.96,1],[.83,.402,.93,1],[.934,.395,.95,1],[.977,.38,.87,.98],[1,.344,.65,.92],[.98,-.35,.12,.65],[.88,-.45,.16,0]];
  for(const [j,[r,h,c,t]] of rings.entries()){
   const at=base+1+j*N;
   for(const [i,[x,z]] of edge.entries()){
    point(a.x+(x-a.x)*r,a.z+(z-a.z)*r,h,c,t);
    const n=at+(i+1)%N,p=at+i;
    if(j===0)indices.push(base,p,n);
    else indices.push(p-N,p,n,n,n-N,p-N);
   }
  }
  const bottom=start.length/3;
  point(a.x,a.z,-.46,.4,0);
  for(let i=0;i<N;i++)indices.push(bottom,bottom-N+(i+1)%N,bottom-N+i);
 }
 const mesh=coords=>{
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  g.setIndex(indices);g.computeVertexNormals();return g;
 };
 const g=mesh(start);
 g.setAttribute('color',new T.Float32BufferAttribute(pigment,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 if(start.some((v,i)=>v!==end[i])){
  const target=mesh(end);
  g.morphAttributes.position=[target.attributes.position];
  g.morphAttributes.normal=[target.attributes.normal];
 }
 return g;
}
