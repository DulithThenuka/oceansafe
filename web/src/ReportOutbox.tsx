import {useEffect,useState} from 'react';
import {enqueue,forget,remembered,reports,sync,type Body,type Profile,type Report} from './outbox';

export function ReportOutbox({profile:p,offline=false}:{profile:Profile;offline?:boolean}){
  const [rows,setRows]=useState<Report[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let active=true,version=0;
    async function refresh(){
      const v=++version;
      try{const data=await reports(p);if(active && v===version)setRows(data);}
      catch{if(active)setError('Could not read saved reports for this account.');}
    }
    void refresh();
    if('serviceWorker' in navigator)void navigator.serviceWorker.ready.then(()=>{if(active)setReady(true);});
    window.addEventListener('outbox-changed',refresh);
    return ()=>{active=false;window.removeEventListener('outbox-changed',refresh);};
  },[p]);
  const check=p.captain;
  return <><section className="hero"><h1>Report outbox</h1><p>{p.username} · {p.vessel_name}</p></section>
    <section className="panel"><h2>{check?'Record voyage check-in':'Record hazard observation'}</h2>
      <p>{offline?'Offline reporting · Reconnect in this tab to send saved reports.':!('serviceWorker' in navigator)?'Offline reload requires localhost or HTTPS in a supported browser.':ready?'Offline reload ready in this signed-in tab.':'Preparing offline reload…'}</p>
      {offline && <div className="actions"><button type="button" className="secondary" onClick={()=>location.reload()}>Reconnect to workspace</button>
        <button type="button" className="secondary" onClick={()=>{forget();location.assign('/login');}}>Lock offline Outbox</button></div>}
      {check && !p.voyage?<p>An active voyage is needed. Open the Outbox online after departure.</p>:
      <form onSubmit={async e=>{
        e.preventDefault();const form=e.currentTarget,f=new FormData(form),num=(k:string)=>Number(f.get(k));
        setBusy(true);setError('');setNotice('');
        try{
          const body:Body={id:crypto.randomUUID(),observedAt:new Date(String(f.get('observedAt'))).toISOString(),
            latitude:num('latitude'),longitude:num('longitude')};
          if(check){
            if(p.departed_at && Date.parse(body.observedAt)<Date.parse(p.departed_at))throw Error('Observation predates this voyage.');
            Object.assign(body,{peopleOnBoard:num('people'),foodPortions:num('food'),medicalStores:String(f.get('medical')),logEntry:String(f.get('note'))});
          }else body.details=String(f.get('note'));
          await enqueue(p,check?'Check-in':'Hazard observation',body,check?p.voyage:null);
          form.reset();setNotice('Report saved in your Outbox.');
        }catch(e){setError(e instanceof Error?e.message:'Could not save on this device.');}
        finally{setBusy(false);}
      }}><fieldset disabled={busy}><label>Observed at (local time)<input type="datetime-local" name="observedAt" step="1" required/></label>
        <label>Latitude<input type="number" step="any" min="-90" max="90" name="latitude" required/></label>
        <label>Longitude<input type="number" step="any" min="-180" max="180" name="longitude" required/></label>
        {check && <><label>People aboard<input type="number" min="0" step="1" name="people" required/></label>
          <label>Food portions remaining<input type="number" min="0" step="1" name="food" required/></label>
          <label>Medical supplies remaining<textarea name="medical" maxLength={500} required/></label></>}
        <label>{check?'Captain’s log entry':'Hazard observation'}<textarea name="note" maxLength={check?1500:1000} required/></label>
        <button>Save report to Outbox</button></fieldset></form>}
      {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    </section><section className="panel"><h2>Saved reports</h2>{rows.length===0 && <p>No reports in this Outbox.</p>}
      {rows.map(r=><article className="logRecord" key={r.body.id}><h3>{r.kind} · {offline && r.status==='Sending'?'Saved on device':r.status}</h3>
        <p>Observed {new Date(r.body.observedAt).toLocaleString()} · {r.body.latitude}°, {r.body.longitude}°</p>
        <p>{r.body.logEntry??r.body.details}</p>{r.message && <p>{r.message}</p>}
        {r.status==='Needs attention' && <button onClick={()=>void sync(p,r.body.id).catch(()=>setError('Reconnect and sign in to retry.'))}>Retry report</button>}
      </article>)}</section></>;
}

export function startSync(){
  function send(){const p=remembered();if(p)void sync(p).catch(()=>{/* Offline and interrupted uploads stay on device. */});}
  window.addEventListener('online',send);window.addEventListener('outbox-queued',send);
  const timer=setInterval(send,20000);send();
  return ()=>{clearInterval(timer);window.removeEventListener('online',send);window.removeEventListener('outbox-queued',send);};
}
