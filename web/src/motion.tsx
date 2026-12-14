import {useLayoutEffect,useRef,useSyncExternalStore} from 'react';
import './motion.css';

const system=matchMedia('(prefers-reduced-motion: reduce)');
export function reduced(){
  const root=document.documentElement;
  return system.matches||root.classList.contains('osLite')||root.classList.contains('hzReduced');
}
function subscribe(update:()=>void){
  system.addEventListener('change',update);
  window.addEventListener('oceansafe-display',update);
  return ()=>{
    system.removeEventListener('change',update);
    window.removeEventListener('oceansafe-display',update);
  };
}
export function useReduced(){return useSyncExternalStore(subscribe,reduced)}
export function useSystemMotion(){return useSyncExternalStore(subscribe,()=>system.matches)}

// Avoid remounting the page or transforming ancestors of fixed maps and dialogs.
export function usePageMotion(page?:string){
  const last=useRef(page);
  const quiet=useReduced();
  useLayoutEffect(()=>{
    const from=last.current;
    last.current=page;
    if(!from||!page||from===page||quiet||document.hidden||!Element.prototype.animate)return;
    const main=document.querySelector('main');
    if(!main)return;
    let effects:Animation[]=[];
    const enter=()=>{
      const nodes=main.querySelectorAll<HTMLElement>(':scope > :is(section,div,article):not([role="alert"],.dsUrgent,.hcStack)');
      if(!nodes.length)return false;
      if(!document.hidden&&!reduced()){
        effects=Array.from(nodes).filter(node=>!node.querySelector('[role="alert"]:not(:empty)'))
          .slice(0,5).map(node=>node.animate([{opacity:.74},{opacity:1}],{duration:190,easing:'ease-out'}));
      }
      return true;
    };
    // Lazy pages briefly render a loading paragraph. Animate the arriving content once.
    const observer=new MutationObserver(()=>{if(enter())observer.disconnect()});
    if(!enter())observer.observe(main,{childList:true});
    return ()=>{observer.disconnect();effects.forEach(effect=>effect.cancel())};
  },[page,quiet]);
}

// Only decorative summaries count up. Assistive technology always gets the final value.
export function Count({value,paused=false}:{value:number;paused?:boolean}){
  const span=useRef<HTMLSpanElement>(null);
  const last=useRef(0);
  const quiet=useReduced()||paused;
  useLayoutEffect(()=>{
    const node=span.current!;
    const start=last.current;
    last.current=value;
    if(quiet||document.hidden||start===value){
      node.textContent=String(value);
      return;
    }
    const began=performance.now();
    let frame=0,shown=start;
    node.textContent=String(start);
    function tick(now:number){
      const t=Math.min(1,Math.max(0,(now-began)/480));
      const next=Math.round(start+(value-start)*(1-(1-t)**3));
      if(shown!==next){node.textContent=String(next);shown=next}
      if(t<1&&shown!==value)frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[value,quiet]);
  return <><span className="hzReader">{value}</span><span className="hzCount" aria-hidden="true" ref={span}>{value}</span></>;
}
