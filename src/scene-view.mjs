import {skinSections,skinCutaway,skinMaterialMap} from './skin-section.mjs';
import {cutaway,sectionMaterial} from './section.mjs';
import {signalRenderer} from './signal-volume.mjs';
import {mosaicGeometry} from './mosaic.mjs';
import {organicGeometry,tissueFinish} from './organic.mjs';
import {background,macroLens} from './studio.mjs';
import {replicaMaps} from './skin-texture.mjs';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {program,cap} from './math-scene.mjs';
const $=s=>document.querySelector(s),data=JSON.parse($('#data').textContent);
for(const [el,k] of Object.entries({'h1':'title',p:'note','#a':'before','#b':'after'}))$(el).textContent=data[k];
const canvas=$('canvas'),range=$('input'),play=$('#play');
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(2,devicePixelRatio));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
const coats=data.coats||[],panes=coats.length||1;
for(const coat of coats){
 const label=document.createElement('span');
 label.textContent=coat.label;$('#panels').append(label);
}
const subject=data.objects.length===1?data.objects[0]:null;
const surfaceView=subject?.finish==='skin'&&['field','pore','surface'].includes(subject.shape)&&
 !subject.rotate.some(Boolean)&&!data.orbitDegrees&&!data.sweep&&data.camera[1]>0&&
 subject.at.every((x,i)=>x===subject.to[i])&&subject.size.every((x,i)=>x===subject.endSize[i]);
