import {Skeleton,saved} from './HorizonUI';
import {sessionPost} from './sessionPost';
import {useEffect, useRef, useState} from 'react';
import {request, type Vessel} from './api';
import type {Session} from './main';

const departments = ['Command','Deck','Engineering','Medical','Catering','Other'];
type Member = {id:string; full_name:string; department:string; duty:string;
  signed_on_at:string; signed_off_at:string|null};

function Assignments({vessel,session,member}:{member?:string;vessel:Vessel;session:Session}) {
  const path = 'vessels/'+vessel.id+'/crew';
  const [members,setMembers] = useState<Member[]|null>(null);
  const [snapshot,setSnapshot] = useState<number|null>(null);
  const [timeError,setTimeError] = useState('');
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

  useEffect(()=>{
    if(member&&members){
      const node=document.querySelector<HTMLElement>('.cpTarget');
      node?.focus({preventScroll:true});node?.scrollIntoView({block:'center'});
    }
  },[member,members]);
  async function save(suffix:string,body?:unknown) {
    setBusy(true);setError('');setNotice('');
    try {
      const response=await sessionPost('/api/v1/maritime/'+path+suffix,session,body);
      if(response.status===401){location.assign('/login');return false;}
      if(!response.ok)throw new Error('Could not save this roster change (HTTP '+response.status+').');
      reload(v=>v+1);
      return true;
    } catch(e){setError(e instanceof Error?e.message:'Could not save this roster change.');return false;}
    finally{setBusy(false);}
  }
  const historical=snapshot!==null;
  const canEdit=session.canManageVoyage && !historical;
  const aboard=members?.filter(m=>snapshot===null ? !m.signed_off_at :
    Date.parse(m.signed_on_at)<=snapshot && (m.signed_off_at===null || snapshot<Date.parse(m.signed_off_at))) || [];
  const departed=members?.filter(m=>m.signed_off_at) || [];
  return <><section className="panel"><div className="heading"><h2>{vessel.vesselName}</h2>
    <button className="secondary" onClick={()=>reload(v=>v+1)}>Refresh roster</button></div>
    {(session.canManageVoyage || session.canRegister) && <form className="filters" onSubmit={e=>{
      e.preventDefault();
      const time=new Date(String(new FormData(e.currentTarget).get('asOf'))).getTime();
      if(!Number.isFinite(time) || time>Date.now()){setTimeError('Choose a date and time in the past.');return;}
      setTimeError('');setNotice('');setSnapshot(time);
    }}>
      <label>Roster at local date and time<input name="asOf" type="datetime-local" step="1" required/></label>
      <button disabled={busy}>View historical roster</button>
      {historical && <button className="secondary" type="button" onClick={e=>{
        e.currentTarget.form?.reset();setSnapshot(null);setTimeError('');
      }}>Return to current roster</button>}
    </form>}
    {timeError && <p role="alert">{timeError}</p>}
    {snapshot!==null && <h3>Roster at {new Date(snapshot).toLocaleString()}</h3>}
    {members?<p>{vessel.registrationNumber} · {aboard.length} signed aboard</p>:!error&&<Skeleton label="Loading roster…"/>}
    {error && <p role="alert">{error}</p>}<p role="status">{notice}</p>
    {members && !aboard.length && <p>{historical?'No crew were signed aboard at this time.':'No crew currently signed aboard.'}</p>}
    {departments.map(department=>{
      const group=aboard.filter(m=>m.department===department);
      if(!group.length)return null;
      return <section key={department}><h3>{department} ({group.length})</h3>
        <ul>{group.map(m=><li key={m.id} className={member===m.id?"cpTarget":undefined} tabIndex={member===m.id?-1:undefined}><strong>{m.full_name}</strong> · {m.duty} · Joined {new Date(m.signed_on_at).toLocaleString()}{' '}
          {canEdit && <button className="secondary" disabled={busy} onClick={async()=>{
            if(window.confirm('Sign '+m.full_name+' off '+vessel.vesselName+'?') && await save('/'+m.id+'/sign-off'))
              saved('Crew member signed off.');setNotice(m.full_name+' signed off.');
          }}>Sign off</button>}</li>)}</ul></section>;
    })}
    {!historical && departed.length>0 && <details open={departed.some(m=>m.id===member)||undefined}><summary>Signed-off crew ({departed.length})</summary><ul>
      {departed.map(m=><li key={m.id} className={member===m.id?"cpTarget":undefined} tabIndex={member===m.id?-1:undefined}>{m.full_name} · {m.department} · {m.duty} · Signed off {new Date(m.signed_off_at!).toLocaleString()}</li>)}
    </ul></details>}</section>
    {canEdit && <section className="panel"><h2>Sign a crew member aboard</h2>
      <form className="checkin" onSubmit={async e=>{
        e.preventDefault();const form=e.currentTarget;
        const record=Object.fromEntries(new FormData(form));
        if(await save('',{...record,id:submission.current})){
          submission.current=crypto.randomUUID();form.reset();saved('Crew member signed aboard.');setNotice(record.fullName+' signed aboard.');
        }
      }}><fieldset disabled={busy}><div className="filters">
        <label>Full name<input required name="fullName" maxLength={120}/></label>
        <label>Department<select name="department">{departments.map(d=><option key={d}>{d}</option>)}</select></label>
        <label>Duty or rank<input name="duty" required maxLength={100} placeholder="e.g. Chief engineer"/></label>
      </div><button>Sign aboard</button></fieldset></form></section>}</>;
}

export function CrewRoster({vessels,session,initial,member}:{initial?:string;member?:string;vessels:Vessel[];session:Session}) {
  const [id,select]=useState(initial||vessels[0]?.id);
  const vessel=vessels.find(v=>v.id===id);
  return <><section className="hero"><h1>Crew roster</h1><p>Review crew aboard each vessel by department and duty.</p></section>
    <label className="vesselPicker">Vessel<select value={id || ''} onChange={e=>select(e.target.value)}>
      {vessels.map(v=><option key={v.id} value={v.id}>{v.vesselName} · {v.registrationNumber}</option>)}</select></label>
    {vessel ? <Assignments member={initial===id?member:undefined} key={vessel.id} vessel={vessel} session={session}/> : <p>Register a vessel to start its roster.</p>}</>;
}
