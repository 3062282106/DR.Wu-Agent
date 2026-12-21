// A tileable relief map for synthetic skin replicas. No measured skin data.
export function replicaMaps(n=512){
 let state=41;
 const rand=()=>((state=state*16807%2147483647)/2147483647);
 const count=26,sites=Array.from({length:count**2},()=>[.15+rand()*.7,.15+rand()*.7,rand()]);
 const height=new Uint8Array(n*n),color=new Uint8Array(n*n*4);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=i/n*count+.16*Math.sin(j/n*Math.PI*12)+.03*Math.sin(i*2*Math.PI*31/n);
  const y=j/n*count+.14*Math.sin(i/n*Math.PI*8)+.03*Math.sin(j*2*Math.PI*41/n);
  let a=10,b=10,t=0;
  for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++)for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++){
   const [dx,dy,k]=sites[(u+count)%count+count*((v+count)%count)];
   const d=(x-u-dx)**2+(y-v-dy)**2;
   if(d<a){b=a;a=d;t=k}else if(d<b)b=d;
  }
  const crease=Math.exp(-18*(Math.sqrt(b)-Math.sqrt(a)));
  const pore=t>.76?Math.exp(-115*a):0;
  const grain=rand()-.5;
  const p=j*n+i;
  height[p]=165+grain*23-61*crease-110*pore+12*t;
  const c=240+10*grain+8*t-18*crease-74*pore;
  color[p*4]=c;color[p*4+1]=c-6*crease-18*pore;color[p*4+2]=c-9*crease-21*pore;color[p*4+3]=255;
 }
 return {height,color};
}
