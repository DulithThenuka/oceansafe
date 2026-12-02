import {useEffect, useRef, useState} from 'react';
import {request, type Vessel} from './api';
import type {Session} from './main';

const departments = ['Command','Deck','Engineering','Medical','Catering','Other'];
type Member = {id:string; full_name:string; department:string; duty:string;
  signed_on_at:string; signed_off_at:string|null};

function Assignments({vessel,session}:{vessel:Vessel;session:Session}) {
  const path = 'vessels/'+vessel.id+'/crew';
  const [members,setMembers] = useState<Member[]|null>(null);
  const [version,reload] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const submission = useRef(crypto.randomUUID());
  useEffect(()=>{
    let active = true;
    request<Member[]>(path).then(data=>{
      if(active){setMembers(data);setError('');}
    }).catch(()=>{if(active)setError('Could not load roster. Refresh to try again.');});
    return ()=>{active=false;};
  },[path,version]);

  async function save(suffix:string,body?:unknown) {
    setBusy(true);setError('');setNotice('');
    try {
      const response=await fetch('/api/v1/maritime/'+path+suffix,{method:'POST',
        headers:{'Content-Type':'application/json',[session.csrfHeader]:session.csrfToken},
        body:JSON.stringify(body)});
      if(response.status===401){location.assign('/login');return false;}
      if(!response.ok)throw new Error();
      reload(v=>v+1);
      return true;
    } catch {setError('Could not save this change. Refresh the roster and check the details before retrying.');return false;}
    finally{setBusy(false);}
  }
  const aboard=members?.filter(m=>!m.signed_off_at) || [];
  const departed=members?.filter(m=>m.signed_off_at) || [];
  return <><section className="panel"><div className="heading"><h2>{vessel.vesselName}</h2>
    <button className="secondary" onClick={()=>reload(v=>v+1)}>Refresh roster</button></div>
    <p>{vessel.registrationNumber} · {members ? aboard.length+' signed aboard' : 'Loading roster…'}</p>
    {error && <p role="alert">{error}</p>}<p role="status">{notice}</p>
    {members && !aboard.length && <p>No crew currently signed aboard.</p>}
    {departments.map(department=>{
      const group=aboard.filter(m=>m.department===department);
      if(!group.length)return null;
      return <section key={department}><h3>{department} ({group.length})</h3>
        <ul>{group.map(m=><li key={m.id}><strong>{m.full_name}</strong> · {m.duty} · Joined {new Date(m.signed_on_at).toLocaleString()}{' '}
          {session.canManageVoyage && <button className="secondary" disabled={busy} onClick={async()=>{
            if(window.confirm('Sign '+m.full_name+' off '+vessel.vesselName+'?') && await save('/'+m.id+'/sign-off'))
              setNotice(m.full_name+' signed off.');
          }}>Sign off</button>}</li>)}</ul></section>;
    })}
    {departed.length>0 && <details><summary>Signed-off crew ({departed.length})</summary><ul>
      {departed.map(m=><li key={m.id}>{m.full_name} · {m.department} · {m.duty} · Signed off {new Date(m.signed_off_at!).toLocaleString()}</li>)}
    </ul></details>}</section>
    {session.canManageVoyage && <section className="panel"><h2>Sign a crew member aboard</h2>
      <form className="checkin" onSubmit={async e=>{
        e.preventDefault();const form=e.currentTarget;
        const record=Object.fromEntries(new FormData(form));
        if(await save('',{...record,id:submission.current})){
          submission.current=crypto.randomUUID();form.reset();setNotice(record.fullName+' signed aboard.');
        }
      }}><fieldset disabled={busy}><div className="filters">
        <label>Full name<input required name="fullName" maxLength={120}/></label>
        <label>Department<select name="department">{departments.map(d=><option key={d}>{d}</option>)}</select></label>
        <label>Duty or rank<input name="duty" required maxLength={100} placeholder="e.g. Chief engineer"/></label>
      </div><button>Sign aboard</button></fieldset></form></section>}</>;
}

export function CrewRoster({vessels,session}:{vessels:Vessel[];session:Session}) {
  const [id,select]=useState(vessels[0]?.id);
  const vessel=vessels.find(v=>v.id===id);
  return <><section className="hero"><h1>Crew roster</h1><p>Review crew aboard each vessel by department and duty.</p></section>
    <label className="vesselPicker">Vessel<select value={id || ''} onChange={e=>select(e.target.value)}>
      {vessels.map(v=><option key={v.id} value={v.id}>{v.vesselName} · {v.registrationNumber}</option>)}</select></label>
    {vessel ? <Assignments key={vessel.id} vessel={vessel} session={session}/> : <p>Register a vessel to start its roster.</p>}</>;
}
