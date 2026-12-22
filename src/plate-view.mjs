import * as T from 'three';
const $=s=>document.querySelector(s), cfg=JSON.parse($('#cfg').textContent);
const canvas=$('canvas'),slider=$('input'),play=$('#play');
const renderer=new T.WebGLRenderer({canvas,preserveDrawingBuffer:true});
const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,2);cam.position.z=1;
const u={crop:{value:new T.Vector2(1,1)},tex:{value:null},pair:{value:cfg.right?2:1},wet:{value:cfg.liquid?1:0},t:{value:0}};
const mat=new T.ShaderMaterial({uniforms:u,vertexShader:'varying vec2 p; void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
uniform sampler2D tex;
uniform vec2 crop;
uniform float pair,t,wet;
varying vec2 p;
void main(){
 vec2 st=vec2(fract(p.x*pair),p.y);
 float front=st.x+.32*pow(abs(st.y-.5),2.)-mix(-.15,1.25,smoothstep(.12,.83,t));
 float b=exp(-abs(front)*90.)*wet;
 vec3 normal=normalize(vec3(-b,-.64*(st.y-.5)*b,1.));
 vec3 ray=refract(vec3(0.,0.,-1.),normal,1./1.333);
 vec3 col=texture2D(tex,.5+(st+ray.xy*.026-.5)*crop).rgb;
 col*=1.-.42*b;col+=.36*wet*exp(-abs(front+.009)*250.);
 if(pair>1.5&&abs(p.x-.5)<.002)col=vec3(.08,.17,.18);
 gl_FragColor=vec4(col,1.);
}`});
scene.add(new T.Mesh(new T.PlaneGeometry(2,2),mat));
let live=false,start=0,raf;
function draw(){
 const t=u.t.value=+slider.value/1000;
 $('#cue').textContent=cfg.cues[Math.min(cfg.cues.length-1,Math.floor(t*cfg.cues.length))];
 play.textContent=live?'暂停':t===1?'重播':'播放';
 $('#clock').textContent=(t*cfg.seconds).toFixed(1)+' s';
 renderer.render(scene,cam);
}
function tick(now){slider.value=Math.max(0,Math.floor((now-start)/cfg.seconds));live=+slider.value<1000;draw();if(live)raf=requestAnimationFrame(tick)}
function pause(){cancelAnimationFrame(raf);live=false;draw()}
function run(){if(+slider.value===1000)slider.value=0;live=true;start=performance.now()-slider.value*cfg.seconds;raf=requestAnimationFrame(tick)}
slider.oninput=pause;play.onclick=()=>live?pause():run();
new ResizeObserver(()=>{renderer.setSize(Math.min(2400,canvas.clientWidth*2),Math.min(2400,canvas.clientWidth*2)/u.pair.value,false);draw()}).observe(canvas);
new T.TextureLoader().load($('#plate').src,tex=>{const r=tex.image.width/tex.image.height;u.crop.value.set(Math.min(1,1/r),Math.min(1,r));u.tex.value=tex;draw();if(slider.value==='0')run()});
