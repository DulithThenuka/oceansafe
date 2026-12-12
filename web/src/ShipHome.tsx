import {useEffect,useState} from 'react';
import {ArrowUpRight,BookOpen,Compass,RefreshCw,Send,TriangleAlert,Users,Utensils} from 'lucide-react';
import {request,type Vessel} from './api';
import type {Session} from './main';
import type {Logged} from './voyageCsv';
import {CrewNotices} from './CrewNotices';
import './ship.css';
import {DigitalBridge} from './DigitalBridge';

type Trip={id:string;origin:string;destination:string;expected_at:string;arrived_at:string|null};
type Snapshot={trip?:Trip;entry?:Logged['entry']};
const local=(iso:string)=>new Date(iso).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});

export function ShipHome({session,vessel}:{session:Session;vessel:Vessel}){
  return session.canManageVoyage?<DigitalBridge session={session} vessel={vessel}/>:<CrewHome session={session} vessel={vessel}/>;
}
function CrewHome({session,vessel}:{session:Session;vessel:Vessel}){
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [failed,setFailed]=useState(false);
  const [version,refresh]=useState(0);
  const path='vessels/'+vessel.id;
  useEffect(()=>{
    const reload=()=>refresh(n=>n+1);
    window.addEventListener('observation-received',reload);
    window.addEventListener('online',reload);
    return ()=>{
      window.removeEventListener('observation-received',reload);
      window.removeEventListener('online',reload);
    };
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    let mounted=true;
    async function load(){
      setFailed(false);
      setSnapshot(undefined);
      try{
        const options:RequestInit={signal:controller.signal,cache:'no-store'};
        const trips=await request<Trip[]>(path+'/voyages',options);
        const trip=trips.find(t=>!t.arrived_at);
        const rows=trip?await request<Logged[]>(path+'/checkins',options):[];
        const entry=rows.filter(r=>r.voyageId===trip?.id)
          .sort((a,b)=>Date.parse(b.entry.observedAt)-Date.parse(a.entry.observedAt))[0]?.entry;
        if(mounted)setSnapshot({trip,entry});
      }catch{if(mounted)setFailed(true);}
      finally{clearTimeout(timer);}
    }
    void load();
    return ()=>{mounted=false;clearTimeout(timer);controller.abort();};
  },[path,version]);

  const {trip,entry}=snapshot??{};
  const route=trip?'#voyage/'+vessel.id+'/trip/'+trip.id:'#voyage';
  const late=trip&&Date.parse(trip.expected_at)<Date.now();
  return <div className="shipHome">
    <div className="bridge">
      <section className="shipIntro">
        <div className="region">Crew · {vessel.registrationNumber}</div>
        <h1>{vessel.vesselName}</h1>
        <p>{vessel.homeHarbor} · Home harbor</p>
        <div className="shipLinks">
          <a href="#hazards"><TriangleAlert/>Report hazard</a>
        </div>
      </section>
      <section className="glass voyageCard">
        <div className="heading"><h2>Current voyage</h2>
          <button className="secondary" disabled={!snapshot&&!failed} aria-label="Refresh voyage" title="Refresh voyage" onClick={()=>refresh(n=>n+1)}><RefreshCw size={17}/></button>
        </div>
        {failed?<p role="alert">Could not load voyage data. Refresh to retry.</p>:
          !snapshot?<p role="status">Loading voyage…</p>:!trip?<p>No active voyage for this vessel.</p>:<>
          <div className="portsLine"><span>{trip.origin}</span><span>{trip.destination}</span></div>
          <small>Expected arrival · Local time</small>
          <strong>{local(trip.expected_at)}</strong>
          {late&&<p className="late">ETA passed · No arrival recorded</p>}
        </>}
        <a href={route}>Open voyage log <ArrowUpRight/></a>
      </section>
    </div>
    <section className="glass observation">
      <div className="heading"><h2>Last reported check-in</h2>
        {entry&&<time dateTime={entry.observedAt}>{local(entry.observedAt)} · Local time</time>}
      </div>
      {entry?<div className="readings">
        <div><Compass/>Latitude, longitude<strong>{entry.latitude}°, {entry.longitude}°</strong></div>
        <div><Users/>People aboard<strong>{entry.peopleOnBoard}</strong></div>
        <div><Utensils/>Food portions<strong>{entry.foodPortions}</strong></div>
      </div>:<p>{failed?'Check-in data unavailable.':!snapshot?'Checking voyage status…':trip?'Awaiting the first check-in.':'No active voyage.'}</p>}
    </section>
    <div className="shipLower">
      <div>{trip?<CrewNotices key={trip.id} path={path+'/voyages/'+trip.id+'/notices'} active session={session}/>:
        <section className="panel"><h2>Crew noticeboard</h2><p>{failed?'Notices unavailable.':snapshot?'Notices appear here during an active voyage.':'Loading…'}</p></section>}</div>
      <section className="glass shortcuts"><h2>On board</h2>
        <a href="#crew"><Users/>Crew roster<ArrowUpRight/></a>
        <a href="#outbox"><Send/>Report outbox<ArrowUpRight/></a>
        <a href={route}><BookOpen/>Voyage log<ArrowUpRight/></a>
      </section>
    </div>
  </div>;
}
