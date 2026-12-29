// Data-only spatial signals. A bounded world-space volume shades existing
// surfaces, so it never occludes tissue, casts a shadow or fills empty space.
export function validateSignals(spec,vec){
 if(spec==null)return [];
 if(!Array.isArray(spec)||spec.length>4)throw Error('signal');
 return spec.map(s=>{
  if(!s||!Array.isArray(s.keys)||s.keys.length<2||s.keys.length>12)throw Error('signal');
  const keys=s.keys.map((k,i)=>{
   if(!Array.isArray(k)||k.length!==2||!k.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||i&&k[0]<=s.keys[i-1][0])throw Error('signal');
   return k;
  });
  const axis=s.axis??'-y';
  if(!['x','y','z','-x','-y','-z'].includes(axis))throw Error('signal');
  const palette=s.palette??['#1981cb','#15cbb5','#ffcb52'];
  if(!Array.isArray(palette)||palette.length!==3||palette.some(c=>typeof c!=='string'||!/^#[a-f0-9]{6}$/i.test(c)))throw Error('signal');
  const clamp=(x,d)=>Number.isFinite(x)?Math.max(0,Math.min(1,x)):d;
  return {at:vec(s.at,-12,12),size:vec(s.size,.001,24),axis,keys,palette,opacity:clamp(s.opacity,.78),irregularity:clamp(s.irregularity,.14)};
 });
}
export function level(keys,t){
 if(t<=keys[0][0])return keys[0][1];
 for(let i=1;i<keys.length;i++){
  const [a,x]=keys[i-1],[b,y]=keys[i];
  if(t<=b)return x+(y-x)*(t-a)/(b-a);
 }
 return keys.at(-1)[1];
}
export function signalRenderer(T,specs){
 const fields=specs.map(s=>({s,value:0}));
 const shaderCode=fields.map(({s},i)=>{
  const axis=s.axis.at(-1),rest='xyz'.replace(axis,'');
  return `{
   vec3 v=(dwPosition-center`+i+`)/span`+i+`;
   float q=0.5`+(s.axis.startsWith('-')?'-':'+')+`v.`+axis+`;
   vec2 uv=v.`+rest+`;
   float f=level`+i+`;
   if(f>0. && q>=0. && q<=1. && max(abs(uv.x),abs(uv.y))<.5){
    float n=.53*dwNoise(uv*9.)+.31*dwNoise(uv*26.)+.16*dwNoise(uv*76.);
    float front=f*(1.-`+s.irregularity.toFixed(4)+`*max(0.,n-.38));
    float ratio=q/max(front,.0001);
    float edge=1.-smoothstep(.29,.5,abs(uv.x));
    float m=(1.-smoothstep(.94,1.,ratio))*edge*(1.-smoothstep(.465,.5,abs(uv.y)));
    float strength=clamp(1.-ratio+.15*(dwNoise(uv*29.+q*21.)-.5),0.,1.);
    vec3 dye=mix(cold`+i+`,mid`+i+`,smoothstep(.0,.53,strength));
    dye=mix(dye,warm`+i+`,smoothstep(.5,1.,strength));
    float light=dot(outgoingLight,vec3(.21,.72,.07));
    outgoingLight=mix(outgoingLight,dye*(.62+.63*sqrt(max(0.,light))),m*`+s.opacity.toFixed(4)+`);
   }
  }`;
 }).join('\n');
 function attach(mat){
  if(!fields.length)return;
  const prev=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-signal-'+shaderCode;
  mat.onBeforeCompile=function(shader,renderer){
   prev.call(this,shader,renderer);
   shader.vertexShader='varying vec3 dwPosition;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n dwPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
   let decl='varying vec3 dwPosition;\n';
   for(const [i,item] of fields.entries()){
    const {s}=item;
    for(const [name,value] of Object.entries({center:new T.Vector3(...s.at),span:new T.Vector3(...s.size),cold:new T.Color(s.palette[0]),mid:new T.Color(s.palette[1]),warm:new T.Color(s.palette[2])})){
     decl+='uniform vec3 '+name+i+';\n';shader.uniforms[name+i]={value};
    }
    decl+='uniform float level'+i+';\n';shader.uniforms['level'+i]=item;
   }
   shader.fragmentShader=decl+`
    float dwHash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
    float dwNoise(vec2 p){vec2 v=floor(p),u=fract(p);u=u*u*(3.-2.*u);
     return mix(mix(dwHash(v),dwHash(v+vec2(1.,0.)),u.x),mix(dwHash(v+vec2(0.,1.)),dwHash(v+vec2(1.)),u.x),u.y);}
   `+shader.fragmentShader.replace('#include <opaque_fragment>',shaderCode+'\n#include <opaque_fragment>');
  };
 }
 return {attach,clear(){for(const item of fields)item.value=0},update(t){for(const item of fields)item.value=level(item.s.keys,t)}};
}
