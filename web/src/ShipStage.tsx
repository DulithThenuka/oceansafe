import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {Expand,Layers,Minus,Plus,RotateCcw,RotateCw} from 'lucide-react';
import {ocean} from './twinWater';
import {createShip,sections} from './vesselModel';

type Props={kind:string;faults:number[];selected:number;pick:(n:number)=>void};
export function ShipStage({selected,pick,kind,faults}:Props){
 const [cut,cutaway]=useState(false),[wet,water]=useState(true),[focus,inspect]=useState(false);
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
  const {ship,parts,shifts,anchors,hull,interior}=createShip(kind);scene.add(ship);
  const sun=new T.DirectionalLight(0xfff3d5,2.25);sun.position.set(-2,9,6);
  const rim=new T.DirectionalLight(0xbaffff,1.55);rim.position.set(3,5,-6);
  scene.add(sun,rim,new T.HemisphereLight(0xe8faff,0x7cabb7,1.62));
  const waves=ocean(renderer,scene,camera);
  const reduced=()=>matchMedia('(prefers-reduced-motion:reduce)').matches||document.documentElement.classList.contains('osLite');
  let onScreen=true;
  const visibility=new IntersectionObserver(entries=>{onScreen=entries[0].isIntersecting});visibility.observe(root);
  const motion=setInterval(()=>{
   if(waves.surface.visible&&onScreen&&!document.hidden&&!reduced()&&!frame&&!drag){
    waves.clock.value=performance.now()/1000;renderer.render(scene,camera)
   }
  },65);
  const pivot=new T.Vector3(),goal=new T.Vector3();
  let selectedId=4,inspecting=false,detail=0;
  const palette=new Map<T.Material,T.MeshStandardMaterial>();
  const buttons=Array.from(root.querySelectorAll<HTMLButtonElement>('.viPin'));
  let az=.61,el=.46,zoom=1,factor=0,target=0,frame=0,last=0;
  function render(){
   const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
   const size=Math.max((14.3+factor*3.3)*h/w,9.65+factor*3.55)/zoom/(1+detail*.67);
   camera.top=size/2;camera.bottom=-size/2;camera.right=size*w/h/2;camera.left=-camera.right;
   camera.updateProjectionMatrix();
   const y=1.04+factor*1.36;
   camera.position.set(24*Math.cos(el)*Math.sin(az),y+24*Math.sin(el),24*Math.cos(el)*Math.cos(az));
   camera.position.add(pivot);
   camera.lookAt(pivot.x,y+pivot.y,pivot.z);
   parts.forEach((part,i)=>part.position.set(...shifts[i]).multiplyScalar(factor));
   waves.reflect();renderer.render(scene,camera);
   const placed:number[][]=[];
   buttons.forEach((btn,i)=>{
    const pos=new T.Vector3(...anchors[i]).add(parts[i].position).project(camera);
    let x=(1+pos.x)*w/2,v=(1-pos.y)*h/2;
    btn.hidden=x<0||v<0||x>w||v>h||(interior.visible&&!target);
    if(btn.hidden)return;
    x=Math.max(18,Math.min(w-18,x));v=Math.max(18,Math.min(h-18,v));
    for(let k=0;k<7&&placed.some(([a,b])=>Math.hypot(a-x,b-v)<35);k++)v+=v>h/2?-36:36;
    placed.push([x,v]);btn.style.transform='translate(-50%,-50%) translate('+x+'px,'+v+'px)';
   })
  }
  function animate(now:number){
   const amount=1-Math.exp(-Math.min(now-last,50)/95);
   last=now;factor+=(target-factor)*amount;
   if(Math.abs(target-factor)<.006)factor=target;
   pivot.lerp(goal,amount);detail+=(Number(inspecting)-detail)*amount;
   const done=pivot.distanceTo(goal)<.01&&Math.abs(detail-Number(inspecting))<.005&&factor===target;
   if(done){pivot.copy(goal);detail=Number(inspecting)}
   render();frame=done?0:requestAnimationFrame(animate)
  }
  function resize(){
   renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));
   renderer.setSize(Math.max(1,root.clientWidth),Math.max(1,root.clientHeight),false);render()
  }
  const ro=new ResizeObserver(resize);ro.observe(root);resize();
  update.current=(op,n=0)=>{
   if(op==='rotate')az+=n;
   if(op==='zoom')zoom=T.MathUtils.clamp(zoom*n,.72,2);
   if(op==='reset'){az=.61;el=.46;zoom=1;target=0;inspecting=false}
   if(op==='water'){waves.surface.visible=!!n;root.classList.toggle('vtWet',!!n)}
   if(op==='cut'){
    interior.visible=!!n;
    hull.children.forEach(o=>{if(o instanceof T.Mesh){
     o.material.transparent=!!n;o.material.opacity=n ? .19 : 1;o.material.depthWrite=!n;o.material.needsUpdate=true
    }})
   }
   if(op==='focus'){inspecting=!!n;zoom=1}
   if(op==='explode'){target=n;zoom=1}
   if(op==='pick'||op==='faults'){
    if(op==='pick')selectedId=n;
    parts.forEach((part,i)=>part.traverse(obj=>{
     if(!(obj instanceof T.Mesh))return;
     if(!obj.userData.base)obj.userData.base=obj.material;
     const base=obj.userData.base;
     if(!palette.has(base)){
       const glow=base.clone();glow.emissive.setHex(0x283908);palette.set(base,glow);
     }
     if(!base.userData.fault){
      const red=base.clone();red.emissive.setHex(0x8b220a);base.userData.fault=red;
     }
     obj.material=buttons[i].dataset.fault==='true'?base.userData.fault:i===selectedId?palette.get(base):base
    }))
   }
   goal.set(0,0,0);
   if(inspecting){
    goal.set(...anchors[selectedId]).addScaledVector(new T.Vector3(...shifts[selectedId]),target);
    goal.y-=1+target*1.36+(selectedId===4?1.1:.32);
   }
   if(reduced()){factor=target;pivot.copy(goal);detail=Number(inspecting)}
   if((factor!==target||pivot.distanceTo(goal)>.01||detail!==Number(inspecting))&&!frame){last=performance.now();frame=requestAnimationFrame(animate)}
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
    const id=ray.intersectObjects(parts,true)[0]?.object.parent?.userData.id;
    if(typeof id==='number')choose.current(id)
   }
  };
  canvas.addEventListener('webglcontextlost',()=>fail(true));
  return ()=>{clearInterval(motion);visibility.disconnect();waves.dispose();cancelAnimationFrame(frame);ro.disconnect();update.current=()=>{};
   palette.forEach((glow,base)=>{glow.dispose();base.userData.fault?.dispose();base.dispose()});ship.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose()}});renderer.dispose();canvas.remove()};
 },[broken,kind]);
 useEffect(()=>{update.current('pick',selected)},[selected,broken,kind]);
 useEffect(()=>update.current("faults"),[faults,broken,kind]);
 useEffect(()=>{update.current("water",Number(wet&&!cut&&!expanded));update.current("cut",Number(cut))},[wet,cut,expanded,broken,kind]);
 const op=(s:string,n?:number)=>update.current(s,n);
 return <div className={'viStage'+(wet&&!cut&&!expanded&&!broken?' vtSea':'')}>
  <div className="viHUD"><span>{kind==='FISHING_BOAT'?'Fishing boat':kind==='PATROL'?'Patrol vessel':'Research vessel'}</span>
    <div className="vtModes">
    <button disabled={broken} aria-pressed={wet&&!cut&&!expanded} onClick={()=>{water(!wet||cut||expanded);cutaway(false);expand(false);op('explode',0)}}>Ocean</button>
    <button disabled={broken} aria-pressed={cut} onClick={()=>{cutaway(!cut);inspect(false);op('focus',0)}}>Cutaway</button>
    <button disabled={broken} aria-pressed={focus} onClick={()=>{inspect(!focus);op('focus',Number(!focus))}}>Focus</button>
    <button aria-pressed={expanded} disabled={broken} onClick={()=>{expand(!expanded);op('explode',expanded?0:1)}}><Layers/>{expanded?'Assemble':'Explode'}</button></div></div>
  <div className="viOrbit" ref={node}>
   {broken?<div className="viFallback">3D rendering unavailable. Choose any section below to inspect its records.</div>:sections.map((s,i)=>
    <button className="viPin" data-fault={faults.includes(i)} key={s} aria-pressed={i===selected} aria-label={'Inspect '+s} onClick={()=>pick(i)} title={s+(faults.includes(i)?' · Open repair':'')}>{i+1}</button>)}
  </div>
  <div className="viTools">
    <small>{cut?'Interior · propulsion, stores & berths':faults.length?'Orange · linked repairs':'Drag to orbit · Select a number'}</small>
    <div>{([['Rotate left',RotateCcw,'rotate',-.45],['Rotate right',RotateCw,'rotate',.45],['Zoom out',Minus,'zoom',.84],['Zoom in',Plus,'zoom',1.19],['Reset view',Expand,'reset',0]] as const).map(([label,Icon,command,n])=>
     <button disabled={broken} key={label} title={label} aria-label={label} onClick={()=>{if(command==='reset'){expand(false);cutaway(false);inspect(false);water(true)}op(command,n)}}><Icon/></button>)}</div>
  </div>
 </div>
}
