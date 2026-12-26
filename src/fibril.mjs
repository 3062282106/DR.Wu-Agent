import * as T from 'three';

// Smoothly resample transverse displacements, preserving the specified endpoints.
function traceAt(points,t){
 if(!points)return [0,0];
 const u=t*(points.length-1),j=Math.min(points.length-2,Math.floor(u)),k=u-j;
 return [0,1].map(axis=>{
  const a=points[Math.max(0,j-1)][axis],b=points[j][axis],c=points[j+1][axis],d=points[Math.min(j+2,points.length-1)][axis];
  return b+.5*k*((c-a)+k*((2*a-5*b+4*c-d)+k*(3*(b-c)+d-a)));
 });
}

// One indexed mesh per bundle. Each strand follows the same macroscopic path
// with bounded local crimp, a slightly variable cross section and a helical offset.
export function bundleGeometry(o,index){
 const phase=(index+1)*2.399963,amount=o.irregularity??.55;
 const n=o.strands??7,splay=o.splay??amount*.38;
 const steps=o.trace?72:48,sides=n===1?14:7,ring=steps+1;
 const count=ring*sides*n;
 const color=new Float32Array(count*3),uv=new Float32Array(count*2),indices=[];
 const line=t=>t*t*(3-2*t);
 const start=new Float32Array(count*3),end=new Float32Array(count*3);
 const bend=o.bend??0,ripple=o.ripple??(o.trace?0:.82*amount);
 for(let j=0;j<=steps;j++){
  const t=j/steps,y=t-.5;
  const arc=4*t*(1-t),wave=.74*Math.sin(13*y+phase)+.26*Math.sin(21*y-phase);
  const [a,b]=traceAt(o.trace,t),[c,d]=traceAt(o.endTrace??o.trace,t);
  const dx=(o.endBend??bend)*arc+(o.endRipple??ripple)*wave+c,fx=bend*arc+ripple*wave+a;
  const mx=amount*(.34*Math.sin(9*y+phase)+.065*Math.sin(26*y+phase*4));
  const mz=amount*(.46*Math.sin(12*y-phase)+.08*Math.sin(19*y+phase));
  for(let s=0;s<n;s++){
   const q=s*2.399963+phase;
   const distance=n===1?0:Math.sqrt(s/(n-1))*.37;
   const theta=q+amount*(t*(1.6+Math.sin(phase))+.58*Math.sin(6*t+phase)+.39*Math.sin(11*t+q));
   const spread=splay*distance*(1.25+.75*Math.sin(t*11-q));
   const shiftX=mx+(distance+spread)*Math.cos(theta)+amount*.11*Math.sin(19*y+q);
   const shiftZ=mz+(distance+spread)*Math.sin(theta)+amount*.10*Math.sin(27*y-q);
   const taper=1-amount*(1-line(Math.min(1,Math.min(t,1-t)*13)))*(.45+.28*Math.cos(q));
   const radius=(n===1?.5:.45/Math.sqrt(n))*taper*(1+amount*(.17*Math.cos(q)+.13*Math.cos(t*19+q)+.05*Math.sin(37*t+phase)));
   const shade=.83+.17*Math.cos(q*4)+.06*Math.sin(t*12+phase+s);
   for(let k=0;k<sides;k++){
    const idx=(s*ring+j)*sides+k,r=2*Math.PI*k/sides;
    const x=shiftX+radius*Math.cos(r),z=shiftZ+radius*Math.sin(r);
    start.set([x+fx,y,z+b],idx*3);
    end.set([x+dx,y,z+d],idx*3);
    color.set([shade,shade*(.96+.04*Math.sin(q)),shade*(.95+.05*Math.cos(q))],idx*3);
    uv.set([k/sides,t],idx*2);
    if(j===steps)continue;
    const next=k+1===sides?idx+1-sides:idx+1;
    indices.push(idx,idx+sides,next,next,idx+sides,next+sides);
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setIndex(indices);
 g.setAttribute('position',new T.BufferAttribute(start,3));
 g.setAttribute('uv',new T.BufferAttribute(uv,2));
 g.setAttribute('color',new T.BufferAttribute(color,3));
 g.computeVertexNormals();
 if(start.some((x,i)=>x!==end[i])){
  const target=new T.BufferGeometry();
  target.setIndex(g.index);
  target.setAttribute('position',new T.BufferAttribute(end,3));
  target.computeVertexNormals();
  g.morphAttributes.position=[target.attributes.position];
  g.morphAttributes.normal=[target.attributes.normal];
 }
 return g;
}
