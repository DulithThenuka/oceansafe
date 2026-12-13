export type Vessel={id:string;name:string;reg:string;sampled:string;trip:string|null;origin:string;destination:string;
 eta:string;reached:number;total:number;late:boolean;delayed:boolean;due:string;last_fix:string;latitude:number|null;longitude:number|null;watch_note:string|null;
 shortage:number|null;uncovered:number|null;available:number|null;hours_left:number|null;counted_at:string;
 recent:number;prior:number;verified:number;crew:number|null;arrival_balance:number|null;expiring:number|null;
 boxes:number|null;pending:number;repairs:string|null;incidents:string|null;searches:string|null};
export type Snapshot={user:string;localModel:boolean;vessels:Vessel[]};
export const topics={attention:'Needs attention',voyage:'Voyages',food:'Food forecast',medical:'Medical stock',repair:'Maintenance',incident:'Emergencies',weather:'Environment',overview:'Vessel overview'};
export type Topic=keyof typeof topics;
export const when=(s:string|number)=>new Date(s).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC';
type Weather={loaded:number;at:number;wind:number[];wave:number[];count:number;review:boolean};
export const forecasts=new Map<string,Weather>();
const lexicon:Record<Topic,RegExp>={
 incident:/emergenc|incident|rescue|distress|hazard|warning|sos\b/,
 repair:/maintenance|repair|fault|defect|equipment|service|broken|work order/,
 medical:/medic|bandage|first aid/,
 food:/supply|supplies|shortage|food|portion|provision|hungry|resupply|rations/,
 weather:/weather|wave|wind|environment|storm|cyclone|sea condition/,
 voyage:/voyage|arrival|\beta\b|route|waypoint|destination|check.?in|underway|sailing|depart/,
 attention:/attention|today|priorit|urgent|review|risk|overdue|alert|issue|concern|problem/,
 overview:/summary|overview|brief|status|summari|how is|tell me|fleet|all vessels/
};
export function classify(q:string,prior?:Topic):Topic|undefined{
 const text=q.toLowerCase();
 if(/\b(overdue|late|missed)\b/.test(text)&&/check.?in|arriv/.test(text))return 'voyage';
 return (Object.keys(lexicon) as Topic[]).find(k=>lexicon[k].test(text))??
  (/what about|how about|and |why|more|again|those|that one/.test(text)?prior:undefined);
}
export function match(q:string,rows:Vessel[]){
 const text=q.toLowerCase();
 const words=(s:string)=>' '+s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
 const phrase=words(text);
 const hit=(s:string)=>s.length>0&&words(s).trim().length>0&&phrase.includes(words(s));
 const regs=rows.filter(r=>hit(r.reg));
 if(regs.length)return regs;
 return rows.filter(r=>hit(r.name)&&!rows.some(other=>hit(other.name)&&other.name.length>r.name.length&&other.name.toLowerCase().includes(r.name.toLowerCase())));
}
type Finding={title:string;text:string;href:string;source:string;level:number};
export function facts(v:Vessel,topic:Topic,manager:boolean,captain:boolean,q:string){
 const items:Finding[]=[];
 const summary=topic==='overview'||topic==='attention';
 const include=(k:Topic)=>summary||topic===k;
 function add(title:string,text:string,href:string,source:string,level=0){
  if(topic!=='attention'||level>0)items.push({title,text,href,source,level});
 }
 const voyage=manager?'#fleet':'#voyage/'+v.id+(v.trip?'/trip/'+v.trip:'');
 if(include('incident')){
  for(const i of JSON.parse(v.incidents||'[]'))add('Open incident',i.state+' · Opened '+when(i.opened),'#incidents/'+i.id,'Incident report',3);
  for(const i of JSON.parse(v.searches||'[]'))add(captain?'Rescue support':'Search and rescue',i.state,'#search/'+i.id,'Search case',3);
  if(v.pending)add('Warnings awaiting acknowledgment',String(v.pending)+' pending',manager?'#fleet':'#hazards','Warning records',2);
 }
 if(include('voyage')){
  if(v.late)add('Check-in overdue','Due '+when(v.due),voyage,'Voyage schedule',2);
  if(v.delayed)add('Arrival overdue','ETA '+when(v.eta),voyage,'Voyage log',2);
  if(v.trip){
   const progress=v.total?v.reached+' of '+v.total+' waypoints confirmed':'No planned waypoints';
   add(v.origin+' → '+v.destination,progress+' · ETA '+when(v.eta)+(v.last_fix?' · Last fix '+when(v.last_fix):' · No check-in yet'),voyage,'Voyage log');
  }else if(topic==='voyage'||topic==='overview')add('No active voyage','No departure is currently open.',voyage,'Voyage log');
 }
 if(include('food')){
  if(v.trip){
   const source=v.counted_at?' · Counted '+when(v.counted_at):'';
   const stock=v.available!=null?v.available+' portions available'+source:'No food count';
   if(v.shortage==null)add('Food projection unavailable',stock+'. Check the crew count, daily rate and ETA.','#food-forecast','Missing inputs',1);
   else add(v.shortage?v.shortage+' portions short at ETA':'No projected food shortage',
    stock+' · '+v.uncovered+' portions still to arrange'+(v.hours_left!=null?' · '+Math.floor(v.hours_left)+' h estimated supply':''),'#food-forecast','Estimate',v.shortage?2:0);
  }else if(topic==='food')add('No active voyage','An active voyage is required for a projection.','#food-forecast','Food forecast');
 }
 if(include('medical')||(topic==='food'&&/suppl|shortage/i.test(q))){
  if(v.boxes!=null)add('Bandage inventory',v.boxes+' unreserved, unexpired boxes recorded.','#medical-stock','Medical inventory',v.boxes===0?2:0);
  else if(topic==='medical'||topic==='overview')add('Bandage inventory unknown','No stock count is recorded.','#medical-stock','Missing count',1);
 }
 if(include('repair')){
  for(const r of JSON.parse(v.repairs||'[]')){
   const next=r.state==='Reported'?'Review assignment':r.state==='Awaiting verification'?'Review verification evidence':'Check progress with the owner';
   add((r.late?'Overdue · ':'')+r.state,r.text+' · '+next+(r.due?' · Due '+r.due:''),'#repairs/'+r.id,'Repair record',r.late?2:1);
  }
 }
 if(include('weather')&&!captain){
  const w=forecasts.get(v.id);
  if(w&&Date.now()-w.loaded<900000&&w.count){
   const metric=(n:number[],unit:string)=>n.length?Math.max(...n).toFixed(1)+unit:'unavailable';
   const missing=w.wind.length<w.count||w.wave.length<w.count;
   add('Last viewed forecast · '+when(w.at),'Sample peaks · Wind '+metric(w.wind,' km/h')+' · Waves '+metric(w.wave,' m')+
    (w.review?' · Review threshold reached':'')+(missing?' · Partial coverage':''),'#mission', 'Forecast · '+when(w.loaded),w.review?2:0);
  }else if(topic==='weather'||topic==='overview')add('No recent forecast','Select this vessel under Mission control → Environment and load a forecast.','#mission','Weather workspace');
 }
 return items.sort((a,b)=>b.level-a.level);
}
