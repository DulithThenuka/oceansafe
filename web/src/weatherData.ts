export type Point=[number,number];
export type Stop={name:string;point:Point};
export type Conditions={wind?:number;from?:number;wave?:number;flow?:number;to?:number};
type Hourly={time:number[];[field:string]:(number|null)[]};
type Result={hourly:Hourly;hourly_units:Record<string,string>};
export type Storm={title:string;track:{point:Point;time:number}[]};
export type Forecast={start:number;loaded:number;frames:Conditions[][];errors:string[];storms:Storm[]};
export const wrap=(n:number)=>((n+540)%360)-180;
export function locations(fix:Point|undefined,plan:Point[],confirmed:number){
 const stops:Stop[]=[];
 if(fix)stops.push({name:'Last fix',point:fix});
 plan.slice(confirmed,confirmed+6).forEach((point,i)=>stops.push({name:'WP '+(i+confirmed+1),point}));
 const center=stops[0]?.point??plan.at(-1);
 if(!center)return;
 const lat=Math.min(85,Math.max(-85,Math.round(center[0]))),lon=Math.round(center[1]);
 const points:Point[]=Array.from({length:35},(_,i)=>[lat+4-2*Math.floor(i/7),wrap(lon-6+2*(i%7))]);
 for(const s of stops)points.push([Math.round(s.point[0]*4)/4,wrap(Math.round(s.point[1]*4)/4)]);
 return {points,stops,lat,lon};
}
async function source(url:string,signal:AbortSignal){
 const r=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('Provider unavailable');
 return r.json();
}
type Event={title:string;geometry:{type:string;coordinates:number[];date:string}[]};
function tracks(events:Event[]):Storm[]{
 return events.map(e=>({title:e.title,track:e.geometry.filter(g=>g.type==='Point'&&Number.isFinite(Date.parse(g.date))&&
  g.coordinates.length===2&&g.coordinates.every(Number.isFinite)&&Math.abs(g.coordinates[0])<=180&&Math.abs(g.coordinates[1])<=90)
  .map(g=>({point:[g.coordinates[1],g.coordinates[0]] as Point,time:Date.parse(g.date)})).sort((a,b)=>a.time-b.time)})).filter(s=>s.track.length);
}
const cache=new Map<string,Forecast>();
export async function forecast(points:Point[],signal:AbortSignal,force=false):Promise<Forecast>{
 const start=Math.floor(Date.now()/3600000)*3600;
 const key=JSON.stringify([start,points]),old=cache.get(key);
 if(old&&!force&&Date.now()-old.loaded<900000)return old;
 const coords='?latitude='+points.map(p=>p[0]).join(',')+'&longitude='+points.map(p=>p[1]).join(',')+'&timeformat=unixtime&forecast_days=4&hourly=';
 async function batch(url:string):Promise<Result[]>{
  const rows:Result[]=await source(url,signal);
  if(rows.length!==points.length||!rows.every(r=>r.hourly.time.includes(start)&&r.hourly_units))throw Error();
  return rows;
 }
 const [air,sea,storm]=await Promise.allSettled([
  batch('https://api.open-meteo.com/v1/forecast'+coords+'wind_speed_10m,wind_direction_10m'),
  batch('https://marine-api.open-meteo.com/v1/marine'+coords+'wave_height,ocean_current_velocity,ocean_current_direction'),
  source('https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=open',signal).then(d=>tracks(d.events))
 ]);
 const errors:string[]=[];
 if(air.status==='rejected')errors.push('Wind');
 if(sea.status==='rejected')errors.push('Marine');
 if(storm.status==='rejected')errors.push('Storms');
 const frames=Array.from({length:49},(_,h)=>points.map((_,i)=>{
  function value(row:Result|undefined,name:string,unit:string){
   if(!row||row.hourly_units[name]!==unit)return;
   const v=row.hourly[name]?.[row.hourly.time.indexOf(start+h*3600)];
   return typeof v==='number'&&Number.isFinite(v)&&v>=0&&(unit!=='°'||v<=360)?v:undefined;
  }
  const a=air.status==='fulfilled'?air.value[i]:undefined,s=sea.status==='fulfilled'?sea.value[i]:undefined;
  return {wind:value(a,'wind_speed_10m','km/h'),from:value(a,'wind_direction_10m','°'),wave:value(s,'wave_height','m'),
   flow:value(s,'ocean_current_velocity','km/h'),to:value(s,'ocean_current_direction','°')};
 }));
 const out={start:start*1000,loaded:Date.now(),frames,errors,storms:storm.status==='fulfilled'?storm.value:[]};
 if(!errors.length&&!signal.aborted){if(cache.size>=8)cache.delete(cache.keys().next().value!);cache.set(key,out)}
 return out;
}
