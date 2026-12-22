import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {RectAreaLightUniformsLib} from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
RectAreaLightUniformsLib.init();
const canvas=document.querySelector('canvas'),range=document.querySelector('input'),play=document.querySelector('#play'),out=document.querySelector('output');
const gl=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
gl.setSize(1440,640,false);
const scene=new T.Scene(),camera=new T.OrthographicCamera(-4.5,4.5,2,-2,.1,50);
camera.position.z=10;
function mesh(g,m,x,y,z){const o=new T.Mesh(g,m);o.position.set(x,y,z);scene.add(o);return o;}
mesh(new T.PlaneGeometry(10,5),new T.MeshBasicMaterial({color:0x102e30}),0,0,-1);
const data=new Uint8Array(512*512);let seed=67;
for(let i=0;i<data.length;i++){seed=seed*16807%2147483647;data[i]=seed%256;}
const tex=new T.DataTexture(data,512,512,T.RedFormat);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(2,1);tex.needsUpdate=true;
const shape=new T.PlaneGeometry(6.3,2.45,260,120),v=shape.attributes.position;
for(let i=0;i<v.count;i++){
 const y=v.getY(i),dy=Math.max(0,Math.abs(y)-.95);
 const x=v.getX(i)*(2.88+Math.sqrt(.276**2-dy**2))/3.156;
 v.setXYZ(i,x,y,Math.sqrt(16-x*x)-3.25-.15*(y/1.225)**12-.18*(x/3.15)**24);
}
shape.computeVertexNormals();
mesh(shape,new T.MeshStandardMaterial({color:0xe9ae8d,roughness:.24,bumpMap:tex,bumpScale:.005}),0,-.08,0);
mesh(new RoundedBoxGeometry(.48,.48,.03,4,.02),new T.MeshStandardMaterial({color:0x929292,roughness:1}),-3.77,-1.35,0);
scene.add(new T.HemisphereLight(0xfff8ee,0xc7dddd,1.33));
const lamp=new T.RectAreaLight(0xfffaf2,32,.82,6);scene.add(lamp);
let live=true,phase=-60,last=0;
function render(deg){
 const a=deg*Math.PI/180;lamp.position.set(6*Math.sin(a),.2,6*Math.cos(a)+.8);lamp.lookAt(0,0,.5);
 range.value=Math.round(deg);out.textContent=Math.round(deg)+'°';gl.render(scene,camera);
}
function pause(){live=false;play.textContent='播放';}
range.oninput=()=>{pause();render(+range.value)};
play.onclick=()=>{if(live)return pause();live=true;play.textContent='暂停';phase=+range.value>=60?-60:+range.value;};
document.querySelector('#reset').onclick=()=>{pause();render(-60);};
function frame(t){if(live && t-last>=32){phase=Math.min(60,phase+Math.min(80,t-last)*.016);last=t;render(phase);if(phase===60){pause();play.textContent='重播'}}requestAnimationFrame(frame);}
render(-60);requestAnimationFrame(frame);
