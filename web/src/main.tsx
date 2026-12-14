import {sessionPost} from './sessionPost';
import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Harbor, Vessel, kinds, request} from './api';
import './style.css';
import '@fontsource-variable/dm-sans';
import './night.css';
import {ShipHome} from './ShipHome';
import {lazy,Suspense} from 'react';
import {Helm} from './Helm';
import {FleetScene,ManagerDashboard} from './FleetScene';
import {MarineMap} from './MarineMap';

import {MedicalStock} from './MedicalStock';
import {FoodForecast} from './FoodForecast';
import {ReportOutbox,startSync} from './ReportOutbox';
import {forget,identify,prepare,remembered,sync,watchAccount,type Profile} from './outbox';
import {FoodStock} from './FoodStock';
import {RepairBoard} from './RepairBoard';
import {Readiness} from './Readiness';
import {SearchBoard} from './SearchBoard';
import {WatchBoard} from './WatchBoard';
import {DispatchBoard} from './DispatchBoard';
import {ManagerOverview} from './FleetCommand';
import {CrewRoster} from './CrewRoster';
import {FleetIncidentBoard} from './FleetIncidentBoard';
import {Hazards} from './Hazards';
import {OverdueArrivals} from './OverdueArrivals';
import {FleetSupplies} from './FleetSupplies';
import {CaptainInbox} from './CaptainInbox';
import {WarningFollowUp} from './WarningFollowUp';
import {AssistanceInbox} from './AssistanceInbox';
import {VoyageLog} from './VoyageLog';

const Replay=lazy(()=>import('./Replay'));
const GlobalCommand=lazy(()=>import('./GlobalCommand'));
const Mission=lazy(()=>import('./Mission'));
const VesselCenter=lazy(()=>import('./VesselCenter'));
export type Session = {username: string; canRegister: boolean; shipboard: boolean; canManageVoyage: boolean; fleetManager: boolean; csrfToken: string; csrfHeader: string};

