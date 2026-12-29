import * as T from 'three';
// One material coordinate system across neighboring layers. Shared amplitudes
// yield matching borders even when the two sheets have different thicknesses.
export function cutaway(o){
 const g=new T.BoxGeometry(1,1,1,96,12,12),p=g.attributes.position;
 const [w,h,d]=o.size;
 const [upper,lower]=o.boundary??[0,0];
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const v=x*27+z*1.35;
  const undulation=.59*Math.sin(v)+.23*Math.cos(1.94*v+.6)+.12*Math.sin(3*v)+.055*Math.cos(6.2*v);
  const offset=T.MathUtils.lerp(lower,upper,y+.5)*undulation;
  p.setY(i,y+offset/h);
  p.setZ(i,z+.012*Math.sin(x*31+z*4)+.004*Math.sin(83*x));
 }
 g.computeVertexNormals();
 return g;
}
export function sectionMaterial(o,mat){
 const tile=document.createElement('canvas');
 const w=tile.width=1024,h=tile.height=Math.round(Math.min(1024,Math.max(128,1024*o.size[1]/o.size[0])));
 const ctx=tile.getContext('2d');
 let seed=3947;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 ctx.fillStyle='#eee6e6';ctx.fillRect(0,0,w,h);
 function ellipse(x,y,a,b,angle,fill){
  ctx.beginPath();ctx.ellipse(x,y,a,b,angle,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
 }
 if(o.section==='matrix'){
  for(let i=0;i<170;i++){
   const x=rand()*w,y=rand()*h,phase=rand()*6,slope=rand()-.5;
   ctx.lineWidth=1+rand()*4;
   ctx.strokeStyle=i%2?'#fff9fa98':'#8e526d2b';
   ctx.beginPath();
   for(let j=-230;j<230;j+=3)ctx.lineTo(x+j,y+j*slope+9*Math.sin(j/59+phase)+4*Math.sin(j/18+phase));
   ctx.stroke();
  }
 }else{
  const layers=o.section==='lamella';
  const dx=w/(o.columns??(layers?10:21)),dy=h/(o.rows??Math.max(2,Math.round(h/(dx*(layers?.13:.78)))));
  for(let j=-1;j<h/dy+1;j++)for(let i=-1;i<w/dx+1;i++){
   const x=dx*(i+(j%2)*.5+.3*rand()),y=dy*(j+.33+.35*rand())+dy*.15*Math.sin(x*.018);
   const a=dx*(.49+rand()*.14),b=dy*(.48+rand()*.15),angle=(rand()-.5)*(layers?.10:.64);
   ellipse(x,y,a,b,angle,'#98567955');
   ellipse(x,y,a*.96,b*.91,angle,rand()>.4?'#fffafaaf':'#f4e1e8aa');
   if(!layers){
    const nx=x+a*(rand()-.5)*.62,ny=y+b*(rand()-.5)*.54;
    ellipse(nx,ny,a*.39,b*.46,angle,'#99649188');
    ellipse(nx,ny,a*.28,b*.35,angle,'#7045758c');
    ellipse(nx+2,ny-2,a*.1,b*.11,angle,'#f6d5e950');
   }
  }
 }
 const pixels=ctx.getImageData(0,0,w,h);
 for(let i=0;i<pixels.data.length;i+=4){
  const grain=(rand()+rand()-1)*23;
  for(let j=0;j<3;j++)pixels.data[i+j]+=grain;
 }
 ctx.putImageData(pixels,0,0);
 const map=new T.CanvasTexture(tile);map.colorSpace=T.SRGBColorSpace;
 map.anisotropy=4;
 Object.assign(mat,{map,bumpMap:map,bumpScale:.002,roughness:o.roughness??.86,specularIntensity:.12,ior:1.36});
}
