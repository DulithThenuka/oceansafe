import {useSystemMotion} from './motion';
import {useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {Check,SlidersHorizontal,X,RotateCcw,Sun,Moon,Palette} from 'lucide-react';
import './immersive.css';
import './themes.css';

const themes={
 ocean:['Deep Ocean','#06120f','#142c23','#d4ff67'],
 navy:['Midnight Navy','#051021','#132947','#82caff'],
 arctic:['Arctic Light','#e8eff3','#ffffff','#006d70'],
 black:['AMOLED Black','#000000','#151515','#a0f4df']
};
type Theme=keyof typeof themes;
const names=Object.keys(themes) as Theme[];
const colors=['#d4ff67','#49e4cb','#78bcff','#bfa2ff','#ffae73'];
type Style={theme:Theme;night:Theme;mode:'manual'|'system'|'schedule';start:string;end:string;accent:string;
 size:'auto'|'compact'|'large';font:'default'|'system'|'humanist';dense:boolean;contrast:boolean;lite:boolean;reduce:boolean};
const defaults:Style={theme:'ocean',night:'navy',mode:'manual',start:'06:00',end:'18:00',accent:'',size:'auto',font:'default',dense:false,contrast:false,lite:false,reduce:false};
const validTime=(t:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function read(key:string):Style{
 try{
  const v=JSON.parse(localStorage.getItem(key)||localStorage.getItem('oceansafe:appearance:v1')||'{}');
  return {...defaults,theme:names.includes(v.theme)?v.theme:'ocean',night:names.includes(v.night)&&v.night!=='arctic'?v.night:'navy',
   mode:['schedule','system'].includes(v.mode)?v.mode:'manual',accent:/^#[a-f0-9]{6}$/i.test(v.accent)?v.accent:'',
   start:validTime(v.start)?v.start:defaults.start,end:validTime(v.end)?v.end:defaults.end,
   size:['large','compact'].includes(v.size)?v.size:'auto',font:['humanist','system'].includes(v.font)?v.font:'default',
   dense:v.dense===true,contrast:v.contrast===true,lite:v.lite===true,reduce:v.reduce===true};
 }catch{return defaults}
}
const dark=matchMedia('(prefers-color-scheme: dark)');
function resolve(s:Style){
 if(s.mode==='manual')return s.theme;
 const now=new Date().toTimeString().slice(0,5);
 const day=s.start<s.end?now>=s.start&&now<s.end:now>=s.start||now<s.end;
 return (s.mode==='system'?dark.matches:!day)?s.night:'arctic';
}
// Preserve hue where possible while keeping accent labels readable on panel surfaces.
function readable(hex:string,light:boolean,strict:boolean){
 const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 for(let step=0;step<32;step++){
  const [r,g,b]=rgb.map(n=>n/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  const y=.2126*r+.7152*g+.0722*b;
  if(light?y<=(strict ? .065 : .125):y>=(strict ? .73 : .48))break;
  rgb.forEach((n,i)=>rgb[i]=Math.round(n*.88+(light?0:255*.12)));
 }
 return '#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
}
function apply(s:Style,t:Theme){
 const root=document.documentElement;
 const accent=s.accent||themes[t][3];
 Object.assign(root.dataset,{theme:t,size:s.size,font:s.font,dense:String(s.dense),contrast:String(s.contrast)});
 root.style.setProperty('--ts-accent',readable(accent,t==='arctic',s.contrast));
 root.style.setProperty('--ts-bright',readable(accent,false,s.contrast));
 root.classList.toggle('osLite',s.lite);
 root.classList.toggle('hzReduced',s.reduce);
 window.dispatchEvent(new Event('oceansafe-display'));
}
export function Appearance({account}:{account:string}){
 const key='oceansafe:appearance:v2:'+account;
 const [saved,setSaved]=useState(()=>read(key)),[draft,edit]=useState<Style>();
 const style=draft||saved;
 const [current,show]=useState(()=>resolve(style)),[error,fail]=useState(false);
 const system=useSystemMotion(),dialog=useRef<HTMLDialogElement>(null);
 const change=(next:Partial<Style>)=>edit({...style,...next});
 const invalid=style.mode==='schedule'&&(!validTime(style.start)||!validTime(style.end)||style.start===style.end);
 useLayoutEffect(()=>{
  const sync=()=>{const t=resolve(style);show(t);apply(style,t)};
  sync();
  const timer=style.mode==='schedule'?setInterval(sync,15000):undefined;
  dark.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  return ()=>{clearInterval(timer);dark.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)};
 },[style]);
 const close=()=>{edit(undefined);fail(false);dialog.current?.close()};
 function save(){
  if(invalid)return;
  try{localStorage.setItem(key,JSON.stringify(style))}catch{fail(true);return}
  setSaved(style);close();
 }
 const toggle=(k:'dense'|'contrast'|'lite'|'reduce',label:string)=>
  <button className="tsToggle" role="switch" aria-checked={style[k]} onClick={()=>change({[k]:!style[k]})}>{label}<i/></button>;
 return <>
  <button type="button" className="displayToggle" title="Theme studio" aria-label="Display settings"
   onClick={()=>{edit(saved);dialog.current?.showModal();dialog.current?.scrollTo(0,0)}}><SlidersHorizontal size={19}/></button>
  {createPortal(<dialog className="ts" ref={dialog} aria-labelledby="tsTitle" onCancel={e=>{e.preventDefault();close()}}>
   <div className="tsTop"><div><small><Palette/> Live preview · {themes[current][0]}</small><h2 id="tsTitle">Theme studio</h2></div>
    <button aria-label="Close without saving" onClick={close}><X/></button></div>
   <div className="tsBody">
    <div className="tsModes" role="group" aria-label="Switching">
     {(['manual','system','schedule'] as const).map((mode,i)=><button key={mode} aria-pressed={mode===style.mode} onClick={()=>change({mode})}>{['Manual','System','Schedule'][i]}</button>)}
    </div>
    {style.mode!=='manual'&&<>
     <p>{style.mode==='system'?'Follows this device’s light and dark preference.':'Uses this device’s local time.'} Daytime uses Arctic Light. Choose a night theme below.</p>
     {style.mode==='schedule'&&<div className="tsPair"><label><Sun/>Day starts<input type="time" value={style.start} onChange={e=>change({start:e.target.value})}/></label><label><Moon/>Night starts<input type="time" value={style.end} onChange={e=>change({end:e.target.value})}/></label></div>}
     {invalid&&<p role="alert">Choose two different times.</p>}
    </>}
    <div className="tsTiles">{names.filter(t=>style.mode==='manual'||t!=='arctic').map(t=>{
     const [label,base,panel,accent]=themes[t],on=t===(style.mode==='manual'?style.theme:style.night);
     return <button key={t} aria-pressed={on} onClick={()=>change(style.mode==='manual'?{theme:t}:{night:t})}>
      <span style={{'--sample':base,'--samplePanel':panel,'--sampleAccent':accent} as CSSProperties}>
       <svg aria-hidden viewBox="0 0 180 62" preserveAspectRatio="none"><rect x="8" y="7" width="24" height="48" rx="5" fill={panel}/><circle cx="20" cy="19" r="5" fill={accent}/><rect x="38" y="7" width="134" height="48" rx="5" fill={panel}/>
        <path d="M48 43L68 32 85 37 107 18 127 26 143 21 162 14" stroke={accent} fill="none" strokeWidth="2"/><circle cx="107" cy="18" r="3.5" fill={accent}/></svg>
      </span>{label}{on&&<Check/>}</button>
    })}</div>
    <h3>Accent color</h3>
    <div className="tsColors"><button aria-pressed={!style.accent} onClick={()=>change({accent:''})}>Auto</button>
     {colors.map((color,i)=><button key={color} aria-label={['Lime','Mint','Blue','Violet','Apricot'][i]} aria-pressed={style.accent===color} style={{backgroundColor:color}} onClick={()=>change({accent:color})}>{style.accent===color&&<Check/>}</button>)}
     <input type="color" aria-label="Custom accent" value={style.accent||themes[current][3]} onChange={e=>change({accent:e.target.value})}/>
    </div>
    <p>Accent brightness adapts for readability. Alert colors stay separate.</p>
    <div className="tsPair"><label>Typeface<select value={style.font} onChange={e=>change({font:e.target.value as Style['font']})}><option value="default">DM Sans</option><option value="system">System</option><option value="humanist">Trebuchet</option></select></label>
    <label>Text size<select value={style.size} onChange={e=>change({size:e.target.value as Style['size']})}><option value="compact">Smaller</option><option value="auto">Auto</option><option value="large">Larger</option></select></label></div>
    {toggle('dense','Compact spacing')}{toggle('contrast','High contrast')}{toggle('lite','Lightweight graphics')}{toggle('reduce','Reduce motion')}
    <p>{system||style.lite?'Motion is reduced by your device or graphics setting. ':''}Saved for {account} in this browser.</p>
   </div>
   <div className="tsFoot">{error&&<p role="alert">Browser storage unavailable. Allow storage to save changes.</p>}
    <button title="Restore defaults" aria-label="Restore defaults" onClick={()=>edit(defaults)}><RotateCcw/></button>
    <button onClick={close}>Cancel</button><button disabled={invalid} className="tsSave" onClick={save}>Save theme</button></div>
  </dialog>,document.body)}
 </>;
}
