import * as T from 'three';

// Render the mirrored scene only when the camera or model changes.
// Waves sample that image at displaced screen coordinates.
export function ocean(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.OrthographicCamera){
 const line=-1.04;
 const target=new T.WebGLRenderTarget(512,320);
 const geometry=new T.PlaneGeometry(460,460);
 const material=new T.ShaderMaterial({
  uniforms:{clock:{value:0},reflection:{value:target.texture}},
  vertexShader:`
   varying vec3 world;
   varying vec2 screen;
   void main(){
    vec4 p=modelMatrix*vec4(position,1.);
    world=p.xyz;
    gl_Position=projectionMatrix*viewMatrix*p;
    screen=gl_Position.xy/gl_Position.w*.5+.5;
   }`,
  fragmentShader:`
   uniform float clock;
   uniform sampler2D reflection;
   varying vec2 screen;
   varying vec3 world;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
   }
   void main(){
    float t=clock*.34;
    vec2 p=world.xz;
    float swell=noise(p*vec2(.7,2.7)+t);
    float wave=noise(p*vec2(1.9,8.)+vec2(-t,t)+swell*1.75);
    float fine=noise(p*vec2(4.,20.)+wave*1.6-t*.9);
    float ripples=.49*swell+.31*wave+.20*fine;
    vec2 uv=vec2(screen.x,1.-screen.y)+vec2(wave-.5,ripples-.5)*vec2(.022,.084);
    vec4 mirror=texture2D(reflection,uv);
    float nearHull=1.-smoothstep(.95,1.8,length(p/vec2(5.15,1.5)));
    vec3 sea=mix(vec3(.002,.015,.020),vec3(.008,.126,.126),ripples+nearHull*.32);
    sea*=.72+.6*wave;
    sea=mix(sea,mirror.rgb*vec3(.52,.72,.76),mirror.a*.39);
    sea+=vec3(.24,.52,.48)*smoothstep(.76,.96,fine)*smoothstep(.48,.85,ripples);
    sea*=1.-.55*smoothstep(.20,.76,length(screen-.5));
    gl_FragColor=vec4(sea,1.);
    #include <colorspace_fragment>
   }`
 });
 const surface=new T.Mesh(geometry,material);surface.rotation.x=-Math.PI/2;surface.position.y=line;
 scene.add(surface);
 const mirror=camera.clone();
 const clip=[new T.Plane(new T.Vector3(0,1,0),-line)];
 function reflect(){
  if(!surface.visible)return;
  mirror.copy(camera);
  const aim=camera.getWorldDirection(new T.Vector3());aim.y*=-1;
  mirror.position.y=2*line-camera.position.y;mirror.lookAt(mirror.position.clone().add(aim));
  surface.visible=false;
  const previous=renderer.clippingPlanes;
  renderer.clippingPlanes=clip;renderer.setRenderTarget(target);renderer.render(scene,mirror);
  renderer.setRenderTarget(null);renderer.clippingPlanes=previous;surface.visible=true;
 }
 return {surface,reflect,clock:material.uniforms.clock,dispose(){geometry.dispose();material.dispose();target.dispose()}};
}
