import {useEffect,useRef} from 'react';

// Decorative, low-resolution sun glints. No vessel coordinates are drawn here.
export function WaterLight(){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const el=canvas.current;
    const ctx=el?.getContext('2d');
    if(!el||!ctx)return;
    const points=Array.from({length:320},()=>{
      const x=Math.random(), y=Math.random();
      return {x,y,seed:Math.random()*6.28,speed:.7+Math.random()*1.2,width:1+Math.random()*4};
    });
    let timer=0;
    function paint(){
      const t=performance.now()/1000;
      ctx!.clearRect(0,0,720,230);
      ctx!.fillStyle='#dffff4';
      for(const p of points){
        const wave=Math.sin(t*p.speed+p.seed);
        const ridge=Math.sin(19*p.x+35*p.y+t*.8);
        if(wave<.8||ridge<-.35)continue;
        ctx!.globalAlpha=(wave-.8)*1.9*(.7+.3*ridge);
        ctx!.fillRect(720*p.x+2*Math.sin(t+p.seed),230*p.y,p.width,.9);
      }
    }
    const observer=new IntersectionObserver(entries=>{
      clearInterval(timer);
      if(entries[0].isIntersecting){paint();timer=window.setInterval(paint,66);}
    });
    observer.observe(el);
    return ()=>{observer.disconnect();clearInterval(timer);};
  },[]);
  return <canvas width="720" height="230" ref={canvas} className="waterLight"/>;
}
