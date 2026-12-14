import {reduced} from './motion';
/// <reference types="vite/client" />
import * as T from 'three';
import day from './earth-day.jpg';
import night from './earth-lights.jpg';
import type {Point,Vessel,EventPin} from './globeData';

const rad=Math.PI/180;
const limit=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const wrap=(v:number)=>((v%360)+540)%360-180;
export function location3([lat,lng]:Point){
 const y=lat*rad,x=lng*rad;
 return new T.Vector3(Math.cos(y)*Math.cos(x),Math.sin(y),-Math.cos(y)*Math.sin(x));
}
// Spherical interpolation keeps the path close to the surface across the date line.
function linePoints(path:Point[]){
 const vertices:T.Vector3[]=[];
 const q=new T.Quaternion(),identity=new T.Quaternion();
 for(let i=1;i<path.length;i++){
  const a=location3(path[i-1]),b=location3(path[i]);
  const n=Math.max(1,Math.ceil(a.angleTo(b)*60));
  q.setFromUnitVectors(a,b);
  for(let k=i===1?0:1;k<=n;k++)vertices.push(a.clone().applyQuaternion(identity.clone().slerp(q,k/n)).multiplyScalar(1.001));
 }
 return vertices;
}
function solar(){
 const date=new Date(),days=(date.getTime()-Date.UTC(date.getUTCFullYear(),0,0))/86400000;
 return location3([23.44*Math.sin(2*Math.PI*(days-80)/365.24),180-360*(days%1)]);
}
export function earthScene(host:HTMLDivElement,fail:()=>void,manual:()=>void){
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 const canvas=renderer.domElement;
 host.prepend(canvas);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.003,20);
 const loader=new T.TextureLoader();
 const d=loader.load(day,()=>{wake()},undefined,fail),n=loader.load(night,()=>{wake()},undefined,fail);
 const shader=new T.ShaderMaterial({
  uniforms:{surface:{value:d},lights:{value:n},sun:{value:location3([28,28])}},
  vertexShader:`varying vec2 tex;varying vec3 normalW;varying vec3 viewW;
  void main(){tex=uv; normalW=normal; viewW=cameraPosition-position;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D surface,lights;uniform vec3 sun;
  varying vec2 tex; varying vec3 normalW;varying vec3 viewW;
  void main(){
    vec3 N=normalize(normalW),V=normalize(viewW);
    float a=dot(N,sun),mixDay=smoothstep(-.21,.22,a);
    vec3 rgb=texture2D(surface,tex).rgb;
    float sea=smoothstep(.005,.11,rgb.b-rgb.r);
    vec3 land=rgb*vec3(.84,1.09,.98)+vec3(.014,.035,.03);
    vec3 water=vec3(.008,.075,.106)+rgb.b*vec3(.06,.61,.65)+rgb.g*vec3(.03,.32,.27);
    vec3 lit=mix(land,water,sea)*(.61+.55*max(a,0.));
    lit+=sea*vec3(.34,.42,.4)*pow(max(0.,dot(reflect(-sun,N),V)),28.);
    vec3 dark=texture2D(lights,tex).rgb*vec3(1.55,1.39,1.04)+vec3(.006,.028,.043);
    float rim=pow(1.-clamp(dot(V,N),0.,1.),3.);
    vec3 col=mix(dark,lit,mixDay)+vec3(.18,.72,.84)*rim*(.44+.55*mixDay);
    gl_FragColor=vec4(col,1.);
  }`
 });
 const globe=new T.Mesh(new T.SphereGeometry(1,192,128),shader);
 scene.add(globe);
 const halo=new T.Mesh(new T.SphereGeometry(1.08,128,80),new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.BackSide,blending:T.AdditiveBlending,
  vertexShader:`varying vec3 dir;void main(){dir=position-cameraPosition;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 dir;void main(){float r=length(cross(cameraPosition,normalize(dir)));
   gl_FragColor=vec4(.17,.78,.88,.51*pow(clamp((1.08-r)/.08,0.,1.),4.));}`
 }));scene.add(halo);
 const routes=new T.Group();scene.add(routes);
 const dots:{dot:T.Mesh;points:T.Vector3[]}[]=[];
 const pins:{node:HTMLElement;pos:T.Vector3}[]=[];
 let width=1,height=1,lat=9,lng=75,dist=3,goalLat=lat,goalLng=lng,goalDist=dist;
 let rotating=false,simulated=true,motion=true,visible=true,elapsed=0,frame=0,previous=0,disposed=false;
 let globeDistance=3,overview=true;

 function wake(){
  if(!disposed&&visible&&!document.hidden&&!frame)frame=requestAnimationFrame(animate);
 }
 function resize(){
  width=host.clientWidth||1;height=host.clientHeight||1;
  renderer.setPixelRatio(Math.min(devicePixelRatio,reduced()?1:1.6));
  renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();
  globeDistance=Math.sqrt(1+Math.pow(1.11/(Math.tan(43*rad/2)*Math.min(1,camera.aspect)),2));
  if(overview)dist=goalDist=globeDistance;
  wake();
 }
 const size=new ResizeObserver(resize);size.observe(host);resize();
 const watch=new IntersectionObserver(([e])=>{visible=e.isIntersecting;wake()});watch.observe(host);
 function clear(){
  routes.children.forEach(o=>{if(o instanceof T.Line||o instanceof T.Mesh){o.geometry.dispose();o.material.dispose()}});
  routes.clear();dots.length=0;pins.length=0;
 }
 function draw(path:Point[],color:number,style:'storm'|'plan'|'track'){
  if(path.length<2)return;
  const points=linePoints(path);
  const mat=style==='plan'?new T.LineDashedMaterial({color,dashSize:.009,gapSize:.006}):new T.LineBasicMaterial({color});
  const line=new T.Line(new T.BufferGeometry().setFromPoints(points),mat);
  line.computeLineDistances();routes.add(line);
  if(style!=='storm'){
   const dot=new T.Mesh(new T.SphereGeometry(1,10,8),new T.MeshBasicMaterial({color}));
   routes.add(dot);dots.push({dot,points});
  }
 }
 function update(fleet:Vessel[],events:EventPin[],show:boolean){
  clear();
  for(const v of fleet)if(show){draw(v.path,0x9dffde,'track');draw(v.plan,0xffca78,'plan')}
  for(const e of events)draw(e.track,0xff826a,'storm');
  const map=new Map([...fleet.map(v=>[v.id,v.fix] as const),...events.map(e=>[e.id,e.point] as const)]);
  host.querySelectorAll<HTMLElement>('[data-pin]').forEach(node=>{
   const p=map.get(node.dataset.pin!);if(p)pins.push({node,pos:location3(p)});
  });wake();
 }
 const local=new T.Vector3();
 function animate(clock:number){
  frame=0;
  if(disposed||!visible||document.hidden)return;
  if(clock-previous<32){wake();return}
  const dt=Math.min(.1,(clock-previous)/1000);previous=clock;
  const auto=rotating&&!drag.size;
  if(auto)goalLng+=dt*3;
  const moving=Math.abs(goalLat-lat)+Math.abs(wrap(goalLng-lng))+Math.abs(goalDist-dist)>.0001;
  if(moving||auto||(motion&&dots.length))wake();
  const k=reduced()?1:1-Math.exp(-dt*4.6);
  lat+=(goalLat-lat)*k;lng=wrap(lng+wrap(goalLng-lng)*k);dist+=(goalDist-dist)*k;
  camera.position.copy(location3([lat,lng])).multiplyScalar(dist);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  if(motion)elapsed+=dt;
  for(const {dot,points} of dots){
   const f=elapsed%9/9*(points.length-1),i=Math.floor(f);
   dot.position.copy(points[i]).lerp(points[i+1],f-i);dot.scale.setScalar((dist-1)*.0045);
  }
  for(const {node,pos} of pins){
   local.copy(pos).project(camera);
   const show=pos.dot(camera.position)>1.001&&Math.abs(local.x)<.988&&Math.abs(local.y)<.98;
   node.hidden=!show;
   if(show)node.style.transform='translate('+((local.x+1)*width/2)+'px,'+((1-local.y)*height/2)+'px) translate(-50%,-50%)';
  }
  renderer.render(scene,camera);
 }
 const drag=new Map<number,[number,number]>();
 function separation(){const [a,b]=[...drag.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])}
 function zoom(scale:number){
  manual();rotating=false;overview=false;
  goalDist=limit(1+(goalDist-1)*scale,1.045,globeDistance*1.6);wake();
 }
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag.set(e.pointerId,[e.clientX,e.clientY]);manual();rotating=false};
 canvas.onpointermove=e=>{
  const p=drag.get(e.pointerId);if(!p)return;
  const before=drag.size===2?separation():0;
  drag.set(e.pointerId,[e.clientX,e.clientY]);
  if(before){zoom(before/Math.max(1,separation()));return}
  const speed=55*(dist-1)/height;
  goalLng=lng=wrap(lng-(e.clientX-p[0])*speed);goalLat=lat=limit(lat+(e.clientY-p[1])*speed,-89.95,89.95);wake();
 };
 canvas.onlostpointercapture=e=>{drag.delete(e.pointerId)};
 canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(limit(e.deltaY,-120,120)*.003))};
 canvas.addEventListener('webglcontextlost',fail);
 const minute=setInterval(()=>{if(!simulated){shader.uniforms.sun.value=solar();wake()}},60000);
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('oceansafe-display',resize);
 return {update,zoom,fly(p?:Point){
  overview=!p;rotating=false;goalLat=limit(p?.[0]??9,-89.95,89.95);goalLng=p?.[1]??75;goalDist=p?1.155:globeDistance;wake()
 },settings(spin:boolean,studio:boolean,move:boolean){
  rotating=spin;motion=move;simulated=studio;shader.uniforms.sun.value=studio?location3([28,28]):solar();wake();
 },dispose(){
  disposed=true;
  window.removeEventListener('oceansafe-display',resize);
  document.removeEventListener('visibilitychange',wake);
  clearInterval(minute);cancelAnimationFrame(frame);size.disconnect();watch.disconnect();clear();
  canvas.removeEventListener('webglcontextlost',fail);d.dispose();n.dispose();shader.dispose();globe.geometry.dispose();
  halo.geometry.dispose();halo.material.dispose();renderer.dispose();canvas.remove();
 }};
}
