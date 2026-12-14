export type Point=[number,number];
type Coord={latitude:number;longitude:number};
type Stamp={id:string;at_time:string};
export type Trip={id:string;name:string;reg:string;origin:string;destination:string;start_at:string;end_at:string;opening_food:number};
export type Data={trip:Trip;plan:Coord[];changes:(Stamp&{before_json:string;after_json:string})[];
 fixes:(Coord&Stamp&{received_at:string;food_portions:number;people_on_board:number})[];
 events:(Partial<Coord>&Stamp&{kind:string;title:string})[]};
export type Entry={id:string;t:number;title:string;kind:string;p?:Point;note:string};
export const utc=(t:number)=>new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
export const fmt=(p:Point)=>p.map(x=>x.toFixed(4)+'°').join(', ');
export const wrap=(lon:number)=>((lon+540)%360)-180;
const rad=Math.PI/180;
const point=(p:Coord):Point=>[p.latitude,p.longitude];
const plan=(json:string):Point[]=>(JSON.parse(json) as Coord[]).map(point);
export function blend(a:Point,b:Point,f:number):Point{
 return [a[0]+f*(b[0]-a[0]),wrap(a[1]+f*wrap(b[1]-a[1]))];
}
// Local tangent projection onto each planned leg, in approximate nautical miles.
export function deviation(p:Point,route:Point[]){
 let best:{nm:number;foot:Point}|undefined;
 for(let i=1;i<route.length;i++){
  const a=route[i-1],b=route[i],cos=Math.cos(p[0]*rad);
  const x=wrap(a[1]-p[1])*cos,y=a[0]-p[0],dx=wrap(b[1]-a[1])*cos,dy=b[0]-a[0];
  const f=Math.min(1,Math.max(0,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
  const foot=blend(a,b,f);
  const h=Math.sin((foot[0]-p[0])*rad/2)**2+Math.cos(p[0]*rad)*Math.cos(foot[0]*rad)*Math.sin((foot[1]-p[1])*rad/2)**2;
  const nm=6880.13*Math.asin(Math.min(1,Math.sqrt(h)));
  if(!best||nm<best.nm)best={nm,foot};
 }
 return best;
}
export function prepare(d:Data){
 const {trip}=d,start=Date.parse(trip.start_at),end=Date.parse(trip.end_at);
 const versions=[{at:start,points:d.changes.length?plan(d.changes[0].before_json):d.plan.map(point)},
  ...d.changes.map(c=>({at:Date.parse(c.at_time),points:plan(c.after_json)}))];
 function route(t:number){return versions.filter(v=>v.at<=t).at(-1)??versions[0]}
 const fixes=d.fixes.map(f=>{
  const t=Date.parse(f.at_time),p=point(f);
  return {...f,t,p,offset:deviation(p,route(t).points)};
 });
 const entries:Entry[]=[{id:trip.id,t:start,title:'Departed '+trip.origin,kind:'port',note:trip.opening_food+' food portions at departure'}];
 fixes.forEach((f,i)=>{
  const delta=f.food_portions-(i?fixes[i-1].food_portions:trip.opening_food);
  entries.push({id:f.id,t:f.t,title:'Check-in '+String(i+1).padStart(2,'0'),kind:'fix',p:f.p,
   note:f.people_on_board+' aboard · '+f.food_portions+' portions ('+(delta>0?'+':'')+delta+')'+
   (f.offset?' · ~'+f.offset.nm.toFixed(1)+' NM from plan':' · No comparable route')+' · Received '+utc(Date.parse(f.received_at))});
 });
 for(const e of d.events){
  const p:Point|undefined=e.latitude!=null&&e.longitude!=null?[e.latitude,e.longitude]:undefined;
  entries.push({id:e.id,t:Date.parse(e.at_time),kind:e.kind,title:(e.kind==='search'?'Search · ':'')+e.title,p,
   note:p?'Hazard location · '+fmt(p):'No event coordinates recorded'});
 }
 d.changes.forEach((c,i)=>entries.push({id:c.id,t:Date.parse(c.at_time),title:'Route revision accepted',kind:'route',note:versions[i+1].points.length+' planned waypoints'}));
 entries.push({id:trip.id,t:end,title:'Arrived at '+trip.destination,kind:'port',note:'End of recorded voyage'});
 entries.sort((a,b)=>a.t-b.t);
 return {trip,start,end,versions,fixes,entries,route};
}
export type Journey=ReturnType<typeof prepare>;
export function position(j:Journey,t:number){
 let lo=0,hi=j.fixes.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(j.fixes[mid].t<=t)lo=mid+1;else hi=mid}
 const last=j.fixes[lo-1],next=j.fixes[lo];
 if(!last)return {label:'Awaiting first fix',index:-1};
 const estimate=!!next&&t>last.t;
 const p=estimate?blend(last.p,next.p,(t-last.t)/(next.t-last.t)):last.p;
 return {last,p,index:lo-1,label:estimate?'Interpolated':t===last.t?'Reported':'Last known fix'};
}
