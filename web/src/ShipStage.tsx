import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {Expand,Layers,Minus,Plus,RotateCcw,RotateCw} from 'lucide-react';
import {createShip,sections} from './vesselModel';

type Props={selected:number;pick:(n:number)=>void};
export function ShipStage({selected,pick}:Props){
 const node=useRef<HTMLDivElement>(null);
 const update=useRef<(op:string,n?:number)=>void>(()=>{});
 const choose=useRef(pick);choose.current=pick;
 const [broken,fail]=useState(false),[expanded,expand]=useState(false);
 useEffect(()=>{
  const root=node.current!;
  if(broken)return;
  let renderer:T.WebGLRenderer;
  try{renderer=new T.WebGLRenderer({alpha:true,antialias:true})}catch{fail(true);return}
  const canvas=renderer.domElement;
  root.prepend(canvas);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-8,8,5,-5,.1,90);
  const {ship,parts,shifts,anchors}=createShip();scene.add(ship);
  const sun=new T.DirectionalLight(0xfff3d5,2.25);sun.position.set(-2,9,6);
  const rim=new T.DirectionalLight(0xbaffff,1.55);rim.position.set(3,5,-6);
  scene.add(sun,rim,new T.HemisphereLight(0xe8faff,0x7cabb7,1.62));
  const palette=new Map<T.Material,T.MeshStandardMaterial>();
  const buttons=Array.from(root.querySelectorAll<HTMLButtonElement>('.viPin'));
  let az=.61,el=.46,zoom=1,factor=0,target=0,frame=0,last=0;
  function render(){
   const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
   const size=Math.max((14.3+factor*3.3)*h/w,9.65+factor*3.55)/zoom;
   camera.top=size/2;camera.bottom=-size/2;camera.right=size*w/h/2;camera.left=-camera.right;
   camera.updateProjectionMatrix();
   const y=1.04+factor*1.36;
   camera.position.set(24*Math.cos(el)*Math.sin(az),y+24*Math.sin(el),24*Math.cos(el)*Math.cos(az));
   camera.lookAt(0,y,0);
   parts.forEach((part,i)=>part.position.set(...shifts[i]).multiplyScalar(factor));
   renderer.render(scene,camera);
   const placed:number[][]=[];
   buttons.forEach((btn,i)=>{
    const pos=new T.Vector3(...anchors[i]).add(parts[i].position).project(camera);
    let x=(1+pos.x)*w/2,v=(1-pos.y)*h/2;
    btn.hidden=x<0||v<0||x>w||v>h;
    if(btn.hidden)return;
    x=Math.max(18,Math.min(w-18,x));v=Math.max(18,Math.min(h-18,v));
    for(let k=0;k<7&&placed.some(([a,b])=>Math.hypot(a-x,b-v)<35);k++)v+=v>h/2?-36:36;
    placed.push([x,v]);btn.style.transform='translate(-50%,-50%) translate('+x+'px,'+v+'px)';
   })
  }
  function animate(now:number){
   const amount=Math.min(1,(now-last)/85);
   last=now;factor+=(target-factor)*amount;
   if(Math.abs(target-factor)<.006)factor=target;
   render();frame=factor===target?0:requestAnimationFrame(animate)
  }
  function resize(){
   renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));
   renderer.setSize(Math.max(1,root.clientWidth),Math.max(1,root.clientHeight),false);render()
  }
  const ro=new ResizeObserver(resize);ro.observe(root);resize();
  update.current=(op,n=0)=>{
   if(op==='rotate')az+=n;
   if(op==='zoom')zoom=T.MathUtils.clamp(zoom*n,.72,2);
   if(op==='reset'){az=.61;el=.46;zoom=1;target=0}
   if(op==='explode'){target=n;zoom=1}
   if(op==='pick'){
    parts.forEach((part,i)=>part.traverse(obj=>{
     if(!(obj instanceof T.Mesh))return;
     if(!obj.userData.base)obj.userData.base=obj.material;
     const base=obj.userData.base;
     if(!palette.has(base)){
       const glow=base.clone();glow.emissive.setHex(0x283908);palette.set(base,glow);
     }
     obj.material=i===n?palette.get(base):base
    }))
   }
   if(matchMedia('(prefers-reduced-motion:reduce)').matches||document.documentElement.classList.contains('osLite'))factor=target;
   if(factor!==target&&!frame){last=performance.now();frame=requestAnimationFrame(animate)}
   render()
  };
  let drag:{x:number;y:number;az:number;el:number;id:number}|null=null;
  canvas.onpointerdown=e=>{if(!e.isPrimary)return;canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,az,el,id:e.pointerId}};
  canvas.onpointermove=e=>{
   if(!drag||e.pointerId!==drag.id)return;
   az=drag.az-(e.clientX-drag.x)*.01;el=T.MathUtils.clamp(drag.el+(e.clientY-drag.y)*.009,.08,1.47);render()
  };
  canvas.onpointercancel=()=>{drag=null};
  canvas.onpointerup=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const tap=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6;drag=null;
   if(tap){
    const r=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    const id=ray.intersectObject(ship,true)[0]?.object.parent?.userData.id;
    if(typeof id==='number')choose.current(id)
   }
  };
  canvas.addEventListener('webglcontextlost',()=>fail(true));
  return ()=>{cancelAnimationFrame(frame);ro.disconnect();update.current=()=>{};
   palette.forEach((glow,base)=>{glow.dispose();base.dispose()});ship.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose()}});renderer.dispose();canvas.remove()};
 },[broken]);
 useEffect(()=>{update.current('pick',selected)},[selected,broken]);
 const op=(s:string,n?:number)=>update.current(s,n);
 return <div className="viStage">
  <div className="viHUD"><span>3D · Reference model</span>
    <button aria-pressed={expanded} disabled={broken} onClick={()=>{expand(!expanded);op('explode',expanded?0:1)}}><Layers/>{expanded?'Assemble':'Explode'}</button></div>
  <div className="viOrbit" ref={node}>
   {broken?<div className="viFallback">3D rendering unavailable. Choose any section below to inspect its records.</div>:sections.map((s,i)=>
    <button className="viPin" key={s} aria-pressed={i===selected} aria-label={'Inspect '+s} onClick={()=>pick(i)} title={s}>{i+1}</button>)}
  </div>
  <div className="viTools">
    <small>Drag to orbit · Select a number</small>
    <div>{([['Rotate left',RotateCcw,'rotate',-.45],['Rotate right',RotateCw,'rotate',.45],['Zoom out',Minus,'zoom',.84],['Zoom in',Plus,'zoom',1.19],['Reset view',Expand,'reset',0]] as const).map(([label,Icon,command,n])=>
     <button disabled={broken} key={label} title={label} aria-label={label} onClick={()=>{if(command==='reset')expand(false);op(command,n)}}><Icon/></button>)}</div>
  </div>
 </div>
}
