// A tileable relief map for synthetic skin replicas. No measured skin data.
export function replicaMaps(n=512){
 let state=41;
 const rand=()=>((state=state*16807%2147483647)/2147483647);
 const count=37,sites=Array.from({length:count**2},()=>[.15+rand()*.7,.15+rand()*.7,rand()]);
 const grids=[5,13,33,81,164].map(size=>{
  const values=Float32Array.from({length:size*size},()=>rand()-.5);
  return (x,y)=>{
   const u=x*size,v=y*size,a=Math.floor(u),b=Math.floor(v);
   const sample=(dx,dy)=>values[(a+dx)%size+size*((b+dy)%size)];
   const smooth=t=>t*t*(3-2*t),sx=smooth(u-a),sy=smooth(v-b);
   return (sample(0,0)*(1-sx)+sample(1,0)*sx)*(1-sy)+(sample(0,1)*(1-sx)+sample(1,1)*sx)*sy;
  };
 });
 const height=new Uint8Array(n*n),color=new Uint8Array(n*n*4);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const u0=i/n,v0=j/n;
  const large=grids[0](u0,v0),tone=grids[1](u0,v0),fine=grids[2](u0,v0);
  const rough=grids[3](u0,v0),micro=grids[4](u0,v0);
  const x=i/n*count+.5*tone+.18*rough+.16*Math.sin(j/n*Math.PI*12)+.03*Math.sin(i*2*Math.PI*31/n);
  const y=j/n*count+.38*large+.25*fine+.09*micro+.14*Math.sin(i/n*Math.PI*8)+.03*Math.sin(j*2*Math.PI*41/n);
  let a=10,b=10,t=0;
  for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++)for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++){
   const [dx,dy,k]=sites[(u+count)%count+count*((v+count)%count)];
   const d=(x-u-dx)**2+(y-v-dy)**2;
   if(d<a){b=a;a=d;t=k}else if(d<b)b=d;
  }
  const crease=Math.exp(-13*(Math.sqrt(b)-Math.sqrt(a)))*(.68+.52*fine);
  const line=Math.sin(2*Math.PI*(11*u0+23*v0+.36*tone+.08*rough));
  const furrow=Math.exp(-13*(1-line))*(.65+large);
  const pore=t>.87?Math.exp(-70*a):0;
  const grain=rand()-.5;
  const p=j*n+i;
  height[p]=Math.max(0,156+grain*18+26*rough+16*micro+20*fine-54*crease-104*pore-39*furrow);
  const c=226+10*grain+16*large+10*tone+12*micro-14*crease-54*pore-11*furrow;
  color[p*4]=c;color[p*4+1]=c-6*crease-18*pore+10*tone;color[p*4+2]=c-9*crease-21*pore;color[p*4+3]=255;
 }
 return {height,color};
}
