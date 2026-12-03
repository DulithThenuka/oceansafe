import {useEffect, useRef, useState} from 'react';
import {TripHistory} from './TripHistory';
import * as L from 'leaflet';
import {request, type Vessel} from './api';
import type {Session} from './main';

type Entry = {id:string; observedAt:string; latitude:number; longitude:number; peopleOnBoard:number;
  foodPortions:number; medicalStores:string; logEntry:string};
type Logged = {entry:Entry; receivedAt:string; recordedBy:string; voyageId:string|null};
const stamp = (value:string) => new Date(value).toISOString().replace('T',' ').slice(0,16) + ' UTC';

function Track({rows}:{rows:Logged[]}) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current || !rows.length) return;
    const map = L.map(element.current);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    }).addTo(map);
    const points:L.LatLngTuple[] = [];
    for (const {entry} of [...rows].reverse()) {
      let lon = entry.longitude;
      const last = points.at(-1);
      if (last) lon += 360 * Math.round((last[1]-lon)/360);
      points.push([entry.latitude,lon]);
    }
    const line = L.polyline(points,{color:'#087773',dashArray:'5 6'}).addTo(map);
    points.forEach((point,i) => {
      const latest = i === points.length-1;
      L.circleMarker(point,{radius:latest?8:4,color:'#004c55',fillOpacity:1})
        .bindTooltip((latest?'Latest report · ':'')+stamp(rows[points.length-1-i].entry.observedAt)).addTo(map);
    });
    map.fitBounds(line.getBounds(),{padding:[30,30],maxZoom:10});
    return () => {map.remove();};
  },[rows]);
  return <div ref={element} className="mapCanvas" aria-label="Reported vessel positions"/>;
}

export function VesselLog({vessel,session,voyageId,writable}:{vessel:Vessel;session:Session;voyageId?:string;writable:boolean}) {
  const path = 'vessels/'+vessel.id+'/checkins';
  const [rows,setRows] = useState<Logged[]|null>(null);
  const [version,refresh] = useState(0);
  const [error,setError] = useState('');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const submission = useRef(crypto.randomUUID());
  useEffect(()=>{
    let active = true;
    setError('');
    request<Logged[]>(path).then(data=>{if(active)setRows(data.filter(row=>row.voyageId===(voyageId || null)))}).catch(()=>{
      if(active)setError('Could not refresh the log. Check the connection and try again.');
    });
    return ()=>{active=false};
  },[path,version,voyageId]);
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const payload = {...data,id:submission.current,observedAt:new Date(String(data.observedAt)).toISOString(),
      latitude:Number(data.latitude),longitude:Number(data.longitude),peopleOnBoard:Number(data.peopleOnBoard),
      foodPortions:Number(data.foodPortions)};
    setBusy(true);setStatus('');
    try {
      const res = await fetch('/api/v1/maritime/'+path+(voyageId?'?voyageId='+voyageId:''),{method:'POST',
        headers:{'Content-Type':'application/json',[session.csrfHeader]:session.csrfToken},body:JSON.stringify(payload)});
      if(res.status===401){location.assign('/login');return}
      if(res.status===409) throw new Error('Check the voyage is still active, the observation follows departure, and this report has not already been saved.');
      if(!res.ok) throw new Error('Check the fields, observation time and account permissions.');
      form.reset(); submission.current=crypto.randomUUID();
      refresh(v=>v+1);setStatus('Check-in recorded.');
    } catch(e){setStatus(e instanceof Error?e.message:'Check-in failed.')}
    finally{setBusy(false)}
  }
  return <>
    <section className="panel"><div className="heading"><h2>{vessel.vesselName}</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh log</button></div>
      <p>{vessel.registrationNumber} · {vessel.homeHarbor}</p>{error && <p role="alert">{error}</p>}
      {rows === null ? (!error && <p>Loading check-ins…</p>) : rows.length === 0 ? <p>Awaiting first position report.</p> :
      <><p>Last reported position · {stamp(rows[0].entry.observedAt)} · {rows[0].entry.latitude}°, {rows[0].entry.longitude}°</p>
        <Track rows={rows}/><p>Dashed lines connect reported positions in observation order. Movement between reports is unknown.</p>
        <h2>Captain’s log</h2>{rows.map(({entry,receivedAt,recordedBy})=><article className="logRecord" key={entry.id}>
          <h3>{stamp(entry.observedAt)}</h3><p>{entry.logEntry}</p>
          <p>{entry.peopleOnBoard} people aboard · {entry.foodPortions} food portions remaining</p>
          <p>Medical supplies · {entry.medicalStores}</p>
          <small>{entry.latitude}°, {entry.longitude}° · Recorded by {recordedBy} · Received {stamp(receivedAt)}</small>
        </article>)}</>}
    </section>
    {session.canManageVoyage && writable && <section className="panel"><h2>Record a vessel check-in</h2>
      <form onSubmit={submit} className="checkin"><div className="filters">
        <label>Observed at (your local time)<input name="observedAt" type="datetime-local" required/></label>
        <label>Latitude (°)<input name="latitude" type="number" min="-90" max="90" step="any" required/></label>
        <label>Longitude (°)<input name="longitude" type="number" min="-180" max="180" step="any" required/></label>
        <label>People aboard<input name="peopleOnBoard" type="number" min="0" step="1" required/></label>
        <label>Food portions remaining<input name="foodPortions" type="number" min="0" step="1" required/></label></div>
        <label>Medical supplies remaining (items and quantities)<textarea name="medicalStores" maxLength={500} required/></label>
        <label>Captain’s log entry<textarea name="logEntry" rows={3} maxLength={1500} required/></label>
        <button disabled={busy}>{busy?'Saving…':'Save check-in'}</button><span role="status">{status}</span>
      </form></section>}
  </>;
}

export function VoyageLog({vessels,session,initialId,returnReport,initialTrip}:{vessels:Vessel[];session:Session;initialId?:string;returnReport?:string;initialTrip?:string}) {
  const [id,select] = useState(initialId || vessels[0]?.id);
  const vessel = vessels.find(v=>v.id===id);
  return <><section className="hero"><p className="region">SHIP &amp; SHORE</p><h1>Voyage log</h1>
    <p>Review a crew’s last reported position, supplies and daily notes.</p></section>
    {returnReport && <p><a href={'#hazards/'+encodeURIComponent(returnReport)}>Return to warning review</a></p>}
    <label className="vesselPicker">Vessel<select value={vessel?.id || ''} onChange={e=>select(e.target.value)}>
      {!vessel && <option value="">Select a registered vessel</option>}
      {vessels.map(v=><option key={v.id} value={v.id}>{v.vesselName} · {v.registrationNumber}</option>)}</select></label>
    {vessel && <TripHistory key={vessel.id} initialTrip={id===initialId ? initialTrip : undefined} vessel={vessel} session={session}/>}</>;
}
