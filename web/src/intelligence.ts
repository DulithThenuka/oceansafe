import {facts,forecasts,when,type Vessel} from './copilotFacts';

type Reason={points:number;name:string;detail:string;link:string};
export const day=(s:string|number)=>new Date(s).toLocaleDateString('en-GB',{timeZone:'Asia/Colombo',day:'numeric',month:'short',year:'numeric'});
export const trend=(a:number,b:number)=>a===b?'Unchanged':(a>b?'+':'')+(a-b)+' vs prior week';
export function assess(v:Vessel,manager:boolean,captain:boolean,now:number){
 const reasons:Reason[]=[],gaps:string[]=[];
 const add=(points:number,name:string,detail:string,link:string)=>reasons.push({points,name,detail,link});
 const voyage=manager?'#fleet':'#voyage/'+v.id+(v.trip?'/trip/'+v.trip:'');
 const emergencies=facts(v,'incident',manager,captain,'').filter(x=>x.level===3);
 if(emergencies.length)add(45,'Active cases',emergencies.map(x=>x.title+' · '+x.text).join(' / '),emergencies[0].href);
 if(v.pending)add(12,'Pending warnings',v.pending+' awaiting acknowledgment',manager?'#fleet':'#hazards');
 if(v.late)add(15,'Missed check-in','Due '+when(v.due),voyage);
 if(v.delayed)add(12,'Arrival overdue','Expected '+when(v.eta),voyage);
 const hours=v.hours_left==null?'':Math.floor(v.hours_left)+' h estimated supply';
 if(v.trip){
  if(!v.last_fix)gaps.push('No voyage check-in');
  if(v.shortage==null)gaps.push('Food projection unavailable');
  else if(v.shortage>0)add(v.uncovered?20:8,'Food shortage',v.shortage+' portions short at ETA · '+(v.uncovered??'Unknown')+' still to arrange. '+hours,'#food-forecast');
  else if(v.arrival_balance!=null&&v.crew!=null&&v.crew>0&&v.arrival_balance<v.crew)
   add(7,'Low arrival reserve',v.arrival_balance+' portions projected at ETA for '+v.crew+' people. Less than one spare portion per person.','#food-forecast');
 }
 if(v.boxes==null)gaps.push('Bandage count unavailable');
 else if(v.boxes===0)add(12,'No bandages available','No unreserved, unexpired boxes in the register.','#medical-stock');
 else if(v.expiring)add(6,'Stock nearing expiry',v.expiring+' available bandage boxes expire within 30 days.','#medical-stock');
 const jobs=facts(v,'repair',manager,captain,''),late=jobs.filter(j=>j.level===2).length;
 if(jobs.length)add(late?16:5,'Open repairs',jobs.length+' open · '+late+' overdue. '+jobs[0].text,jobs[0].href);
 if(v.recent>v.prior)add(5,'More repairs reported',v.recent+' in the latest 7 days vs '+v.prior+' in the preceding 7 days.','#repairs');
 const w=captain?undefined:forecasts.get(v.id);
 const fresh=w&&now-w.loaded<900000&&w.count?w:null;
 let weather=captain?'Forecasts are available to shore roles only.':'No recent forecast. Load one under Mission control → Environment.';
 if(fresh){
  const peak=(a:number[],unit:string)=>a.length?Math.max(...a).toFixed(1)+unit:'unknown';
  weather=when(fresh.at)+' · Peak wind '+peak(fresh.wind,' km/h')+' · Waves '+peak(fresh.wave,' m')+' · '+(fresh.review?'Review threshold reached':'No exceedance in available samples');
  if(fresh.wind.length<fresh.count||fresh.wave.length<fresh.count)weather+=' · Partial data';
  if(fresh.review)add(10,'Weather threshold',weather,'#mission');
 }
 if(!fresh&&!captain)gaps.push('No recent forecast');
 reasons.sort((a,b)=>b.points-a.points);
 const raw=reasons.reduce((s,r)=>s+r.points,0),score=Math.min(100,raw);
 const status=emergencies.length?'Active case':score>=25?'Priority':score?'Review':gaps.length?'Data gaps':'No flags';
 const route=v.trip?v.origin+' → '+v.destination+' · ETA '+when(v.eta):'No active voyage';
 const notes=[
  ['Voyage',route+(v.trip?' · '+v.reached+' / '+v.total+' waypoints · '+(v.crew??'Unknown')+' people':'')],
  ['Check-ins',v.trip?(v.last_fix?'Latest '+when(v.last_fix):'Awaiting first check-in')+(v.due?' · Due '+when(v.due):' · Scheduling off'):'No active schedule'],
  ['Supplies',(v.trip?(v.available??'Unknown')+' portions available · '+(hours||'Duration unknown')+' · ':'')+(v.boxes??'Unknown')+' available bandage boxes'],
  ['Maintenance',v.recent+' reported vs '+v.prior+' previously · '+v.verified+' verified this week · '+jobs.length+' open'],
  ['Environment',weather]
 ];
 if(v.last_fix&&v.latitude!=null&&v.longitude!=null)notes.splice(2,0,['Last position',v.latitude.toFixed(4)+'°, '+v.longitude.toFixed(4)+'° · Reported position only']);
 if(captain&&v.watch_note)notes.push(['Last log entry',v.watch_note]);
 return {v,reasons,score,raw,gaps,status,route,notes,jobs,emergencies,voyage,weather,covered:!!fresh};
}
export type Assessment=ReturnType<typeof assess>;
export function summarize(rows:Assessment[]){
 const sum=(k:'recent'|'prior'|'verified')=>rows.reduce((n,r)=>n+r.v[k],0);
 return {review:rows.filter(r=>r.score).length,supply:rows.filter(r=>r.reasons.some(x=>x.link==='#food-forecast'||x.link==='#medical-stock')).length,
  covered:rows.filter(r=>r.covered).length,recent:sum('recent'),prior:sum('prior'),verified:sum('verified'),gaps:rows.filter(r=>r.gaps.length).length};
}