function Fleet() {
  const [page, setPage] = useState(() => window.location.hash);
  useEffect(() => {
    const change = () => setPage(window.location.hash);
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const [profile,setProfile]=useState<Profile|null>(null);
  const [offline,setOffline]=useState(false);
  const [outboxError,setOutboxError]=useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [harbors, setHarbors] = useState<Harbor[]>([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [harbor, setHarbor] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  async function load() {
    setLoadError('');
    try {
      let identity:Response;
      try{identity=await fetch('/api/v1/session',{cache:'no-store',signal:AbortSignal.timeout(10000)});}
      catch(e){const saved=remembered();if(saved){setSession(null);setProfile(saved);setOffline(true);return;}throw e;}
      setOffline(false);
      if (identity.status === 401) { forget();window.location.assign('/login'); return; }
      if (!identity.ok) throw new Error('Session unavailable');
      const account:Session = await identity.json();
      setSession(account);
      try{
        identify(account.username);
        if(account.shipboard){
          setProfile(remembered());
          if('serviceWorker' in navigator)void navigator.serviceWorker.register('/outbox-worker.js').catch(()=>setOutboxError('Offline reload could not be prepared. Reconnect and reload this page.'));
          void prepare(account.username).then(p=>{setProfile(p);void sync(p).catch(()=>{});}).catch(()=>setOutboxError('Could not prepare the Outbox. Reconnect and refresh.'));
        }else setProfile(null);
      }catch{setOutboxError('Device storage is unavailable.');}
      if (account.fleetManager) return;
      const [fleet, ports] = await Promise.all([request<Vessel[]>('vessels'), account.shipboard ? Promise.resolve([]) : request<Harbor[]>('harbors')]);
      setVessels(fleet);
      setHarbors(ports);
      setReady(true);
    } catch {
      setLoadError('The fleet could not be loaded. Check the connection and try again.');
    }
  }
  useEffect(() => {
    void load();
    const reconnect=()=>void load();
    window.addEventListener('online',reconnect);window.addEventListener('storage',watchAccount);
    window.addEventListener('pageshow',restore);
    function restore(e:PageTransitionEvent){if(e.persisted)location.reload();}
    const stop=startSync();
    return ()=>{stop();window.removeEventListener('online',reconnect);window.removeEventListener('storage',watchAccount);window.removeEventListener('pageshow',restore);};
  }, []);
  useEffect(()=>{
    if(!session?.shipboard)return;
    const refreshProfile=()=>{void prepare(session.username).then(setProfile).catch(()=>{});};
    window.addEventListener('voyage-updated',refreshProfile);
    return ()=>window.removeEventListener('voyage-updated',refreshProfile);
  },[session]);
  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.canRegister) return;
    const form = event.currentTarget;
    setFormError('');
    const details = Object.fromEntries(new FormData(form));
    if (!String(details.vesselName).trim()) {
      setFormError('Enter a vessel name.');
      return;
    }
    setBusy(true);
    try {
      const response = await sessionPost('/api/v1/maritime/vessels',session,details);
      if(response.status===401){location.assign('/login');return;}
      if(response.status===409)throw new Error('That registration number is already in the fleet.');
      if(!response.ok)throw new Error('Check the vessel details and selected harbor (HTTP '+response.status+').');
      const {data:vessel} = await response.json() as {data:Vessel};
      setVessels(fleet => [vessel, ...fleet]);
      setQuery('');
      setHarbor('');
      setNotice(vessel.vesselName + ' was registered.');
      dialog.current?.close();
      form.reset();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Registration failed. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  if(offline && profile)return <main><ReportOutbox profile={profile} offline/></main>;
  const canReplay=session?.canRegister||session?.fleetManager||session?.canManageVoyage;
  const replayPage=canReplay&&page.split('/')[0]==='#replay';
  const replayLink=canReplay&&<a href="#replay" aria-current={replayPage?'page':undefined}>Voyage replay</a>;
  const replay=<Suspense fallback={<p>Opening voyage replay…</p>}><Replay key={page} initial={page.split("/")[1]}/></Suspense>;
  const globePage=page==='#globe'&&!!(session?.canRegister||session?.fleetManager);
  const globeLink=(session?.canRegister||session?.fleetManager)&&<a href="#globe" aria-current={globePage?'page':undefined}>Global command</a>;
  const globe=<Suspense fallback={<p>Opening Earth…</p>}><GlobalCommand/></Suspense>;
  const missionPage=page==='#mission'&&!!(session?.canRegister||session?.fleetManager);
  const missionLink=(session?.canRegister||session?.fleetManager)&&<a href="#mission" aria-current={missionPage?'page':undefined}>Mission control</a>;
  const mission=<Suspense fallback={<p>Loading mission control…</p>}><Mission manager={session?.fleetManager}/></Suspense>;
  const centerPage=page.split('/')[0]==='#vessel-3d'&&!!(session?.canRegister||session?.canManageVoyage||session?.fleetManager);
  const centerLink=<a href="#vessel-3d" aria-current={centerPage?'page':undefined}>Vessel intelligence</a>;
  const center=session&&<Suspense fallback={<section className="panel">Loading vessel model…</section>}>
    <VesselCenter key={page} initial={page.split("/")[1]} session={session} vessels={vessels} ready={ready} error={loadError}/>
  </Suspense>;
  const outboxPage=page==='#outbox' && session?.shipboard;
  const hazardPage = page === '#hazards' || page.startsWith('#hazards/');
  const medicalPage=page==='#medical-stock';
  const forecastPage=page==='#food-forecast';
  const stockPage=forecastPage || medicalPage || page==='#food-stock';
  const stockLink=<><a href="#food-stock" aria-current={stockPage && !medicalPage && !forecastPage?'page':undefined}>Food inventory</a>
    <a href="#medical-stock" aria-current={medicalPage?'page':undefined}>Medical inventory</a>
    <a href="#food-forecast" aria-current={forecastPage?'page':undefined}>Supply forecast</a></>;
  const stockBoard=session && (forecastPage?<FoodForecast session={session}/>:medicalPage?<MedicalStock session={session}/>:<FoodStock session={session}/>);
  const dispatchPage=page==='#dispatch' || page.startsWith('#dispatch/');
  const dispatchBoard=session && <DispatchBoard session={session} requestId={page.split('/')[1]}/>;
  const repairsPage=page==='#repairs' || page.startsWith('#repairs/');
  const repairsLink=<a href="#repairs" aria-current={repairsPage?'page':undefined}>Vessel maintenance</a>;
  const repairsBoard=session && <RepairBoard key={page} session={session} selected={page.split('/')[1]}/>;
  const readinessPage=page==='#readiness';
  const readinessLink=<a href="#readiness" aria-current={readinessPage?'page':undefined}>{session?.canManageVoyage?'Prepare voyage':'Voyage readiness'}</a>;
  const readinessBoard=session && <Readiness session={session}/>;
  const searchPage=page==='#search' || page.startsWith('#search/');
  const searchLink=<a href="#search" aria-current={searchPage?'page':undefined}>Search and rescue</a>;
  const searchBoard=session && <SearchBoard key={page} session={session} id={page.split('/')[1]}/>;
  const watchPage=page==='#watch';
  const watchLink=<a href="#watch" aria-current={watchPage?'page':undefined}>Watch handover</a>;
  const watchBoard=session && <WatchBoard session={session}/>;
  const dispatchLink=<a href="#dispatch" aria-current={dispatchPage?'page':undefined}>Assistance dispatch</a>;
  const incidentPage=page==='#incidents' || page.startsWith('#incidents/');
  const incidentBoard=session && <FleetIncidentBoard session={session} reportId={page.split('/')[1]}/>;
  const ship = session?.shipboard;
  const homePage = ship && ['', '#', '#ship'].includes(page);
  const inboxPage = session?.canManageVoyage && page==='#tasks';
  const voyagePage = page.startsWith('#voyage') || (ship && !replayPage && !centerPage && !homePage && !repairsPage && !readinessPage && !searchPage && !outboxPage && !stockPage && !dispatchPage && !incidentPage && !inboxPage && !hazardPage && page !== '#crew');
  const filtered = vessels.filter(v => (!harbor || v.homeHarbor === harbor) &&
    (v.vesselName + ' ' + v.registrationNumber).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <main>{session?.fleetManager ? <><Helm session={session}>
      {globeLink}{replayLink}{missionLink}{centerLink}
      <a href="#dashboard" aria-current={page==='#dashboard'?'page':undefined}>Fleet dashboard</a>
      <a href="#fleet" aria-current={!globePage && !replayPage && !missionPage && !centerPage && page!=='#dashboard' && !repairsPage && !readinessPage && !searchPage && !watchPage && !stockPage && !dispatchPage && !incidentPage?'page':undefined}>Fleet overview</a>
      <a href="#incidents" aria-current={incidentPage?'page':undefined}>Fleet incidents</a>{dispatchLink}{stockLink}{watchLink}{searchLink}{readinessLink}{repairsLink}</Helm>
      {globePage?globe:replayPage?replay:missionPage?mission:centerPage?center:repairsPage?repairsBoard:readinessPage?readinessBoard:searchPage?searchBoard:watchPage?watchBoard:stockPage?stockBoard:dispatchPage?dispatchBoard:incidentPage?incidentBoard:page==='#dashboard'?<ManagerDashboard/>:<ManagerOverview/>}</> : <>
      {session && <Helm session={session}>
        {!ship && <><a href="#fleet" aria-current={!globePage && !replayPage && !missionPage && !centerPage && !repairsPage && !readinessPage && !searchPage && !watchPage && !stockPage && !dispatchPage && !incidentPage && page !== '#follow-up' && page !== '#overdue' && page !== '#supplies' && page !== '#assistance' && page !== '#crew' && page !== '#map' && !hazardPage && !page.startsWith('#voyage') ? 'page' : undefined}>Fleet registry</a>
        <a href="#map" aria-current={page === '#map' ? 'page' : undefined}>Marine map</a></>}
        {ship && <a href="#ship" aria-current={homePage?'page':undefined}>{session.canManageVoyage?'Digital bridge':'Vessel home'}</a>}
        {globeLink}{replayLink}{missionLink}{(session.canManageVoyage||session.canRegister)&&centerLink}
        {session.canManageVoyage && <a href="#tasks" aria-current={inboxPage ? 'page' : undefined}>Action inbox</a>}
        {session.shipboard && <a href="#outbox" aria-current={outboxPage?'page':undefined}>Report outbox</a>}
        <a href="#voyage" aria-current={voyagePage ? 'page' : undefined}>Voyage log</a>
        <a href="#crew" aria-current={page === '#crew' ? 'page' : undefined}>Crew roster</a>
        {(session.canRegister || session.canManageVoyage) && searchLink}
        {(session.canRegister || session.canManageVoyage) && readinessLink}
        {(session.canRegister || session.canManageVoyage) && repairsLink}
        {session.canRegister && watchLink}
        {session.canRegister && <a href="#overdue" aria-current={page==='#overdue'?'page':undefined}>Overdue arrivals</a>}
        {session.canRegister && <a href="#supplies" aria-current={page==='#supplies'?'page':undefined}>Fleet supplies</a>}
        {session.canRegister && <a href="#assistance" aria-current={page==='#assistance'?'page':undefined}>Assistance inbox</a>}
        {session.canRegister && <a href="#follow-up" aria-current={page==='#follow-up'?'page':undefined}>Warning follow-up</a>}
        {(session.canManageVoyage || session.canRegister) && <a href="#incidents" aria-current={incidentPage?'page':undefined}>Fleet incidents</a>}
        {(session.canManageVoyage || session.canRegister) && <>{dispatchLink}{stockLink}</>}
        <a href="#hazards" aria-current={hazardPage ? 'page' : undefined}>Hazard reports</a>
      </Helm>}
      {globePage?globe:replayPage?replay:missionPage?mission:centerPage?center:homePage && session ? (ready&&vessels[0]?<ShipHome key={session.username+vessels[0].id} session={session} vessel={vessels[0]}/>:
        <section className="panel">{loadError|| (ready?'No vessel assigned.':'Loading vessel…')}
          {(ready||loadError)&&<button onClick={load}>Retry</button>}</section>) :
      repairsPage && (session?.canRegister || session?.canManageVoyage) ? repairsBoard : readinessPage && (session?.canRegister || session?.canManageVoyage) ? readinessBoard : searchPage && (session?.canRegister || session?.canManageVoyage) ? searchBoard : watchPage && session?.canRegister ? watchBoard : outboxPage ? <>{outboxError && <p role="alert">{outboxError}</p>}{profile && profile.username===session?.username?
        <ReportOutbox profile={profile}/>:<p>Preparing this account’s Outbox…</p>}</> : stockPage && (session?.canRegister || session?.canManageVoyage) ? stockBoard : dispatchPage && (session?.canRegister || session?.canManageVoyage) ? dispatchBoard : incidentPage && (session?.canRegister || session?.canManageVoyage) ? incidentBoard : inboxPage ? <CaptainInbox/> : session?.canRegister && page==='#follow-up' ? <WarningFollowUp/> : session?.canRegister && page==='#overdue' ? <OverdueArrivals session={session}/> : session?.canRegister && page==='#supplies' ? <FleetSupplies/> : session?.canRegister && page==='#assistance' ? <AssistanceInbox/> : session && hazardPage ? <Hazards session={session} deliveryId={(session.canRegister || session.canManageVoyage) && page.split('/')[2]==='delivery' ? page.split('/')[3] : undefined} reportId={hazardPage ? page.split('/')[1] : undefined}/> : page === '#crew' ? (ready && session ?
        <CrewRoster vessels={vessels} session={session}/> : <p>{loadError || 'Loading fleet…'}</p>) :
        voyagePage ? (ready && session ?
        <VoyageLog key={page} vessels={vessels} session={session} initialId={ship ? vessels[0]?.id : page.split('/')[1]} initialRequest={page.split('/')[4]==='request' ? page.split('/')[5] : undefined} initialTrip={page.split('/')[2]==='trip' ? page.split('/')[3] : undefined} returnReport={page.split('/')[2]==='trip' ? undefined : page.split('/')[2]}/> :
        <p>{loadError || 'Loading fleet…'}</p>) : page === '#map' && session?.canRegister ? <MarineMap session={session}/> : <>
      {ready&&session&&<FleetScene rows={vessels} selected={harbor}
        filter={port=>{setHarbor(port);setQuery('');document.getElementById('directory')?.scrollIntoView();}}
        register={session.canRegister?()=>{setFormError('');dialog.current?.showModal();}:undefined}/>}
      <section id="directory" className="panel"><div className="heading"><h2>Vessel directory</h2><span className="edition">Portfolio demo</span></div>
        <div className="filters"><label>Search vessels<input type="search" placeholder="Vessel name or registration" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <label>Home harbor<select value={harbor} onChange={e=>setHarbor(e.target.value)}><option value="">All harbors</option>{harbors.map(h=><option key={h.id}>{h.name}</option>)}</select></label></div>
        <div role="status">{notice}</div>
        {loadError ? <p role="alert">{loadError} <button onClick={load}>Retry</button></p> : !ready ? <p>Loading fleet…</p> :
          <><div className="scroll" tabIndex={0} aria-label="Vessel directory table"><table><thead><tr>{['Vessel name','Registration','Type','Home harbor','Status'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{filtered.map(v=><tr key={v.id}><th scope="row"><a href={'#voyage/'+v.id}>{v.vesselName}</a></th><td className="number">{v.registrationNumber}</td><td>{kinds[v.vesselType]}</td><td>{v.homeHarbor}</td><td><span className={'status '+v.status}>{v.status==='ACTIVE'?'Active':'Maintenance'}</span></td></tr>)}</tbody></table></div>
          {filtered.length===0 && <p>No vessels match this search.</p>}<footer>{filtered.length} of {vessels.length} vessels</footer></>}
      </section>
      </>}
    </>}</main>
    <dialog ref={dialog} aria-labelledby="formTitle" onCancel={e=>{if(busy)e.preventDefault();}}>
      <form onSubmit={register}><h2 id="formTitle">Register a vessel</h2><label>Vessel name<input name="vesselName" required maxLength={200} autoFocus/></label>
      <label>Registration number<input name="registrationNumber" required pattern="[A-Za-z0-9][A-Za-z0-9\x2D]{1,99}" title="2–100 letters, numbers or hyphens" placeholder="SL-FISH-001"/></label>
      <label>Vessel type<select name="vesselType">{Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Home harbor<select name="homeHarborId" required defaultValue=""><option disabled value="">Select harbor</option>{harbors.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
      {formError && <p role="alert">{formError}</p>}<div className="actions"><button type="button" disabled={busy} className="secondary" onClick={()=>dialog.current?.close()}>Cancel</button><button disabled={busy}>{busy?'Saving…':'Save vessel'}</button></div></form>
    </dialog>
  </>;
}
createRoot(document.getElementById('root')!).render(<Fleet/>);
