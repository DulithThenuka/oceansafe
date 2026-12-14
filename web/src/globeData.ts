import {earthquakeFeed,parseEarthquakes} from './earthquakeFeed';

export type Point=[number,number];
export type Vessel={id:string;name:string;reg:string;kind:string;origin:string|null;destination:string|null;
 observed_at:string|null;expected_at:string|null;path:Point[];plan:Point[];fix?:Point;late:boolean;delayed:boolean};
export type Raw=Omit<Vessel,'path'|'plan'|'fix'>&{path:string|null;plan:string|null};
export type EventPin={id:string;title:string;time:number;point:Point;source:'USGS'|'EONET';track:Point[]};
const valid=(p:Point)=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
export function parseFleet(rows:Raw[]):Vessel[]{
 return rows.map(r=>{
  const path:Point[]=JSON.parse(r.path||'[]'),plan:Point[]=JSON.parse(r.plan||'[]');
  if(!path.every(valid)||!plan.every(valid))throw Error('Invalid coordinates');
  return {...r,path,plan,fix:path.at(-1)};
 });
}
export const stamp=(s:string|number|null)=>s==null?'Unavailable':new Date(s).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC';
export const coords=([a,b]:Point)=>Math.abs(a).toFixed(3)+'° '+(a<0?'S':'N')+'   '+Math.abs(b).toFixed(3)+'° '+(b<0?'W':'E');
type Storm={id:string;title:string;geometry:{type:string;date:string;coordinates:number[]}[]};
async function external(url:string,signal:AbortSignal){
 const r=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error();return r.json();
}
export async function events(signal:AbortSignal){
 const storms=external('https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=open',signal).then((data:{events:Storm[]})=>
  data.events.flatMap(e=>{
   const points=e.geometry.filter(g=>g.type==='Point'&&Number.isFinite(Date.parse(g.date))&&valid([g.coordinates[1],g.coordinates[0]]))
    .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
   const last=points.at(-1);if(!last)return [];
   const track:Point[]=points.map(g=>[g.coordinates[1],g.coordinates[0]]);
   return [{id:'s'+e.id,title:e.title,point:track.at(-1)!,track,time:Date.parse(last.date),source:'EONET' as const}];
  }));
 const earthquakes=external(earthquakeFeed,signal).then(raw=>parseEarthquakes(raw).events.map(e=>({
  id:'q'+e.id,title:'M'+e.magnitude+' · '+e.place,time:e.time,point:[e.latitude,e.longitude] as Point,source:'USGS' as const,track:[] as Point[]
 })));
 const [a,b]=await Promise.allSettled([storms,earthquakes]);
 const pins:EventPin[]=[...(a.status==='fulfilled'?a.value:[]),...(b.status==='fulfilled'?b.value:[])];
 return {pins,errors:[...(a.status==='rejected'?['NASA EONET']:[]),...(b.status==='rejected'?['USGS']:[])]};
}
