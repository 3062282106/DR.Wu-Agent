import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
const $=s=>document.querySelector(s),data=JSON.parse($('#data').textContent);
for(const [el,k] of Object.entries({'h1':'title',p:'note','#a':'before','#b':'after'}))$(el).textContent=data[k];
const canvas=$('canvas'),range=$('input'),play=$('#play');
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(2,devicePixelRatio));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
const scene=new T.Scene(),camera=new T.OrthographicCamera(-5,5,3,-3,.01,100);
scene.background=new T.Color('#102d32');
const env=new T.PMREMGenerator(renderer);
scene.environment=env.fromScene(new RoomEnvironment(),.04).texture;
scene.environmentIntensity=.45;
const lamp=new T.DirectionalLight(0xfff3e6,1.65);
lamp.position.set(-3,7,4);lamp.castShadow=true;
lamp.shadow.mapSize.set(1024,1024);lamp.shadow.normalBias=.012;
scene.add(lamp,new T.HemisphereLight(0xf9ffff,0xaf9588,.43));
function geometry(k){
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
const objects=data.objects.map(o=>{
 const water=o.finish==='water';
 const material=new T.MeshPhysicalMaterial({color:o.color,vertexColors:o.shape==='pore',roughness:water?.085:o.finish==='matte'?.72:.23,
  metalness:o.finish==='metal'?.86:0,clearcoat:water?1:0,transparent:water,opacity:water?.86:1,side:water?T.FrontSide:T.DoubleSide});
 const mesh=new T.Mesh(geometry(o.shape),material);
 mesh.rotation.set(...o.rotate.map(T.MathUtils.degToRad));
 mesh.castShadow=!water;mesh.receiveShadow=true;scene.add(mesh);
 return t=>{
  const mix=(a,b)=>a.map((x,i)=>T.MathUtils.lerp(x,b[i],t));
  mesh.position.set(...mix(o.at,o.to));mesh.scale.set(...mix(o.size,o.endSize));
 };
});
const bounds=new T.Box3();
for(const t of [0,1]){objects.forEach(f=>f(t));bounds.expandByObject(scene);}
const c=bounds.getCenter(new T.Vector3()),dim=bounds.getSize(new T.Vector3());
camera.position.copy(c).add(new T.Vector3(2.3,6,13).normalize().multiplyScalar(25));
const controls=new OrbitControls(camera,canvas);controls.target.copy(c);controls.enablePan=false;
controls.minZoom=.4;controls.maxZoom=5;controls.update();controls.saveState();
function fit(){
 const w=canvas.clientWidth,h=canvas.clientHeight,r=w/h;
 const v=Math.max((dim.x+.25*dim.z)/r,dim.y+.5*dim.z,.25)*.62;
 Object.assign(camera,{left:-v*r,right:v*r,top:v,bottom:-v});camera.updateProjectionMatrix();
 renderer.setSize(w,h,false);
}
fit();new ResizeObserver(fit).observe(canvas);
let playing=true,start=performance.now();
function toggle(b){playing=b;play.textContent=b?'暂停':'播放';}
range.oninput=()=>toggle(false);
play.onclick=()=>{start=performance.now()-Math.acos(1-Number(range.value)/500)*1300;toggle(!playing)};
$('#reset').onclick=()=>{controls.reset();toggle(false);range.value=0};
function render(now){
 if(playing)range.value=500*(1-Math.cos((now-start)/1300));
 objects.forEach(f=>f(range.value/1000));renderer.render(scene,camera);
 requestAnimationFrame(render);
}
requestAnimationFrame(render);
