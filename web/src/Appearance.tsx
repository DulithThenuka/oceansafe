import {useSystemMotion} from './motion';
import {useLayoutEffect,useRef,useState} from 'react';
import {Check,Monitor,SlidersHorizontal,X,Zap} from 'lucide-react';
import './immersive.css';

const key='oceansafe:appearance:v1';
type Style={lite:boolean;reduce:boolean;size:'auto'|'compact'|'large'};
function read():Style{
  try{
    const value=JSON.parse(localStorage.getItem(key)||'{}');
    return {reduce:value.reduce===true,lite:value.lite===true,size:['compact','large'].includes(value.size)?value.size:'auto'};
  }catch{return {reduce:false,lite:false,size:'auto'};}
}

function apply(style:Style){
  const root=document.documentElement;
  root.dataset.size=style.size;
  root.classList.toggle('osLite',style.lite);
  root.classList.toggle('hzReduced',style.reduce);
}
apply(read());

export function Appearance(){
  const system=useSystemMotion();
  const [style,set]=useState(read);
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    apply(style);
    try{localStorage.setItem(key,JSON.stringify(style));}catch{/* Session settings still work. */}
    window.dispatchEvent(new Event('oceansafe-display'));
  },[style]);
  return <>
    <button type="button" className="displayToggle" title="Display settings" aria-label="Display settings"
      onClick={()=>dialog.current?.showModal()}><SlidersHorizontal size={19}/></button>
    <dialog ref={dialog} className="osPrefs" aria-labelledby="prefsTitle">
      <div className="heading"><h2 id="prefsTitle">Display settings</h2>
        <button type="button" aria-label="Close settings" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
      <p>Interface size</p>
      <div className="sizes">{(['compact','auto','large'] as const).map(size=>
        <button key={size} type="button" aria-pressed={size===style.size} onClick={()=>set({...style,size})}>
          {size==='auto'?'Auto':size==='large'?'Larger':'Compact'}
        </button>)}</div>
      <p>Graphics</p>
      {[false,true].map(lite=><button key={String(lite)} type="button" className="graphics" aria-pressed={lite===style.lite}
        onClick={()=>set({...style,lite})}>
        {lite?<Zap/>:<Monitor/>}<span>{lite?'Lightweight':'Immersive'}
          <small>{lite?'Still background, solid panels and less motion':'Ocean highlights, glass panels and transitions'}</small>
        </span>{style.lite===lite&&<Check/>}
      </button>)}
      <p>Motion</p>
      <button className="hzSwitch" role="switch" aria-label="Reduce motion" aria-checked={style.reduce}
        aria-describedby="hzMotionNote" onClick={()=>set({...style,reduce:!style.reduce})} type="button">
        Reduce motion <i aria-hidden="true"/>
      </button>
      <small id="hzMotionNote" role="status">{system?'Your system is reducing motion.':style.lite?'Lightweight graphics keeps motion reduced.':style.reduce?'Counters and charts update instantly. Automatic motion is off.':'Short transitions and automatic chart animations are on.'}</small>
      <small>These settings apply in this browser.</small>
    </dialog>
  </>;
}
