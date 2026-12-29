import * as T from 'three';
import {noise} from './math-scene.mjs';

// Schematic human skin, not a reconstruction of a measured section.
// Only support vertically stacked tissue sections. Other materials keep their own geometry.
export function skinSections(scene){
 if(scene.anatomy==='generic')return false;
 const roles=new Set(scene.objects.map(o=>o.section));
 return scene.anatomy==='skin'||(roles.has('cellular')&&roles.has('matrix')&&roles.has('lamella')&&
   /人皮|皮肤|肌肤|表皮|真皮|角质层|skin\b|epiderm/i.test([scene.title,scene.note,...scene.objects.map(o=>o.tag)].join(' ')));
}
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const ridgeSites=[[.06,.053,.53],[.235,.037,1.12],[.36,.066,.61],[.57,.049,1.33],[.718,.025,.46],[.882,.057,1.15]];
export function skinRelief(x,z,junction){
 const u=x+.5;
 if(!junction){
  const broad=.61*noise(u*4.9,z*2.8)+.38*noise(u*11.2+9,z*5);
  const micro=.23*noise(u*32,z*12)+.105*noise(96*u,49*z);
  return clamp(broad+micro-.44*Math.exp(-(((u-.42-.08*z)/.018)**2)),-1,1);
 }
 // Unequal papillae, irregular spacing and a shared footprint on both cut faces.
 const offset=u+.017*noise(7*u,2*z)+.026*z;
 let relief=-.46+.18*noise(9*u,3*z)+.09*noise(24*u,6*z);
 for(const [point,width,amp] of ridgeSites){
  const v=(offset-point)/width;
  relief+=amp*Math.exp(-v*v);
 }
 return clamp(relief,-1,1);
}
export function skinCutaway(o){
 const g=new T.BoxGeometry(1,1,1,144,18,32),p=g.attributes.position,uv=g.attributes.uv;
 const [width,height,depth]=o.size,[upper,lower]=o.boundary??[0,0];
 const cornified=o.section==='lamella';
 const side=Math.min(1,depth/width);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),f=.5+y;
  const base=skinRelief(x,z,false),junction=skinRelief(x,z,true);
  const hi=o.section==='matrix'?junction:base,lo=o.section==='cellular'?junction:base;
  // Dampen surface ripples inside the tissue. Keep shared boundaries exact.
  const fTop=1-f;
  const lowerShape=o.section==='matrix'?lo:fTop*lo;
  const upperShape=o.section==='matrix'?hi*f:hi;
  const blend=clamp(height/(Math.abs(lower)+Math.abs(upper)+.001)-2,0,1);
  const linear=fTop*lower*lo+f*upper*hi;
  const tapered=fTop*lower*lowerShape+f*upper*upperShape;
  p.setY(i,y+(linear+(tapered-linear)*blend)/height);
  const n=g.attributes.normal;
  // Side faces crop the same scale of tissue. The upper surface uses a dedicated atlas patch.
  const cap=cornified&&n.getY(i)>.5;
  const u=uv.getX(i),v=uv.getY(i);
  const sx=Math.abs(n.getX(i))>.5;
  uv.setXY(i,sx?(n.getX(i)>0?1-side:0)+u*side:u,cap?.509+v*.49:cornified?.003+v*.49:v);
 }
 g.computeVertexNormals();
 return g;
}

