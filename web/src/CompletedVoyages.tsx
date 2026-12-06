import {useEffect,useState} from 'react';
import {downloadCsv} from './voyageCsv';
import {comparison,duration} from './ArrivalSummary';

type Trip={review_status:string;open_followups:number;id:string;vessel_id:string;vessel_name:string;registration_number:string;origin:string;
  destination:string;departed_at:string;arrived_at:string;expected_at:string;requests:number;answered:number;wait_seconds:number};

export type HistoryFilter={from:string;to:string;group:'all'|'late'|'unanswered'};

function localDay(timestamp:string) {
  const date=new Date(timestamp);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}

function arrivalDifference(trip:Trip) {
  return Date.parse(trip.arrived_at)-Date.parse(trip.expected_at);
}

export function CompletedVoyages({revision,vessel,choose,open,filter,change}:{revision:number;vessel:string;
  filter:HistoryFilter;change:(value:HistoryFilter)=>void;
  choose:(id:string)=>void;open:(id:string)=>void}) {
  const [trips,setTrips]=useState<Trip[]|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    const timeout=setTimeout(()=>controller.abort(),15000);
    async function load(){
      try{
        const res=await fetch('/api/v1/manager/completed-voyages',{signal:controller.signal,cache:'no-store'});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw new Error();
        const rows:Trip[]=await res.json();
        if(active){setTrips(rows);setFailed(false);}
      }catch{if(active)setFailed(true);}
      finally{clearTimeout(timeout);}
    }
    void load();
    return ()=>{active=false;controller.abort();clearTimeout(timeout);};
  },[revision]);
  const vessels=new Map((trips ?? []).map(t=>[t.vessel_id,t.vessel_name+' · '+t.registration_number]));
  const invalid=Boolean(filter.from && filter.to && filter.from>filter.to);
  const selected=trips?.filter(t=>{
    const day=localDay(t.arrived_at);
    return (!vessel || t.vessel_id===vessel) && (!filter.from || day>=filter.from) && (!filter.to || day<=filter.to);
  });
  const totals={early:0,onTime:0,late:0,requests:0,answered:0,seconds:0};
  for(const t of selected ?? []){
    const delta=arrivalDifference(t);
    totals[delta<0?'early':delta>0?'late':'onTime']++;
    totals.requests+=t.requests;totals.answered+=t.answered;totals.seconds+=t.wait_seconds;
  }
  function matches(t:Trip,group:HistoryFilter['group']){
    return group==='late'?arrivalDifference(t)>0:group==='unanswered'?t.requests>t.answered:true;
  }
  const visible=invalid?undefined:selected?.filter(t=>matches(t,filter.group));
  function exportVisible() {
    if(!visible?.length)return;
    const header=['Voyage ID','Vessel','Registration','Departure port','Destination','Departed (UTC)',
      'Final ETA (UTC)','Actual arrival (UTC)','Duration','Arrival vs. final ETA','Answered requests','Unanswered requests'];
    const records=visible.map(t=>[
      t.id,t.vessel_name,t.registration_number,t.origin,t.destination,new Date(t.departed_at).toISOString(),
      new Date(t.expected_at).toISOString(),new Date(t.arrived_at).toISOString(),
      duration(Date.parse(t.arrived_at)-Date.parse(t.departed_at)),comparison(Date.parse(t.arrived_at),t.expected_at),
      t.answered,t.requests-t.answered
    ]);
    downloadCsv('OceanSafe-completed-voyages-'+filter.group+'.csv',header,records);
  }
  function drill(group:HistoryFilter['group']){
    const matching=selected?.filter(t=>matches(t,group));
    change({...filter,group});
    if(matching?.length===1)open(matching[0].id);
  }
  return <section aria-labelledby="completedHeading"><div className="heading"><h2 id="completedHeading">Completed voyages</h2>
    <label>Vessel<select value={vessel} onChange={e=>choose(e.target.value)}><option value="">All vessels</option>
      {[...vessels].sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select></label></div>
    <div className="filters">
      <label>Arrival from (local date)<input type="date" value={filter.from} onChange={e=>change({...filter,from:e.target.value,group:'all'})}/></label>
      <label>Arrival through (local date)<input type="date" value={filter.to} onChange={e=>change({...filter,to:e.target.value,group:'all'})}/></label>
    </div>
    {invalid && <p role="alert">The end date must be on or after the start date.</p>}
    {!invalid && selected && <section aria-label="Fleet performance summary"><h3>Fleet performance summary</h3>
      <p>{selected.length} completed · {totals.early} early · {totals.onTime} on time · {totals.late} late</p>
      <p>{totals.requests} shore position requests · {totals.answered} answered · {totals.requests-totals.answered} unanswered at arrival</p>
      <p>Average response time · {totals.answered?Math.round(totals.seconds/totals.answered)+' seconds':'No answered requests'}</p>
      <div className="actions">
        <button className="secondary" aria-pressed={filter.group==='all'} onClick={()=>change({...filter,group:'all'})}>All selected voyages</button>
        <button className="secondary" aria-pressed={filter.group==='late'} onClick={()=>drill('late')}>Late arrivals ({totals.late})</button>
        <button className="secondary" aria-pressed={filter.group==='unanswered'} onClick={()=>drill('unanswered')}>Unanswered requests ({totals.requests-totals.answered})</button>
      </div>
    </section>}
    {failed && <p role="alert">Could not load completed voyages. Select Refresh overview to retry.</p>}
    {!failed && !trips && <p>Loading completed voyages…</p>}
    <button className="secondary" disabled={!visible?.length} onClick={exportVisible}>Export CSV</button>
    {visible?.length===0 && <p>No completed voyages for this selection.</p>}
    {visible && visible.length>0 && <div className="scroll"><table aria-label="Completed voyages"><thead><tr>
      {['Vessel','Route','Actual arrival','Duration','Arrival vs. final ETA','Post-voyage review'].map(s=><th key={s} scope="col">{s}</th>)}
    </tr></thead><tbody>{visible.map(t=><tr key={t.id}><th scope="row">{t.vessel_name}<br/>
      <button className="secondary" onClick={()=>open(t.id)}>View voyage</button></th>
      <td>{t.origin} → {t.destination}</td><td>{new Date(t.arrived_at).toLocaleString()}</td>
      <td>{duration(Date.parse(t.arrived_at)-Date.parse(t.departed_at))}</td>
      <td>{comparison(Date.parse(t.arrived_at),t.expected_at)}</td>
      <td>{t.review_status} · {t.open_followups} open</td>
    </tr>)}</tbody></table></div>}
  </section>;
}
