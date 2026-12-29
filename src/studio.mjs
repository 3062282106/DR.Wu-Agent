import * as T from 'three';

export function background(dark){
 const canvas=document.createElement('canvas');
 canvas.width=1024;canvas.height=768;
 const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(336,85,0,370,180,874);
 const colors=dark?['#38343c','#21212b','#0c0e16']:['#fcfbf9','#eeeef1','#c7c8d0'];
 colors.forEach((color,i)=>gradient.addColorStop(i/2,color));
 ctx.fillStyle=gradient;ctx.fillRect(0,0,1024,768);
 const tex=new T.CanvasTexture(canvas);
 tex.colorSpace=T.SRGBColorSpace;
 return tex;
}

// One depth-aware pass for opaque volumes. The same focal plane, exposure and
// contact shading apply throughout playback. Comparative measurements bypass it.
export function macroLens(renderer,scene,camera,fibrous,reflectance=false){
 const post=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const rt=new T.WebGLRenderTarget(1,1,{samples:Math.min(scene.children.length>28?2:4,renderer.capabilities.maxSamples),
  depthTexture:new T.DepthTexture(1,1),colorSpace:T.SRGBColorSpace});
 const uniforms={beauty:{value:rt.texture},depth:{value:rt.depthTexture},pixel:{value:new T.Vector2()},focal:{value:25},
  span:{value:1},rangeZ:{value:camera.far-camera.near},nearZ:{value:camera.near},aperture:{value:fibrous?1:.18}};
 const mat=new T.ShaderMaterial({
  uniforms,defines:reflectance?{REFLECTANCE:1}:{},depthWrite:false,depthTest:false,
  vertexShader:'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:`
   varying vec2 st;
   uniform sampler2D beauty,depth;
   uniform vec2 pixel;
   uniform float focal,span,nearZ,rangeZ,aperture;
   float plane(vec2 p){return texture2D(depth,p).r*rangeZ+nearZ;}
   void main(){
    float z=plane(st);
    vec3 base=texture2D(beauty,st).rgb;
    float relative=(z-focal)/span;
    float backdrop=step(85.,z);
    float amount=smoothstep(.025,.21,abs(relative))*aperture*(1.-backdrop);
    float radius=amount*min(7.,.009/pixel.y);
    vec3 color=base;
    float weights=1.,shadow=0.;
    float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    vec2 dir=vec2(cos(angle),sin(angle));
    for(int i=0;i<14;i++){
     float r=(float(i)+.5)/14.;
     dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
     vec2 test=st+dir*pixel*(1.5+min(19.,.022/pixel.y)*r*r);
     float gap=(z-plane(test))/span;
     shadow+=smoothstep(.002,.012,gap)*(1.-smoothstep(.02,.15,gap));
     if(radius>.42){
      vec2 point=st+dir*pixel*radius*sqrt(r);
      float weight=smoothstep(-.075,-.012,(plane(point)-z)/span);
      color+=texture2D(beauty,point).rgb*weight;
      weights+=weight;
     }
    }
    color/=weights;
    color*=1.-shadow*.048;
    float distanceFade=smoothstep(.005,.34,relative)*aperture*(1.-backdrop);
    color=mix(color,vec3(.018,.012,.027),.82*distanceFade);
    color*=1.+.09*aperture-.26*aperture*smoothstep(.24,.74,distance(st,vec2(.5)));
    #ifdef REFLECTANCE
     // Optical softness and a subtle attenuation of out-of-plane detail.
     // All taps and the focus plane stay fixed while the object moves.
     vec2 s=pixel*clamp(.0017/pixel.y,.65,1.2);
     vec3 scatter=texture2D(beauty,st+s).rgb+texture2D(beauty,st-s).rgb+
      texture2D(beauty,st+vec2(s.x,-s.y)).rgb+texture2D(beauty,st+vec2(-s.x,s.y)).rgb;
     float signal=dot(mix(color,scatter*.25,.57),vec3(.2126,.7152,.0722));
     float gain=(.96-.64*smoothstep(.05,.77,distance(st,vec2(.5))))*(1.-.65*smoothstep(.018,.26,relative));
     color=vec3(gain*pow(max(signal,0.),1.11));
    #endif
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
   }`
 });
 post.add(new T.Mesh(new T.PlaneGeometry(2,2),mat));
 const size=new T.Vector2();
 return (center,width,thickness)=>{
  renderer.getDrawingBufferSize(size);
  rt.setSize(size.x,size.y);
  uniforms.pixel.value.set(1/size.x,1/size.y);
  uniforms.focal.value=camera.position.distanceTo(center)-thickness*.15;
  uniforms.span.value=Math.min(width,Math.max(thickness,width*.35));
  renderer.setRenderTarget(rt);
  renderer.render(scene,camera);
  renderer.setRenderTarget(null);
  renderer.render(post,ortho);
 };
}
