import {useEffect,useState} from 'react';

type VesselFix={id:string;vessel_name:string;registration_number:string;observed_at:string|null;
  miles:number|null;recent:boolean|null;receiving:boolean};

function eligibility(row:VesselFix) {
  const reasons=[];
  if(row.miles!==null && row.miles>25) reasons.push('Outside 25 NM');
  if(!row.recent) reasons.push('Outside six-hour window');
  if(!row.receiving) reasons.push('No enabled receiving captain');
  return reasons.join(' · ') || 'Eligible';
}

export function NearbyVessels({latitude,longitude}:{latitude:number;longitude:number}) {
  const [rows,setRows]=useState<VesselFix[]|null>(null);
  const [error,setError]=useState(false);
  const [version,refresh]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    async function load(){
      try {
        const res=await fetch('/api/v1/hazards/nearby?'+new URLSearchParams({
          latitude:String(latitude),longitude:String(longitude)}),{signal:abort.signal,cache:'no-store'});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw new Error();
        const data:VesselFix[]=await res.json();
        if(!abort.signal.aborted){setRows(data);setError(false);}
      }catch{if(!abort.signal.aborted)setError(true);}
    }
    void load();
    const timer=setTimeout(()=>refresh(v=>v+1),30000);
    return ()=>{abort.abort();clearTimeout(timer);};
  },[latitude,longitude,version]);

  const located=rows?.filter(r=>r.miles!==null) ?? [];
  const missing=rows?.filter(r=>r.miles===null) ?? [];
  return <section aria-label="Nearby vessel preview"><div className="heading"><h4>Nearby vessel preview</h4>
    <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh positions</button></div>
    <p>Training warning range: 25 NM from the epicenter. Receiving vessels need a check-in within six hours.</p>
    {error ? <p role="alert">Could not refresh the preview. Retry to check current positions.</p> :
      rows===null ? <p>Loading vessel positions…</p> : <>
      {!rows.length && <p>No registered vessels.</p>}
      {located.length>0 && <div className="scroll"><table><thead><tr>
        <th>Vessel</th><th>Distance (NM)</th><th>Last check-in (local time)</th><th>Warning eligibility</th>
      </tr></thead><tbody>{located.map(r=><tr key={r.id}><th scope="row">{r.vessel_name} · {r.registration_number}</th>
        <td>{r.miles?.toFixed(2)}</td><td>{r.observed_at && new Date(r.observed_at).toLocaleString()}</td>
        <td>{eligibility(r)}</td></tr>)}</tbody></table></div>}
      {missing.length>0 && <><h4>No reported position</h4><ul>{missing.map(r=>
        <li key={r.id}>{r.vessel_name} · {r.registration_number}</li>)}</ul></>}
    </>}
  </section>;
}