const segments=subject?.shape==='field'?128:68;
if((data.signals&&data.objects.every(o=>o.endGap==null&&o.endBend==null&&o.endRipple==null&&!o.endTrace&&!o.formula&&o.shape!=='cap'&&o.at.every((v,i)=>o.to[i]===v&&o.size[i]===o.endSize[i])))||surfaceView&&!subject.endFormula&&!subject.formula?.split(/\s+/).includes('t')){
 renderer.shadowMap.autoUpdate=false;
 renderer.shadowMap.needsUpdate=true;
}
const scene=new T.Scene(),camera=new T.OrthographicCamera(-5,5,3,-3,.01,100);
const signals=signalRenderer(T,data.signals||[]);
let showSignal=true;
if(data.signals?.length){
 const btn=$('#signal');btn.hidden=false;
 btn.onclick=()=>{showSignal=!showSignal;btn.textContent=showSignal?'隐藏信号':'显示信号';dirty=true};
}
if(data.compareLabels&&!coats.length){
 for(const label of data.compareLabels){
  const span=document.createElement('span');span.textContent=label;$('#panels').append(span);
 }
 $('#a').textContent='起点';$('#b').textContent='终点';
}
const tissue=data.objects.some(o=>o.finish==='tissue');
const tessellated=data.objects.some(o=>o.shape==='mosaic');
const network=data.objects.filter(o=>o.shape==='fiber').length>=3;
const hasSection=data.objects.some(o=>o.section);
const skinStack=hasSection&&skinSections(data);
const dark=data.backdrop?data.backdrop==='dark':tissue||data.sweep;
scene.background=background(dark);
if(dark)$('#tags').classList.add('night');
const grain=new Uint8Array(512*512);let seed=17;
for(let i=0;i<grain.length;i++){seed=seed*16807%2147483647;grain[i]=seed%256;}
const bump=new T.DataTexture(grain,512,512,T.RedFormat);
bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.repeat.set(2,2);
bump.generateMipmaps=true;bump.minFilter=T.LinearMipmapLinearFilter;bump.magFilter=T.LinearFilter;bump.needsUpdate=true;
const soft=new T.DirectionalLight(0xe9edff,tissue?.16:.34);soft.position.set(4,1,6);scene.add(soft);
const rim=new T.DirectionalLight(0xf7eeff,tissue?2.55:1.12);rim.position.set(2,3,-4);scene.add(rim);
if(surfaceView){
 rim.color.set(0xffece1);rim.intensity=.69;rim.position.set(2,3,-6);
 soft.intensity=.27;
}
const diffuseOnly=data.objects.every(o=>o.finish==='tissue'&&o.shape!=='cap');
if(!diffuseOnly){
 const env=new T.PMREMGenerator(renderer);
 const room=new RoomEnvironment();
 scene.environment=env.fromScene(room,.04).texture;
 room.dispose();env.dispose();
 scene.environmentIntensity=tissue?.18:.32;
}
// Derive a single studio exposure from base colours for the whole sequence.
const substrate=data.objects.filter(o=>o.section);
const luminance=substrate.reduce((sum,o)=>{
 const c=new T.Color(o.color);return sum+.2126*c.r+.7152*c.g+.0722*c.b;
},0)/Math.max(1,substrate.length);
const gain=hasSection&&data.optics!=='reflectance'?T.MathUtils.clamp(1.18-.36*luminance,.9,1.15):1;
const lamp=new T.DirectionalLight(0xfff4eb,tissue?2.12*gain:1.75);
if(surfaceView){lamp.position.set(-6,4,-2);lamp.intensity=1.94;}
else lamp.position.set(-4.8,6,3.8);
lamp.castShadow=true;
const resolution=(diffuseOnly&&canvas.clientWidth<800)||data.objects.length>24?1024:2048;
lamp.shadow.mapSize.set(resolution,resolution);lamp.shadow.normalBias=.009;
lamp.shadow.bias=-.00012;
Object.assign(lamp.shadow.camera,{left:-9,right:9,top:9,bottom:-9});
lamp.shadow.camera.updateProjectionMatrix();
scene.add(lamp,new T.HemisphereLight(0xfffaf7,0xb4a6a5,hasSection?.97*gain:diffuseOnly?.48:tissue?.22:.38));
function geometry(k){
 if(k==='field'){const g=new T.BoxGeometry(1,1,1,segments,1,segments);return g;}
 if(k==='cap')return new T.LatheGeometry(Array.from({length:41},(_,i)=>new T.Vector2(i/40,1-i/40)),80);
 if(k==='slab')return new RoundedBoxGeometry(1,1,1,5,.045);
 if(k==='sphere')return new T.SphereGeometry(.5,64,48);
 if(k==='drop'){
  const g=new T.SphereGeometry(.5,64,40,0,Math.PI*2,0,Math.PI*.5);
  g.scale(1,2,1);g.translate(0,-.5,0);return g;
 }
 if(k==='rod')return new T.CylinderGeometry(.5,.5,1,64);
 if(k==='cone')return new T.ConeGeometry(.5,1,64);
 if(k==='ring'){const g=new T.TorusGeometry(.43,.07,24,80);g.rotateX(Math.PI/2);g.scale(1,1/.14,1);return g;}
 const g=new T.BoxGeometry(1.001,1,1.001,100,1,100);
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++){
  if(p.getY(i)<0){p.setY(i,-1.03);continue;}
  const x=p.getX(i),z=p.getZ(i),r=Math.hypot(x,z);
  p.setY(i,k==='pore'?-.92*Math.exp(-105*r*r):k==='wave'?.45*Math.sin(x*25+Math.sin(z*9)):.14*Math.sin(x*55+Math.cos(z*36))+.1*Math.sin(z*70+x*17));
 }
 if(k==='pore'){
  const colors=[];
  for(let i=0;i<p.count;i++){
   const depth=Math.exp(-90*(p.getX(i)**2+p.getZ(i)**2));
   colors.push(1-depth*.52,1-depth*.82,1-depth*.76);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 }
 g.computeVertexNormals();return g;
}
// Analytic water/air interface with reflected strip lights and a refracted substrate.
function dropMaterial(o){
 const base=data.objects.find(k=>k.shape==='slab'&&Math.abs(k.at[0]-o.at[0])<k.size[0]/2&&Math.abs(k.at[2]-o.at[2])<k.size[2]/2);
 const replica=base?.finish==='skin'&&!base.rotate.some(Boolean)&&!o.rotate.some(Boolean)&&base.at.every((x,i)=>x===base.to[i])&&base.size.every((x,i)=>x===base.endSize[i]);
 if(replica&&!skin)skinMaterial({});
 return new T.ShaderMaterial({
  defines:replica?{REPLICA:1}:{},
  uniforms:{...(replica?{surfaceMap:{value:skin.diffuse},panel:{value:new T.Vector4(base.at[0],base.at[2],base.size[0],base.size[2])}}:{}),base:{value:new T.Color(base?.color||'#B6C4C3')},tint:{value:new T.Color(o.color)},height:{value:1}},
  vertexShader:`varying vec3 n; varying float y; varying vec3 world;
    void main(){world=(modelMatrix*vec4(position,1.)).xyz;n=normalMatrix*normal;y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 n; varying float y;varying vec3 world;
   #ifdef REPLICA
    uniform sampler2D surfaceMap;
    uniform vec4 panel;
   #endif
   uniform vec3 base,tint;uniform float height;
   float box(vec2 p,vec2 size,float blur){return 1.-smoothstep(-blur,blur,max(abs(p.x)-size.x,abs(p.y)-size.y));}
   void main(){
    vec3 N=normalize(n),I=vec3(0.,0.,-1.),R=reflect(I,N),D=refract(I,N,1./1.333);
    float z=clamp(N.z,0.,1.),f=.021+.979*pow(1.-z,5.);
    vec3 worldDir=normalize((vec4(D,0.)*viewMatrix).xyz);
    float h=y/max(height,.001);
    float g=smoothstep(-.34,-.04,worldDir.y);
    vec3 fill=mix(base*mix(tint,vec3(1.),.58)*vec3(1.,1.12,1.05),vec3(.012,.061,.071),g);
    #ifdef REPLICA
     vec2 hit=world.xz+worldDir.xz*y/max(.14,-worldDir.y);
     vec2 st=.5+vec2(1.,-1.)*(hit-panel.xy)/panel.zw;
     vec3 sampleColor=texture2D(surfaceMap,st).rgb;
     fill*=mix(vec3(1.),sampleColor,1.-g);
    #endif
    fill*=.67+.59*smoothstep(.0,.56,h);
    fill*=mix(vec3(1.),vec3(1.13,1.04,1.16),h);
    fill+=vec3(.008,.028,.05)*smoothstep(.02,.35,h);
    fill+=vec3(.43,.8,1.)*exp(-pow(abs(worldDir.y+.18)*11.,2.))*.37;
    vec3 env=mix(vec3(.018,.052,.065),vec3(.51,.86,.97),smoothstep(.12,.9,R.y));
    vec3 color=mix(fill,env,f);
    float sky=smoothstep(.25,.98,R.y);
    color+=vec3(.32,.49,.58)*sky*sky*(.15+.85*f);
    vec2 uv=mat2(.93,.37,-.37,.93)*R.xy;
    float key=box(uv-vec2(-.31,.55),vec2(.34,.081),.045);
    float line=box(uv-vec2(-.31,.38),vec2(.33,.016),.014);
    float side=box(uv-vec2(.77,.11),vec2(.049,.36),.036);
    color+=vec3(.84,.94,1.)*(key*.89+line*.48+side*.67)*smoothstep(-.18,.13,R.z);
    float edge=exp(-pow(abs(dot(R,normalize(vec3(.12,.84,.53)))-.92)*25.,2.));
    color+=vec3(.38,.61,.8)*edge*smoothstep(.3,.95,R.y)*.17;
    float softbox=pow(max(0.,dot(R,normalize(vec3(-.55,.78,-.13)))),9.);
    color+=vec3(.79,.93,1.)*(.12+1.7*f)*softbox;
    color=mix(color,vec3(.05,.09,.105),.33*exp(-pow(abs(z-.19)*12.,2.)));
    color*=.55+.45*smoothstep(.04,.28,h);
    color+=vec3(.72,.93,1.)*(.68*pow(1.-z,14.)+.34*exp(-h*72.));
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
   }`
 });
}
// Reflect a finite strip light in the surface normal. Broader lobes lose peak intensity.
const lightPosition={value:0},lightWidth={value:1},lightCenter={value:new T.Vector3()};
function stripLight(material){
 const apply=material.onBeforeCompile;
 material.onBeforeCompile=shader=>{
  apply(shader);
  Object.assign(shader.uniforms,{stripOffset:lightPosition,stripScale:lightWidth,stripCenter:lightCenter});
  shader.vertexShader='varying vec3 labPosition;\n'+shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\nlabPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader='varying vec3 labPosition;uniform float stripOffset,stripScale;uniform vec3 stripCenter;\n'+
   shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 viewDir=isOrthographic?vec3(0.,0.,-1.):-normalize(vViewPosition);
    vec3 ray=inverseTransformDirection(reflect(viewDir,normal),viewMatrix);
    vec3 pos=(labPosition-stripCenter)/stripScale;
    vec2 footprint=pos.xz+(1.25-pos.y)*ray.xz/max(.04,ray.y);
    float lobe=.018+.51*roughnessFactor*roughnessFactor;
    float distanceToStrip=dot(footprint,vec2(-.22,.975))-stripOffset;
    float grain=fract(sin(dot(floor(labPosition.xz*1200./stripScale),vec2(12.9898,78.233)))*43758.5453)-.5;
    outgoingLight*=1.+grain*.14*roughnessFactor;
    distanceToStrip+=grain*.052*roughnessFactor;
    float reflection=exp(-.5*pow(abs(distanceToStrip)/lobe,2.))*.036/lobe;
    outgoingLight+=vec3(1.,.983,.95)*reflection*smoothstep(.05,.34,ray.y)*(1.-smoothstep(.8,1.3,abs(footprint.x)));
    #include <opaque_fragment>`);
 };
}
let texture,skin;
function skinMaterial(m){
 if(!skin){
  const maps=replicaMaps(768);
  const diffuse=new T.DataTexture(maps.color,768,768);
  const normal=new T.DataTexture(maps.normal,768,768);
  const finish=new T.DataTexture(maps.surface,768,768);
  diffuse.colorSpace=T.SRGBColorSpace;
  for(const tex of [diffuse,normal,finish]){
   tex.wrapS=tex.wrapT=T.RepeatWrapping;
   tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
   tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());tex.needsUpdate=true;
  }
  skin={diffuse,normal,finish};
 }
 m.map=skin.diffuse;m.normalMap=skin.normal;m.roughnessMap=skin.finish;
 m.clearcoat=0;m.ior=1.4;m.specularIntensity=.62;
 // Keep detail in creases under the broad studio fill. Use directional microshadows
 // without darkening the entire specimen or baking light into its albedo.
 m.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 halfway=normalize(mat3(viewMatrix)*normalize(vec3(-.63,.61,-.48))+vec3(0.,0.,1.));
    float hollow=1.-smoothstep(.29,.60,texture2D(roughnessMap,vRoughnessMapUv).r);
    float glint=max(0.,dot(normal,halfway));
    outgoingLight*=1.-.16*hollow;
    outgoingLight+=vec3(1.,.93,.83)*.035*pow(glint,48.)*(1.-roughnessFactor);
    #include <opaque_fragment>`);
 };
 if(m.normalScale)m.normalScale.set(1.65,1.65);
}
function footprint(){
 const disk=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
  vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec2 p;
  void main(){
   float r=length(p)*1.42;
   float shade=.32*exp(-abs(r-1.)*24.)+.18*exp(-abs(length(p-vec2(.045,.04))*1.42-1.)*10.);
   float glint=exp(-abs(r-1.06)*42.)*smoothstep(-.15,.56,p.x);
   gl_FragColor=vec4(mix(vec3(.045,.023,.016),vec3(1.),glint),shade+.38*glint);
   #include <colorspace_fragment>
  }`
 }));
 disk.rotation.x=-Math.PI/2;scene.add(disk);return disk;
}
// Pigment, breakup and pooling share the substrate UVs, even when rotated or scrubbed.
const layer={coatColor:{value:new T.Color()},properties:{value:new T.Vector4()},pass:{value:0}};
function coating(material){
 const base=material.onBeforeCompile;
 material.onBeforeCompile=shader=>{
  base(shader);
  Object.assign(shader.uniforms,layer);
  shader.vertexShader='varying float altitude;\n'+shader.vertexShader.replace('#include <project_vertex>',
   '#include <project_vertex>\naltitude=position.y;');
  shader.fragmentShader='varying float altitude;uniform vec3 coatColor;uniform vec4 properties;uniform float pass;\n'+
   shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    vec3 substrate=texture2D(roughnessMap,vRoughnessMapUv).rgb;
    float pit=1.-smoothstep(.32,.63,substrate.r);
    float groove=1.-smoothstep(-.48,-.02,altitude);
    float well=clamp(.8*pit+.84*groove,0.,1.);
    float grit=texture2D(roughnessMap,vRoughnessMapUv*3.53).b-.5;
    float cloud=substrate.b+.25*grit;
    float sweep=1.-smoothstep(-.025,.025,vMapUv.x+.06*cloud+.12*pow(abs(vMapUv.y-.5),2.)-mix(-.12,1.23,pass));
    float breaks=smoothstep(.47,.68,cloud+.07*pit);
    float deposition=mix(1.,.15+1.65*well,properties.z);
    float cover=sweep*clamp(properties.x*deposition*(1.-.96*properties.y*breaks),0.,1.);
    vec3 powder=coatColor*(.87+.44*grit+.21*(substrate.r-.5))
      +diffuseColor.rgb*.08;
    cover=clamp(cover*(.94+.53*grit),0.,1.);
    diffuseColor.rgb=mix(diffuseColor.rgb,powder,cover);
    roughnessFactor=mix(roughnessFactor,properties.w,cover);`)
   .replace('#include <normal_fragment_maps>',`
    vec3 baseNormal=normal;
    #include <normal_fragment_maps>
    normal=normalize(mix(normal,baseNormal,cover*.19));`);
 };
}
const organicFinish=o=>o.finish==='tissue';
const tags=[];let profiling=false;
const objects=data.objects.map((o,index)=>{
 const water=o.finish==='water'||o.shape==='cap';
 const material=o.shape==="cap"?dropMaterial(o):new T.MeshPhysicalMaterial({color:o.color,vertexColors:o.shape==='pore',roughness:water?.035:o.finish==='skin'?.56:o.finish==='matte'?.72:.23,
  metalness:o.finish==='metal'?.86:0,clearcoat:water?1:0,transmission:water?.88:0,ior:1.333,thickness:water?1.35:0,bumpMap:o.finish==="matte"?bump:null,bumpScale:.003,side:water?T.FrontSide:T.DoubleSide});
 if(o.finish==='skin'&&!water)skinMaterial(material);
 const contact=o.shape==='cap'&&!o.rotate.some(Boolean)&&data.objects.some(k=>k.shape==='slab'&&Math.abs(k.at[1]+k.size[1]/2-o.at[1])<.005&&o.at[1]===o.to[1])?footprint():null;
 const roughness=o.roughness??(o.finish==='tissue'?(o.shape==='fiber'?.53:o.shape==='sheet'?.61:.72):material.roughness);
 if(!water){
  material.roughness=roughness;
  if(data.sweep||o.endRoughness!=null||(!organicFinish(o)&&o.roughness!=null))stripLight(material);
 }
 if(coats.length)coating(material);
 const organic=['mosaic','cell','sheet','fiber'].includes(o.shape);
 const geo=o.section?(skinStack?skinCutaway(o):cutaway(o)):o.shape==='mosaic'?mosaicGeometry(o,index):organic?organicGeometry(o,index):geometry(o.shape);
 if(organic&&o.finish==='tissue'&&geo.hasAttribute('color'))material.vertexColors=true;
 if(o.finish==='tissue'&&!water){if(o.section){if(skinStack)skinMaterialMap(o,material);else sectionMaterial(o,material)}else tissueFinish(material,geo,o,index);signals.attach(material)}
 const mesh=new T.Mesh(geo,material);
 let edge;
 if(o.finish==='skin'&&['field','surface','pore','wave'].includes(o.shape)){
  // The specimen cut faces do not carry the surface microstructure.
  edge=new T.MeshStandardMaterial({color:o.color,roughness:.93,side:T.DoubleSide});
  edge.color.multiplyScalar(.63);
  mesh.material=[edge,material];
  for(const g of mesh.geometry.groups)g.materialIndex=g.materialIndex===2?1:0;
 }
 if(o.finish==='matte' && !water){
  if(!texture){
  const tex=document.createElement('canvas');tex.width=tex.height=512;
  const brush=tex.getContext('2d');brush.fillStyle='#fff';brush.fillRect(0,0,512,512);
  for(let i=0;i<5400;i++){
   const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647};
   const x=rnd()*512,y=rnd()*512,r=.35+1.18*rnd();
   brush.fillStyle='rgba(116,63,47,.15)';brush.beginPath();brush.ellipse(x,y,r,r*.64,rnd()*3,0,Math.PI*2);brush.fill();
   brush.fillStyle='rgba(255,255,255,.55)';brush.fillRect(x-1,y-1,1,1);
  }
  texture=new T.CanvasTexture(tex);texture.colorSpace=T.SRGBColorSpace;
  }
  material.map=texture;
 }
 const base=o.shape==='field'?program(o.formula):null;
 const end=o.endFormula?program(o.endFormula):null;
 const f=end?(x,z,t)=>T.MathUtils.lerp(base(x,z,t),end(x,z,t),t*t*(3-2*t)):base;
 const tint=o.endColor?new T.Color(o.endColor):null,initial=(material.color??material.uniforms?.tint?.value)?.clone();
 const mask=o.mask?program(o.mask):null;
 const explicitMaskTime=Boolean(mask&&o.mask.trim().split(/\s+/).includes('t'));
 const dynamicMask=Boolean(mask&&o.mask.replace(/\bt\s+0\s+\*/g,'0').trim().split(/\s+/).includes('t'));
 let painted=false;
 const temp=new T.Color();
 if(mask&&material.color){
  material.vertexColors=true;
  material.color.set(0xffffff);
  mesh.geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count*3),3));
 }
 const varies=expr=>expr?.trim().split(/\s+/).includes('t');
 const dynamicField=Boolean(end||varies(o.formula));
 let scan;
 if(f&&o.profile&&!profiling){
  profiling=true;
  $('#profile').hidden=false;
  scan=new T.Line(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array((segments+1)*3),3)),new T.LineBasicMaterial({color:0xffca69,depthTest:false,toneMapped:false}));
  scan.renderOrder=999;scan.frustumCulled=false;mesh.add(scan);
  if(dynamicField){
   const initPts=[];
   for(let i=0;i<=segments;i++){const x=i/segments-.5;initPts.push((i*600/segments)+','+(27-24*f(2*x,0,0)));}
   $('#initial').setAttribute('points',initPts.join(' '));
  }
 }
 const p=mesh.geometry.attributes.position;
 let built=false;
 // Evaluate time-independent expressions only once, including both morph endpoints.
 const bottom=[],top=[],fromY=[],toY=[],weights=[];
 if(f)for(let i=0;i<p.count;i++){
  if(p.getY(i)<0){if(o.thickness)bottom.push(i);else p.setY(i,-1.02);continue}
  top.push(i);
 }
 // Match bottom and seam vertices to the same sampled height without evaluating formulas twice.
 const pairs=[];
 if(bottom.length){
  const key=i=>Math.round((p.getX(i)+.5)*segments)*(segments+1)+Math.round((p.getZ(i)+.5)*segments);
  const grid=new Map(top.map(i=>[key(i),i]));
  for(const i of bottom)pairs.push([i,grid.get(key(i))]);
 }
 // A one-axis field has identical values along each row or column.
 const axes=(o.formula||'')+' '+(o.endFormula||'');
 const singleAxis=f&&(!/\bu\b/.test(axes)?'Z':!/\bv\b/.test(axes)?'X':null);
 const lines=new Map();
 if(singleAxis)for(const i of top){
  const k=singleAxis==='Z'?p.getZ(i):p.getX(i);
  if(!lines.has(k))lines.set(k,[]);
  lines.get(k).push(i);
 }
 const cachedShape=f&&!varies(o.formula)&&!varies(o.endFormula);
 for(const i of top){
  const x=2*p.getX(i),z=2*p.getZ(i);
  if(cachedShape){
   const a=base(x,z,0);
   fromY[i]=a;toY[i]=end?end(x,z,0):a;
  }
  if(mask&&!dynamicMask)weights[i]=Math.max(0,mask(x,z,0));
 }
 mesh.rotation.set(...o.rotate.map(T.MathUtils.degToRad));
 mesh.castShadow=!water;mesh.receiveShadow=true;scene.add(mesh);
 if(panes===1&&o.tag&&tags.length<6){
  const el=document.createElement('span');el.textContent=o.tag;$('#tags').append(el);tags.push({mesh,el});
 }
 return t=>{
  if(o.window)t=T.MathUtils.clamp((t-o.window[0])/(o.window[1]-o.window[0]),0,1);
  if(mesh.morphTargetInfluences?.length)mesh.morphTargetInfluences[0]=t*t*(3-2*t);
  if(o.endRoughness!=null)material.roughness=T.MathUtils.lerp(roughness,o.endRoughness,t);
  if(tint&&initial){
   const phase=t*t*(3-2*t);
   if(mask&&material.color){
    if(!painted||!explicitMaskTime||dynamicMask){
    painted=true;
    const colors=mesh.geometry.attributes.color;
    for(const i of top){
     const w=dynamicMask?Math.max(0,mask(2*p.getX(i),2*p.getZ(i),t)):weights[i];
     temp.lerpColors(initial,tint,explicitMaskTime?w:phase*w);
     colors.setXYZ(i,temp.r,temp.g,temp.b);
    }
    colors.needsUpdate=true;
    }
   }else{
    (material.color??material.uniforms.tint.value).lerpColors(initial,tint,phase);
    if(edge)edge.color.copy(material.color).multiplyScalar(.63);
   }
  }
  if(scan){
   const z=dynamicField?0:t-.5,attr=scan.geometry.attributes.position,pts=[];
   for(let i=0;i<=segments;i++){
    const x=i/segments-.5,y=f(2*x,2*z,t);
    attr.setXYZ(i,x,y+.005,z);pts.push((i*600/segments)+','+(27-24*y));
   }
   attr.needsUpdate=true;$('#current').setAttribute('points',pts.join(' '));
  }
  if(f&&(!built||dynamicField)){
   built=true;
   const phase=t*t*(3-2*t);
   if(singleAxis&&!cachedShape){
    for(const indices of lines.values()){
     const i=indices[0],height=f(2*p.getX(i),2*p.getZ(i),t);
     for(const j of indices)p.setY(j,height);
    }
   }else for(const i of top)p.setY(i,cachedShape?T.MathUtils.lerp(fromY[i],toY[i],phase):f(p.getX(i)*2,p.getZ(i)*2,t));
   for(const [i,j] of pairs)p.setY(i,p.getY(j)-o.thickness);
   p.needsUpdate=true;mesh.geometry.computeVertexNormals();mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();
  }
  if(o.shape==='cap'){
   const {a,h,R}=cap(o.size[0]/2,o.size[1],o.spread,t);
   material.uniforms.height.value=h;
   const arc=2*Math.atan(h/a);
   for(let i=0;i<p.count;i++){
    const theta=arc*(1-(i%41)/40),phi=Math.floor(i/41)*Math.PI/40;
    mesh.geometry.attributes.normal.setXYZ(i,Math.sin(theta)*Math.sin(phi),Math.cos(theta),Math.sin(theta)*Math.cos(phi));
    p.setXYZ(i,R*Math.sin(theta)*Math.sin(phi),h-R*(1-Math.cos(theta)),R*Math.sin(theta)*Math.cos(phi));
   }
   p.needsUpdate=true;mesh.geometry.attributes.normal.needsUpdate=true;mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();
   mesh.position.set(...o.at.map((v,i)=>T.MathUtils.lerp(v,o.to[i],t)));
   if(contact){contact.position.copy(mesh.position);contact.position.y+=.001;contact.scale.setScalar(a*1.42)}
   return;
  }
  const mix=(a,b)=>a.map((x,i)=>T.MathUtils.lerp(x,b[i],t));
  mesh.position.set(...mix(o.at,o.to));mesh.scale.set(...mix(o.size,o.endSize));
 };
});
const bounds=new T.Box3();
for(const t of [0,.25,.5,.75,1]){objects.forEach(f=>f(t));bounds.expandByObject(scene);}
const c=bounds.getCenter(new T.Vector3()),dim=bounds.getSize(new T.Vector3());
camera.position.copy(c).add(new T.Vector3(...data.camera).normalize().multiplyScalar(25));
lightWidth.value=Math.max(.01,dim.x,dim.z);
lightCenter.value.copy(c);
if(data.sweep){
 const plane=new T.PlaneGeometry(lightWidth.value*8,lightWidth.value*8);
 const stage=new T.Mesh(plane,new T.MeshStandardMaterial({color:dark?0x292932:0xdedee2,roughness:.78,bumpMap:bump,bumpScale:.002}));
 stage.rotation.x=-Math.PI/2;stage.position.set(c.x,bounds.min.y-.002,c.z);
 stage.receiveShadow=true;scene.add(stage);
}
const controls=new OrbitControls(camera,canvas);controls.target.copy(c);controls.enablePan=false;
const macro=$('#macro');
const caps=data.objects.filter(o=>o.shape==='cap');
const volumeView=tissue&&!coats.length&&!data.sweep&&!caps.length;
const autoClose=volumeView||surfaceView||caps.length===1&&data.objects.length===2&&!caps[0].rotate.some(Boolean)&&data.objects.some(o=>o.shape==='slab'&&o.finish==='skin');
// Fit the whole trajectory, including the arc above the equator for tall drops.
function projectedExtent(o){
 const extent=new T.Vector2();
 const eye=camera.position.clone().sub(c);
 for(let i=0;i<=20;i++){
  const t=i/20,{a,h,R}=cap(o.size[0]/2,o.size[1],o.spread,t);
  const axis=eye.clone().applyAxisAngle(new T.Vector3(0,1,0),T.MathUtils.degToRad(data.orbitDegrees||0)*t).normalize();
  const right=new T.Vector3().crossVectors(camera.up,axis).normalize();
  if(right.lengthSq()<.001)right.set(1,0,0);
  const up=new T.Vector3().crossVectors(axis,right);
  const center=new T.Vector3(...o.at).lerp(new T.Vector3(...o.to),t).sub(c);
  for(let j=0;j<=40;j++){
   const angle=2*Math.atan(h/a)*j/40;
   const r=R*Math.sin(angle),y=h-R*(1-Math.cos(angle));
   const edge=v=>Math.abs(center.dot(v)+v.y*y)+r*Math.hypot(v.x,v.z);
   extent.x=Math.max(extent.x,edge(right));
   extent.y=Math.max(extent.y,edge(up));
  }
 }
 return extent;
}
const extent=autoClose&&!surfaceView&&!volumeView?projectedExtent(caps[0]):null;
const defaultClose=autoClose&&!data.compareLabels&&!data.signals&&data.framing!=='full'&&(volumeView?(data.framing==='macro'||network&&!tags.length):
  !surfaceView||data.framing==='macro'||(subject.shape==='field'&&!subject.tag&&(!subject.profile||subject.endFormula||subject.formula.split(/\s+/).includes('t'))));
