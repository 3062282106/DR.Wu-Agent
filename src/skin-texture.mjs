// A tileable relief map for synthetic skin replicas. No measured skin data.
export function replicaMaps(n=512){
 let state=41;
 const rand=()=>((state=state*16807%2147483647)/2147483647);
 const count=31,sites=Array.from({length:count**2},()=>[.15+rand()*.7,.15+rand()*.7,rand()]);
 const grids=[5,13,32,94,244,411].map(size=>{
  const values=Float32Array.from({length:size*size},()=>rand()-.5);
  return (x,y)=>{
   const u=x*size,v=y*size,a=Math.floor(u),b=Math.floor(v);
   const sample=(dx,dy)=>values[(a+dx)%size+size*((b+dy)%size)];
   const smooth=t=>t*t*(3-2*t),sx=smooth(u-a),sy=smooth(v-b);
   return (sample(0,0)*(1-sx)+sample(1,0)*sx)*(1-sy)+(sample(0,1)*(1-sx)+sample(1,1)*sx)*sy;
  };
 });
 const surface=new Uint8Array(n*n*4),normal=new Uint8Array(n*n*4);
 const height=new Uint8Array(n*n),color=new Uint8Array(n*n*4);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const u0=i/n,v0=j/n;
  const large=grids[0](u0,v0),tone=grids[1](u0,v0),fine=grids[2](u0,v0);
  const rough=grids[3](u0,v0),micro=grids[4](u0,v0);
  const fleck=grids[5](u0,v0);
  // Warped facets with shallow branched creases and scattered follicles.
  const x=u0*count+.62*tone+.28*large+.115*fine+.033*rough+.012*micro;
  const y=v0*count+.59*large+.35*tone+.14*fine+.046*rough+.018*micro;
  let a=10,b=10,t=0;
  for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++)for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++){
   const [dx,dy,k]=sites[(u+count)%count+count*((v+count)%count)];
   const d=(x-u-dx)**2+1.47*(y-v-dy)**2;
   if(d<a){b=a;a=d;t=k}else if(d<b)b=d;
  }
  const crease=Math.exp(-17*(Math.sqrt(b)-Math.sqrt(a)))*(.53+.56*fine+.28*large);
  const branch=Math.exp(-60*Math.abs(.55*fine+.23*tone+.09*rough+.018*micro));
  const line=Math.sin(2*Math.PI*(5*u0+13*v0+.48*large+.30*tone+.16*fine+.025*rough));
  const furrow=Math.exp(-31*(1-line))*Math.max(0,.28+.86*tone+.6*fine);
  const r=a*(49+190*((t*31)%1));
  const pore=t>.76?Math.exp(-r):0;
  const lip=t>.76?Math.exp(-.57*(r-2.5)**2):0;
  const grain=rand()-.5;
  const p=j*n+i;
  height[p]=Math.min(255,Math.max(0,151+grain*9+31*rough+17*micro+11*fleck+26*fine-42*crease-98*pore+16*lip-55*furrow-17*branch));
  const pigment=9*grain+16*large+13*tone+9*micro+9*rough+6*fleck-12*crease-53*pore-15*furrow-7*branch;
  const rose=22*large-16*tone+10*fine-11*pore;
  const byte=x=>Math.min(255,Math.max(0,x));
  color[4*p]=byte(222+pigment);
  color[4*p+1]=byte(216+pigment+rose);
  color[4*p+2]=byte(219+pigment+rose*.65+9*tone);
  color[4*p+3]=255;
  surface[4*p]=height[p];
  surface[4*p+2]=byte(128+122*large+100*tone+66*fine+53*rough+32*micro+31*grain);
  surface[4*p+1]=byte(215+60*rough+36*fine+39*micro+21*large+41*crease+41*pore);
  surface[4*p+3]=255;
 }
 // Tangent-space normals keep the micro-relief stable under zoom and oblique light.
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const p=j*n+i;
  const x=(height[j*n+(i+n-1)%n]-height[j*n+(i+1)%n])*.009;
  const y=(height[((j+n-1)%n)*n+i]-height[((j+1)%n)*n+i])*.012;
  const scale=127/Math.sqrt(1+x*x+y*y);
  normal[4*p]=128+x*scale;normal[4*p+1]=128+y*scale;
  normal[4*p+2]=128+scale;normal[4*p+3]=255;
 }
 return {height,color,normal,surface};
}
