import * as T from 'three';
import {bundleGeometry} from './fibril.mjs';

// Coordinates are local to the specimen. Both endpoints share topology and
// texture coordinates, so details do not swim when the shape relaxes.
export function organicGeometry(o,index){
 if(o.shape==='fiber')return bundleGeometry(o,index);
 const sheet=o.shape==='sheet';
 const g=sheet?new T.BoxGeometry(1,1,1,44,4,14):new T.SphereGeometry(.5,56,32);
 const p=g.attributes.position,phase=index*2.39996;
 const bend=o.bend??0,end=o.endBend??bend;
 const strength=o.irregularity??.55;
 const ripple=o.ripple??0,endRipple=o.endRipple??ripple;
 const delta=new Float32Array(p.count*3);
 const pigments=[];
 for(let i=0;i<p.count;i++){
  let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const edge=Math.abs(y)*2;
  if(sheet){
   const a=x*o.size[0]+o.at[0],b=z*o.size[2]+o.at[2];
   const fold=.39*Math.sin(a*2+b)+.17*Math.cos(a*5-b*3)+.1*Math.sin(x*13+phase);
   const tip=Math.max(Math.abs(x),Math.abs(z))*2;
   y=y*(1-.32*tip**20)+strength*(fold+.05*Math.sin(11*a+4*b+phase));
   z*=1+strength*.048*Math.sin(x*13+phase)-.014*edge**2;
   x*=1+strength*.025*Math.sin(z*12+phase)-.007*edge**2;
  }else{
   const azimuth=Math.atan2(z,x);
   const scallop=.09*Math.sin(3*azimuth+phase)+.052*Math.cos(6*azimuth-phase)+.025*Math.cos(12*azimuth+2*phase);
   const r=1+strength*(scallop*(1-edge)+.08*Math.sin(x*8+z*5+phase)+.05*Math.cos(z*13-y*7));
   const s=(1+.15*edge*edge)*r;
   x*=s;z*=s;
   y=Math.tanh(3.2*y)*.54*r+strength*(.069*Math.sin(x*9+z*4+phase)+.024*Math.sin(x*23-z*12));
  }
  const pigment=.84+.085*Math.sin(phase+z*5+x*13)+.055*Math.sin(y*9+phase)+.07*edge;
  pigments.push(pigment,pigment*(.94+.06*edge),pigment*(.92+.08*edge));
  const axis=T.MathUtils.clamp(x,-.5,.5);
  const arc=1-4*axis*axis;
  const undulation=.74*Math.sin(axis*13+phase)+.26*Math.sin(axis*21-phase);
  const offset=bend*arc+ripple*undulation;
  y+=offset;
  delta[3*i+1]=(end-bend)*arc+(endRipple-ripple)*undulation;
  p.setXYZ(i,x,y,z);
 }
 g.setAttribute('color',new T.Float32BufferAttribute(pigments,3));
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
 return maps={map:make(218,29),bumpMap:make(128,48),roughnessMap:make(224,20)};
}
function sheetFace(g,i){
 if(g.type!=='BoxGeometry')return -1;
 const {widthSegments:w,heightSegments:h,depthSegments:d}=g.parameters;
 const side=2*(h+1)*(d+1);
 return i<side?0:i<side+2*(w+1)*(d+1)?1:2;
}
export function tissueFinish(material,g,o,index){
 const fiber=o.shape==='fiber',sheet=o.shape==='sheet';
 Object.assign(material,tissueMaps(),{bumpScale:fiber?.0012:sheet?.002:.003,specularIntensity:fiber?.22:.16,ior:1.38});
 // Soft transmitted edge on thin tissues. Use the object's own tint and normals, not a white clear coat.
 const prev=material.onBeforeCompile;
 material.onBeforeCompile=shader=>{
  prev(shader);
  if(o.shape==='mosaic'||o.shape==='field'){
   // Irregular fine relief in specimen coordinates, filtered by mipmaps.
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 pM=vMapUv;
    vec2 wM=pM+vec2(texture2D(map,pM*1.4).r,texture2D(map,pM*1.7+1.3).r)*.048;
    float granule=texture2D(map,wM*2.73).r-.85;
    float grain=texture2D(map,pM*6.33).r-.85;
    float tissue=texture2D(map,wM*.69).r-.85;
    float fine=texture2D(map,pM*13.6).r-.85;
    float microrelief=clamp(.68+.85*tissue+.63*granule+1.6*grain+2.95*fine,.16,1.6);
    diffuseColor.rgb*=mix(.95,clamp(microrelief,.48,1.25),.47);
   `);
  }
  if(fiber){
   // Sub-strand relief follows the strand even as it flexes. Attenuate detail
   // smaller than a screen pixel to avoid shimmering during playback.
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec2 pFiber=vMapUv;
    float grainPhase=116.*pFiber.x+1.4*sin(7.*pFiber.y)+.6*sin(22.*pFiber.y);
    float detail=(1.-smoothstep(.65,3.14,fwidth(grainPhase)))*sin(grainPhase);
    diffuseColor.rgb*=.97+.075*detail+.045*sin(12.*pFiber.y+6.*pFiber.x);
   `);
  }
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   float edgeLoss=1.-abs(normal.z);
   vec3 lightThrough=normalize(mat3(viewMatrix)*vec3(-.48,.82,-.31));
   float forward=clamp(.51+dot(lightThrough,normal)*.49,0.,1.);
   vec3 tintThrough=sqrt(max(diffuseColor.rgb,vec3(0.)));
   outgoingLight+=tintThrough*(.014+.095*forward+.15*edgeLoss*edgeLoss*forward);
   #include <opaque_fragment>`);
 };
 material.customProgramCacheKey=()=>prev.toString()+(fiber?'fiber':o.shape==='mosaic'||o.shape==='field'?'mosaic':'tissue');
 const uv=g.attributes.uv;
 const [w,h,d]=o.size,span=Math.max(w,h,d);
 for(let i=0;i<uv.count;i++){
  const face=sheetFace(g,i);
  const side=face===0,top=face===1;
  const sphere=o.shape==='cell'||o.shape==='sphere';
  const u=sphere?Math.PI*Math.max(w,d):o.shape==='fiber'?Math.PI*w:side?d:w;
  const v=sphere?1.6*h:top||o.shape==='mosaic'?d:h;
  uv.setXY(i,uv.getX(i)*Math.max(.07,3*u/span)+index*.37,uv.getY(i)*Math.max(.07,3*v/span)+index*.61);
 }
}