let closeUp=defaultClose;
const target=surfaceView?new T.Vector3(...subject.at):c;
function focus(){
 if(volumeView){
  const fill=tessellated?4.7:network?3.95:3.04;
  const span=Math.max(dim.x,.65*dim.y,.55*dim.z,.01);
  const mosaic=subject?.shape==='mosaic';
  const cover=mosaic?Math.max(camera.right*2.27/dim.x,camera.top*2.27/(dim.z*Math.max(.4,Math.abs(data.camera[1])/Math.hypot(...data.camera)))):0;
  camera.zoom=closeUp?T.MathUtils.clamp(cover||fill*camera.right/span,1.34,tessellated?4.6:network?4.1:3.1):1;
 }else if(surfaceView){
  camera.position.sub(controls.target);
  controls.target.copy(closeUp?target:c);
  camera.position.add(controls.target);
  const eye=camera.position.clone().sub(controls.target).normalize();
  const x=Math.abs(eye.x),z=Math.abs(eye.z),y=Math.max(.1,Math.abs(eye.y)),h=Math.hypot(x,z)||1;
  const a=x+z===0?1:z/h,b=x/h;
  const fill=Math.max((camera.right*a+camera.top*b/y)*2/dim.x,(camera.right*b+camera.top*a/y)*2/dim.z);
  camera.zoom=closeUp?Math.min(5,fill*1.09):1;
  controls.update();
 }else camera.zoom=closeUp?Math.max(1,Math.min(5,.82*camera.right/extent.x,.82*camera.top/extent.y)):1;
 camera.updateProjectionMatrix();
 macro.textContent=closeUp?'全景':'微距';
}
macro.hidden=!autoClose;
macro.onclick=()=>{closeUp=!closeUp;focus();dirty=true};
if(data.compareLabels){const angle=controls.getAzimuthalAngle();const tilt=controls.getPolarAngle();controls.minAzimuthAngle=angle-.52;controls.maxAzimuthAngle=angle+.52;controls.minPolarAngle=Math.max(.05,tilt-.46);controls.maxPolarAngle=Math.min(Math.PI-.05,tilt+.46);controls.rotateSpeed=.55}
controls.minZoom=.4;controls.maxZoom=5;controls.update();controls.saveState();
function fit(rotationOnly=false){
 const w=canvas.clientWidth,h=canvas.clientHeight,r=w/h/panes;
 const pad=tags.length&&w>650?Math.min(148,w*.155):0;
 const v=Math.max(...[new T.Vector3(1,0,0),new T.Vector3(0,1,0)].map((a,i)=>{
  a.applyQuaternion(camera.quaternion);return (Math.abs(a.x)*dim.x+Math.abs(a.y)*dim.y+Math.abs(a.z)*dim.z)/(i?1:r*(1-2*pad/w));
 }),.25)*.60;
 Object.assign(camera,{left:-v*r,right:v*r,top:v,bottom:-v});camera.updateProjectionMatrix();
 if(!rotationOnly){renderer.setSize(w,h,false);if(autoClose)focus()}
}
fit();new ResizeObserver(()=>{fit();dirty=true}).observe(canvas);
const duration=(data.seconds??8.5)*1000;let playing=true,start=null,dirty=true;controls.addEventListener("change",()=>{
 if(data.compareLabels&&!closeUp)fit(true);
 dirty=true;
});
const labels=$('#labels');
labels.hidden=!tags.length;
labels.onclick=()=>{
 const group=$('#tags');
 group.hidden=!group.hidden;
 labels.textContent=group.hidden?'显示标注':'隐藏标注';
 dirty=true;
};
const grayscale=hex=>{
 const rgb=hex.slice(1).match(/../g).map(c=>parseInt(c,16));
 return Math.max(...rgb)-Math.min(...rgb)<8;
};
const mono=data.optics==='reflectance'||(!data.optics&&dark&&tessellated&&data.objects.every(o=>grayscale(o.color)&&!o.endColor));
const lens=volumeView&&!hasSection&&!data.objects.some(o=>o.finish==='water'||o.profile)?macroLens(renderer,scene,camera,network&&dark,mono):null;
function toggle(b){playing=b;play.textContent=b?'暂停':+range.value===1000?'重播':'播放';}
let comparing=false,resume=false;
const compare=$('#compare');
function compareFrame(hold){
 if(hold===comparing)return;
 comparing=hold;dirty=true;
 if(hold){resume=playing;toggle(false)}
 else if(resume){start=null;toggle(true)}
}
compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);compareFrame(true)};
compare.onlostpointercapture=compare.onpointercancel=()=>compareFrame(false);
compare.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();compareFrame(true)}};
compare.onkeyup=compare.onblur=()=>compareFrame(false);
window.addEventListener('blur',()=>compareFrame(false));
range.oninput=()=>{dirty=true;toggle(false)};
play.onclick=()=>{if(!playing&&+range.value===1000)range.value=0;start=null;dirty=true;toggle(!playing)};
$('#reset').onclick=()=>{dirty=true;controls.reset();closeUp=defaultClose;if(autoClose)focus();range.value=0;toggle(false)};
const initialEye=camera.position.clone().sub(c),axis=new T.Vector3(0,1,0);
let manual=false;
controls.addEventListener('start',()=>{manual=true});
$('#reset').addEventListener('click',()=>{manual=false});
if(data.compareLabels)$('#panels').classList.add('pair');
let lastStep;
const steps=(data.cues||[]).filter(c=>c.text.match(/[｜|]/)).filter((c,i,arr)=>{
 const label=x=>x.text.split(/[｜|]/)[0].trim().replace(/\s/g,'').toLowerCase();
 return !i||label(c)!==label(arr[i-1]);
}).map(({text,at})=>{
 const btn=document.createElement('button');btn.textContent=text.split(/[｜|]/)[0].slice(0,18);
 btn.onclick=()=>{range.value=Math.round(at*1000);range.oninput()};
 $('#steps').append(btn);return {btn,at};
});
function render(now){
 if(playing){
  start??=performance.now()-duration*Number(range.value)/1000;
  range.value=Math.min(1000,Math.floor((performance.now()-start)*1000/duration));
  if(+range.value>=1000){dirty=true;toggle(false)}
 }
 if(playing||dirty){const t=comparing?0:range.value/1000;
  objects.forEach(f=>f(t));
  if(data.orbitDegrees&&!manual){
   camera.position.copy(initialEye).applyAxisAngle(axis,T.MathUtils.degToRad(data.orbitDegrees)*t).add(c);
   camera.lookAt(c);
  }
  const direction=camera.position.clone().sub(c).normalize();
  const scale=1.25/Math.max(.04,direction.y);
  lightPosition.value=-(direction.x*(-.22)+direction.z*.975)*scale+(data.sweep?(t-.5)*.72:0);
  signals.update(showSignal?t:0);
  if(!showSignal)signals.clear();
  if(lens)lens(c,Math.max(dim.x,dim.y,dim.z),Math.max(dim.z,dim.y*.45));
  else if(!coats.length)renderer.render(scene,camera);
  else{
   const {clientWidth:w,clientHeight:h}=canvas;
   layer.pass.value=t;
   renderer.clear();
   renderer.setScissorTest(true);
   for(const [i,coat] of coats.entries()){
    const x=Math.round(i*w/panes),width=Math.round((i+1)*w/panes)-x;
    renderer.setViewport(x,0,width,h);
    renderer.setScissor(x+(i?1:0),0,width-(i?1:0),h);
    layer.coatColor.value.set(coat.tint);
    layer.properties.value.set(coat.amount,coat.gaps,coat.pooling,coat.roughness);
    renderer.render(scene,camera);
   }
   renderer.setScissorTest(false);
   renderer.setViewport(0,0,w,h);
  }
  const cue=data.cues?.filter(x=>x.at<=t).at(-1)?.text;
  const caption=comparing?'初始状态　松开返回当前画面':(cue||(t===1?data.after:data.before+' → '+data.after));
  if($('#cue').textContent!==caption)$('#cue').textContent=caption;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const slots=[[],[]];
  for(const {mesh,el} of tags){
   const pos=mesh.position.clone().project(camera);
   el.hidden=Math.abs(pos.x)>1||Math.abs(pos.y)>1||Math.abs(pos.z)>1||$('#tags').hidden;
   if(el.hidden)continue;
   const x=(1+pos.x)*w/2,y=(1-pos.y)*h/2;
   const right=x>w/2;
   let row=T.MathUtils.clamp(y,18,h-18);
   const used=slots[+right];
   for(let i=1;i<16&&used.some(v=>Math.abs(v-row)<31);i++){
    row=T.MathUtils.clamp(y+(i%2?-1:1)*Math.ceil(i/2)*32,18,h-18);
   }
   if(used.some(v=>Math.abs(v-row)<30)){el.hidden=true;continue}
   used.push(row);
   const width=el.offsetWidth,at=right?w-width-9:9;
   const dx=x-(right?at:at+width),dy=y-row;
   el.style.left=at+'px';el.style.top=row+'px';
   el.style.setProperty('--from',right?'0':'100%');
   el.style.setProperty('--length',Math.hypot(dx,dy)+'px');
   el.style.setProperty('--angle',Math.atan2(dy,dx)+'rad');
  }
  const active=steps.filter(x=>x.at<=t).at(-1);
  if(active!==lastStep){lastStep?.btn.classList.remove('active');active?.btn.classList.add('active');lastStep=active}
  dirty=false;}
 requestAnimationFrame(render);
}
requestAnimationFrame(render);
