import * as T from 'three';

// Coordinates are local to the specimen. Both endpoints share topology and
// texture coordinates, so details do not swim when the shape relaxes.
export function organicGeometry(o,index){
 const fibre=o.shape==='fiber',sheet=o.shape==='sheet';
 const g=fibre?new T.CylinderGeometry(.5,.5,1,12,32):
  sheet?new T.BoxGeometry(1,1,1,32,2,12):new T.SphereGeometry(.5,36,22);
 const p=g.attributes.position,phase=index*2.39996;
 const power=v=>Math.sign(v)*Math.pow(Math.abs(v),.57);
 const bend=o.bend??0,end=o.endBend??bend;
 const strength=o.irregularity??.55;
 const ripple=o.ripple??(fibre?.82*strength:0),endRipple=o.endRipple??ripple;
 const delta=new Float32Array(p.count*3);
 for(let i=0;i<p.count;i++){
  let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  if(fibre){
   const r=1+strength*(.1*Math.sin(y*21+phase)+.06*Math.sin(y*45));
   x=x*r+strength*.28*Math.sin(y*9+phase);z=z*r+strength*.46*Math.sin(y*12-phase);
  }else if(sheet){
   const a=x*o.size[0]+o.at[0],b=z*o.size[2]+o.at[2];
   y+=strength*(.42*Math.sin(a*2+b)+.19*Math.cos(a*5-b*3)+.11*Math.sin(x*13+phase));
   z*=1+strength*.052*Math.sin(x*13+phase);x*=1+strength*.025*Math.sin(z*12+phase);
  }else{
   const r=1+strength*(.11*Math.sin(x*8+z*5+phase)+.06*Math.cos(z*13-y*7)+.025*Math.sin(x*27+z*17));
   x=.5*power(2*x)*r;z=.5*power(2*z)*r;y=.5*power(2*y)*r+strength*.075*Math.sin(x*9+z*4+phase);
  }
  const axis=fibre?y:x;
  const arc=1-4*axis*axis;
  const undulation=.74*Math.sin(axis*13+phase)+.26*Math.sin(axis*21-phase);
  const offset=bend*arc+ripple*undulation;
  if(fibre)x+=offset;else y+=offset;
  delta[3*i+(fibre?0:1)]=(end-bend)*arc+(endRipple-ripple)*undulation;
  p.setXYZ(i,x,y,z);
 }
 g.computeVertexNormals();
 if(end!==bend||ripple!==endRipple){
  const target=g.clone(),q=target.attributes.position;
  for(let i=0;i<delta.length;i++)q.array[i]+=delta[i];
  target.computeVertexNormals();
  g.morphAttributes.position=[q];g.morphAttributes.normal=[target.attributes.normal];
 }
 return g;
}

// One shared, tileable height/albedo field. Each object only varies UVs.
let maps;
function tissueMaps(){
 if(maps)return maps;
 let seed=7919;
 const N=256,values=new Float32Array(N*N);
 for(let n=4;n<=256;n*=2){
  const grid=Float32Array.from({length:n*n},()=>((seed=seed*16807%2147483647)/2147483647-.5));
  const f=(x,y)=>grid[(y%n)*n+x%n];
  for(let i=0;i<values.length;i++){
   const u=i%N*n/N,v=Math.floor(i/N)*n/N,x=u|0,y=v|0;
   const a=T.MathUtils.smoothstep(u-x,0,1),b=T.MathUtils.smoothstep(v-y,0,1);
   values[i]+=((1-a)*f(x,y)+a*f(x+1,y))*(1-b)+((1-a)*f(x,y+1)+a*f(x+1,y+1))*b;
  }
 }
 const make=(base,amount)=>{
  const bytes=new Uint8Array(N*N*4);
  values.forEach((v,i)=>{
   const k=T.MathUtils.clamp(base+amount*v,0,255);
   bytes.set([k,k,k,255],4*i);
  });
  const t=new T.DataTexture(bytes,N,N);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
 };
 return maps={map:make(195,55),bumpMap:make(128,66),roughnessMap:make(229,24)};
}
function sheetFace(g,i){
 if(g.type!=='BoxGeometry')return -1;
 const {widthSegments:w,heightSegments:h,depthSegments:d}=g.parameters;
 const side=2*(h+1)*(d+1);
 return i<side?0:i<side+2*(w+1)*(d+1)?1:2;
}
export function tissueFinish(material,g,o,index){
 Object.assign(material,tissueMaps(),{bumpScale:.022,specularIntensity:.32,ior:1.39});
 material.roughness=o.roughness??.84;
 const uv=g.attributes.uv;
 const [w,h,d]=o.size,span=Math.max(w,h,d);
 for(let i=0;i<uv.count;i++){
  const face=sheetFace(g,i);
  const side=face===0,top=face===1;
  const sphere=o.shape==='cell'||o.shape==='sphere';
  const u=sphere?Math.PI*Math.max(w,d):o.shape==='fiber'?Math.PI*w:side?d:w;
  const v=sphere?1.6*h:top?d:h;
  uv.setXY(i,uv.getX(i)*Math.max(.07,3*u/span)+index*.37,uv.getY(i)*Math.max(.07,3*v/span)+index*.61);
 }
}