function specimenTexture(o){
 const w=1024,h=clamp(Math.round(w*o.size[1]/o.size[0]),126,740);
 const cornified=o.section==='lamella';
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=cornified?h*2:h;
 const ctx=canvas.getContext('2d');
 let seed=1973;
 const r=()=>((seed=seed*16807%2147483647)/2147483647);
 const jitter=()=>r()-.5;
 function ellipse(x,y,a,b,angle,fill){
  ctx.beginPath();ctx.ellipse(x,y,a,b,angle,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
 }
 function line(points,width,color){
  ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
 }
 function wash(colors){
  const g=ctx.createLinearGradient(0,0,0,h);
  for(const [y,c] of colors)g.addColorStop(y,c);
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 }
 // Pale fibre bundles made from interleaved, locally coherent fine strands.
 function dermis(){
  wash([[0,'#f3d6dd'],[.26,'#f8dce0'],[1,'#efc5cb']]);
  for(let k=0;k<420;k++){
   const x=r()*w,y=r()*h,a=jitter()*3.14,cos=Math.cos(a),sin=Math.sin(a);
   const phase=r()*6.28,freq=.021+r()*.026,length=45+r()*158,rad=(3+10*r())*(.38+y/h);
   const pt=(t,shift)=>{
    const n=shift+6*Math.sin(phase+t*freq)+2.5*Math.sin(phase*3+t*.084)+.00055*t*t;
    return [x+t*cos-sin*n,y+t*sin+cos*n];
   };
   const steps=Array.from({length:31},(_,i)=>length*(i/15-1));
   const color=r()>.43?'#d6869d57':'#fff9ef83';
   line(steps.map(t=>pt(t,0)),rad*1.7,color);
   for(let j=0;j<6;j++){
    const shift=jitter()*rad*1.9;
    line(steps.map(t=>pt(t,shift+jitter()*1.4)),.65+r()*1.6,j%3?'#fff8ef67':'#a45b7b40');
   }
  }
  for(let i=0;i<115;i++){
   const x=r()*w,y=r()*h,a=jitter()*3;
   ellipse(x,y,6+r()*7,1.3+r()*1.7,a,'#6839629e');
  }
 }
 function corneum(){
  // Upper half of texture: fine surface furrows, no cut-face stripes.
  wash([[0,'#f2c7a7'],[1,'#f9dac0']]);
  for(const angle of [-.61,.89,.2])for(let i=0;i<26;i++){
   const y=r()*h*3-h,x0=w*r(),phase=r()*9;
   const pts=[];
   for(let x=0;x<=w;x+=6)pts.push([x,y+(x-x0)*Math.tan(angle)*.38+2.4*Math.sin(.037*x+phase)]);
   line(pts,2,'#b8785640');line(pts.map(([x,y])=>[x,y+1.4]),1.7,'#fff4db70');
  }
  ctx.save();ctx.translate(0,h);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
  wash([[0,'#fae6d2'],[.55,'#f8d6c4'],[1,'#efb6b5']]);
  for(let j=0;j<22;j++){
   const phase=r()*6.28,yy=h*j/22;
   for(let x=-24;x<w;){
    const length=20+r()*105;
    const points=[];
    for(let t=0;t<length;t+=3)points.push([x+t,yy+2*Math.sin(.034*(x+t)+phase)+1.9*jitter()+2*Math.sin(t/length*3.14)]);
    line(points,r()*3+.6,j%3===0?'#c47e898f':'#fff7ecc9');
    x+=length+r()*14;
   }
  }
  ctx.restore();
 }
 function epidermis(){
  wash([[0,'#b07795'],[.038,'#c893b1'],[.13,'#e6b3bc'],[.34,'#f4c8c7'],[.76,'#e5aeb7'],[.91,'#cf8da1'],[1,'#935574']]);
  // Cells flatten progressively near the granular layer; nuclei follow the
  // layer, with a denser palisade along the dermal interface.
  function nucleus(x,y,a,b,angle,basal){
   ellipse(x,y,a*1.24,b*1.22,angle,'#fff1df52');
   ellipse(x,y,a,b,angle,basal?'#4c2252ed':r()>.32?'#633467b8':'#804d7f94');
   ellipse(x+a*.07,y-b*.08,a*.78,b*.78,angle,'#95618875');
   for(let n=0;n<5;n++){
    const u=a*jitter(),v=b*jitter();
    ellipse(x+u*Math.cos(angle)-v*Math.sin(angle),y+u*Math.sin(angle)+v*Math.cos(angle),r()*1.5+.65,1,angle,'#3b1f498c');
   }
  }
  const count=clamp(Math.round((o.columns||18)*2.25),24,50);
  const rows=clamp(Math.round(o.rows?o.rows*1.25:h/(w/count)*1.3),7,20);
  const rowAt=j=>h*(.025+.89*(j/rows)**1.18);
  for(let j=0;j<rows;j++){
   const top=rowAt(j),bot=rowAt(j+1),v=(top+bot)/2/h;
   const dy=bot-top,dx=w/count*(1.5-.85*v);
   for(let i=-1;i<=Math.ceil(w/dx);i++){
    const x=dx*(i+(j%2)*.5+.76*jitter()),y=(top+bot)/2+dy*(.72*jitter()+.29*noise(x/93,j));
    const a=dx*(.42+r()*.17),b=dy*(.4+r()*.22),ang=jitter()*v;
    ctx.beginPath();
    for(let l=0;l<7;l++){
     const t=l*Math.PI*2/7+ang,scale=.85+r()*.33;
     ctx.lineTo(x+a*scale*Math.cos(t),y+b*scale*Math.sin(t));
    }
    ctx.closePath();ctx.fillStyle=r()>.45?'#ffeede45':'#b454831a';ctx.fill();
    ctx.strokeStyle='#fff2dd73';ctx.lineWidth=1.5;ctx.stroke();
    if(r()>.09){
     const scale=.67+.52*r();
     nucleus(x+a*.33*jitter(),y+b*.27*jitter(),
      scale*Math.min(13,a*.62),scale*Math.min(9,b*(.23+v*.52)),ang*(1+v),false);
    }
   }
  }
  for(let n=0;n<1550;n++)ellipse(w*r(),.115*h*r()**1.5,1+r()*2.7,.6+r()*1.4,jitter(),'#4c2259a3');
  const spacing=clamp(h*.05,13,24);
  for(let x=0;x<w;x+=spacing*(.78+r()*.4)){
   const y=h*(.956+.012*jitter()),angle=jitter()*.75;
   nucleus(x,y,spacing*(.28+.1*r()),h*(.024+.015*r()),angle,true);
  }
  line([[0,h-1],[w,h-1]],3,'#58274695');
 }
 if(cornified)corneum();else if(o.section==='matrix')dermis();else epidermis();
 const img=ctx.getImageData(0,0,w,canvas.height);
 for(let i=0;i<img.data.length;i+=4){
  const n=(r()+r()-1)*34;
  for(let j=0;j<3;j++)img.data[i+j]+=n;
 }
 ctx.putImageData(img,0,0);
 const map=new T.CanvasTexture(canvas);
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 return map;
}
const maps=new Map();
export function skinMaterialMap(o,mat){
 const key=JSON.stringify([o.section,o.size,o.columns,o.rows]);
 if(!maps.has(key))maps.set(key,specimenTexture(o));
 const map=maps.get(key);
 // The atlas already contains the different tissue stains; retain the
 // designer's tint without applying a second full-strength stain.
 mat.color.lerp(new T.Color(0xffffff),.72);
 Object.assign(mat,{map,bumpMap:map,bumpScale:.0012,roughness:o.roughness??.88,specularIntensity:.12,ior:1.36});
}
