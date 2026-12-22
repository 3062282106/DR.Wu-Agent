import * as T from 'three';
const $=s=>document.querySelector(s),canvas=$('canvas'),slider=$('input'),button=$('#play');
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,2);
camera.position.z=1;
const time={value:0},zoom={value:1},mark={value:1};
const material=new T.ShaderMaterial({uniforms:{time,zoom,mark},
vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
fragmentShader:`
varying vec2 v;
uniform float time,zoom,mark;
float hash(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
float n(vec2 x){
 vec2 p=floor(x),a=fract(x);a=a*a*(3.-2.*a);
 return mix(mix(hash(p),hash(p+vec2(1,0)),a.x),mix(hash(p+vec2(0,1)),hash(p+1.),a.x),a.y)-.5;
}
float fb(vec2 q){return n(q)+.54*n(q*2.1)+.28*n(q*4.3)+.17*n(q*9.)+.11*n(q*18.);}
void main(){
 vec2 p=(vec2(fract(v.x*2.),v.y)-.5)*2.;

 vec2 q=p/zoom;
 float wet=1.-smoothstep(-.012,.012,q.x+1.36-2.7*smoothstep(.09,.76,time)+q.y*q.y*.16);
 float front=q.x+1.36-2.7*smoothstep(.09,.76,time)+q.y*q.y*.16;
 float grain=n(gl_FragCoord.xy)*.034;
 vec3 c=vec3(.953,.941,.888)-.08*dot(p,p)+.028*fb(q*4.)+grain;
 c+=vec3(-.028,-.008,.008)*wet;
 vec2 s=mat2(.962,-.273,.273,.962)*q;
 float y=s.y;
 float x=s.x+.048*sin(y*6.)+.075*y+.02*n(vec2(y*10.,8.));
 vec2 b=vec2(x,y);
 float r=fb(b*8.);
 float f=fb(b*vec2(76.,20.));
 float w=.217+.082*y+.025*sin(y*10.)+.022*r;
 float d=length(vec2(x/w,y/.706))+.083*r+.054*f+.02*n(b*210.);
 float density=sqrt(max(0.,1.-d*d));
 float dark=smoothstep(.12,.49,y+.13*r+.055*f);
 float cells=fb(b*vec2(35.,21.));
 float layers=sin(95.*x+7.*sin(6.*y)+10.*r+3.*cells);
 float optical=max(0.,density*(.91+.52*r+.5*f+.24*cells+.15*layers)+.09);
 vec3 absorb=mix(vec3(.24,.57,1.19),vec3(2.8,3.9,4.9),dark);
 vec3 core=c*exp(-optical*absorb*(1.-.12*wet));
 core+=vec3(.085,.065,.04)*(1.+cells)*dark;
 float edge=abs(d-1.);
 c=mix(c,core,1.-smoothstep(.96,1.025,d));
 c*=1.-.33*exp(-edge*39.);
 c+=.09*exp(-abs(d-1.065)*35.);
 float dust=n(q*165.);
 c-=.12*smoothstep(.39,.49,dust)*(.5+n(q*18.));
 c-=.21*exp(-abs(front)*80.);
 c+=.18*exp(-abs(front+.022)*95.);
 float guide=abs(q.y-.44);
 if(mark>.5&&guide<.0025&&abs(q.x)>.32&&abs(q.x)<.73)c=vec3(.09,.39,.4);
 if(abs(v.x-.5)<.002)c=vec3(.075,.16,.19);
 gl_FragColor=vec4(c,1.);
}`});
scene.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
let live=true,start=null,raf;
function draw(){
 const t=time.value=Number(slider.value)/1000;
 $('#cue').textContent=t<.12?'01　定位  ·  观察深色帽端与两侧青色定位线的相对位置。':t<.74?'02　进液  ·  液面从左向右通过，留意折光造成的明暗变化。':'03　复核  ·  本例两侧轮廓及位置均未改变。亮度变化不能证明角栓溶解。';
 button.textContent=live?'暂停':t===1?'重播':'播放';
 renderer.render(scene,camera);
}
function frame(now){
 if(!live)return;
 start??=now-Number(slider.value)*10;
 slider.value=Math.min(1000,Math.floor((now-start)/10));
 if(+slider.value===1000)live=false;
 draw();if(live)raf=requestAnimationFrame(frame);
}
function pause(){cancelAnimationFrame(raf);live=false;start=null;draw()}
button.onclick=()=>{if(live)return pause();if(+slider.value===1000)slider.value=0;live=true;raf=requestAnimationFrame(frame)};
slider.oninput=pause;
$('#reset').onclick=()=>{slider.value=0;pause()};
$('#zoom').onclick=()=>{zoom.value=zoom.value===1?1.65:1;$('#zoom').textContent=zoom.value===1?'放大细节':'全视野';draw()};
$('#guide').onclick=()=>{mark.value=1-mark.value;$('#guide').textContent=mark.value?'隐藏定位线':'显示定位线';draw()};
new ResizeObserver(()=>{renderer.setSize(Math.min(2000,canvas.clientWidth*1.5),Math.min(1000,canvas.clientWidth*.75),false);draw()}).observe(canvas);
raf=requestAnimationFrame(frame);
