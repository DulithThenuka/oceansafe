import {useEffect, useRef, useState} from 'react';
import {HazardMapLayer} from './HazardMapLayer';
import {EarthquakeLayer} from './EarthquakeLayer';
import {FleetPositions} from './FleetPositions';
import * as L from 'leaflet';
import type {Feature, FeatureCollection, Polygon} from 'geojson';
import 'leaflet/dist/leaflet.css';
import {Activity,Compass,Contrast,Focus,Layers,Maximize2,Minimize2,PanelRightClose,PanelRightOpen,Ship,TriangleAlert} from 'lucide-react';
import './command.css';
import './intelligence.css';
import {overviewCoast} from './OverviewCoast';
const tabs=[['Fleet',Ship],['Hazards',TriangleAlert],['Quakes',Activity],['Zones',Layers]] as const;
type Tab=typeof tabs[number][0];

type Properties = {name: string; description: string; source: string};
type Zone = Feature<Polygon, Properties>;
type Zones = FeatureCollection<Polygon, Properties>;

import type {Session} from './main';

export function MarineMap({session}:{session:Session}) {
  const root=useRef<HTMLElement>(null);
  const [ready,start]=useState(false);
  const [panel,show]=useState(true);
  const [tab,setTab]=useState<Tab>('Fleet');
  const beforeFull=useRef(true);
  const [full,expand]=useState(false);
  const [dark,shade]=useState(true);
  const [drawZones,draw]=useState(true);
  const [centre,locate]=useState('');
  const [reportError,trackError]=useState(false);
  const [counts,count]=useState({total:0,reported:0,recent:0,loaded:false,failed:false});
  function open(next:Tab){setTab(next);show(true);}
  const canvas = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [zones, setZones] = useState<Zones | null>(null);
  const [selected, setSelected] = useState<Zone | null>(null);
  const [error, setError] = useState('');
  const [tilesMissing, setTilesMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setError('');
      try {
        const response = await fetch('/api/v1/gis/zones', {signal: abort.signal});
        if (response.status === 401) { window.location.assign('/login'); return; }
        if (!response.ok) throw new Error();
        const data: Zones = await response.json();
        if (!abort.signal.aborted) setZones(data);
      } catch {
        if (!abort.signal.aborted) setError('Zone data could not be loaded.');
      }
    }
    void load();
    return () => abort.abort();
  }, [attempt]);

  useEffect(() => {
    if (!canvas.current) return;
    const view=L.map(canvas.current,{zoomControl:false,minZoom:0,maxZoom:19,zoomSnap:0.25,zoomAnimation:false,worldCopyJump:false}).setView([7.82,80.75],7);
    view.createPane('mcLand').style.zIndex='240';
    map.current=view;
    L.control.zoom({position:'bottomleft'}).addTo(view);
    L.control.scale({imperial:false,position:'bottomleft'}).addTo(view);
    const update=()=>{
      const c=view.getCenter().wrap();
      locate(c.lat.toFixed(4)+'°, '+c.lng.toFixed(4)+'°');
    };
    view.on('moveend',update);
    update();
    const resize=new ResizeObserver(()=>view.invalidateSize({animate:false,pan:true}));
    resize.observe(canvas.current);
    start(true);
    return ()=>{resize.disconnect();view.remove();map.current=null;};
  }, []);

  const [tiles,retry]=useState(0);
  useEffect(()=>{
    if(!map.current)return;
    setTilesMissing(false);
    if(dark)return overviewCoast(map.current,()=>setTilesMissing(true));
    const base=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    }).on('tileerror',()=>setTilesMissing(true)).addTo(map.current);
    return ()=>{base.remove();};
  },[tiles,dark]);
  useEffect(()=>{
    function exit(e:KeyboardEvent){if(full&&e.key==='Escape'){expand(false);show(beforeFull.current);}}
    window.addEventListener('keydown',exit);
    return ()=>window.removeEventListener('keydown',exit);
  },[full]);
  useEffect(()=>{
    root.current?.querySelector('.mcBody')?.scrollTo(0,0);
    map.current?.closePopup();
  },[tab]);

  useEffect(() => {
    if (!drawZones || !zones || !map.current) return;
    const layer = L.geoJSON<Properties>(zones, {
      style: feature => ({
        color: '#ef9e43', weight: feature?.id === selected?.id ? 4 : 2,
        fillColor: '#f8a846', fillOpacity: 0.23
      }),
      onEachFeature: (feature, polygon) => polygon.on('click', () => {setSelected(feature as Zone);open('Zones');})
    }).addTo(map.current);
    return () => { layer.remove(); };
  }, [zones, selected,drawZones]);

  function focusZone(zone: Zone) {
    draw(true);setSelected(zone);
    map.current?.fitBounds(L.geoJSON(zone).getBounds(), {padding:[30,30], maxZoom:11});
  }

  return <section ref={root} aria-label="Marine map" className={'scene mc'+(panel?'':' mcHidden')+(full?' mcFull':'')+(dark?' mcNight':'')}>
    <div className="mcView">
      <div ref={canvas} className="mcCanvas" aria-label="Reported vessel positions, hazards and demonstration zones"/>
      <div className="mcTop">
        <div className="mcTitle"><h1>Marine intelligence</h1>
          <span>{counts.loaded?counts.reported+' of '+counts.total+' positioned · '+counts.recent+' within 6h':'Fleet check-ins'}</span>
        </div>
        <div className="mcTools">
          <button title="Sri Lanka" aria-label="Center on Sri Lanka" onClick={()=>map.current?.fitBounds([[5.8,79.35],[9.95,82.15]],{paddingTopLeft:[25,68],paddingBottomRight:[25,50],maxZoom:9})}><Compass/></button>
          <button title="Fit visible vessels" aria-label="Fit visible vessels" onClick={()=>map.current?.fire('fitfleet')}><Focus/></button>
          <button title={dark?'Switch to OpenStreetMap':'Switch to regional coast'} aria-label="Regional coast" aria-pressed={dark} onClick={()=>shade(!dark)}><Contrast/></button>
          <button title={full?'Exit full screen':'Full screen'} aria-label={full?'Exit full screen':'Full screen'} onClick={()=>{if(!full){beforeFull.current=panel;show(false);}else show(beforeFull.current);expand(!full);}}>{full?<Minimize2/>:<Maximize2/>}</button>
          <button title={panel?'Hide panel':'Show panel'} aria-label={panel?'Hide panel':'Show panel'} aria-expanded={panel} onClick={()=>show(!panel)}>{panel?<PanelRightClose/>:<PanelRightOpen/>}</button>
        </div>
      </div>
      <div className="mcWarnings">
        {tilesMissing&&<div role="alert">{dark?'Coastline unavailable':'Map tiles unavailable'} <button onClick={()=>retry(n=>n+1)}>Retry</button></div>}
        {counts.failed&&<div role="alert">Position refresh failed. Reports may be outdated.</div>}
        {reportError&&<button onClick={()=>open('Hazards')}>Hazard refresh failed</button>}
        {error&&<button onClick={()=>open('Zones')}>Zone data unavailable</button>}
      </div>
      {dark&&<button className="mcSource" onClick={()=>shade(false)} title="Switch to OpenStreetMap">Natural Earth · Simplified coast</button>}
      <div className="mcCross" aria-hidden="true"/>
      <div className="mcCoordinates">Center &nbsp; {centre}</div>
      <div className="mcKey"><span>Within 6h</span><span>Older</span><span>Hazard</span></div>
    </div>
    <aside className="mcPanel" hidden={!panel}>
      <nav aria-label="Map panels">{tabs.map(([label,Icon])=><button key={label} aria-pressed={tab===label} onClick={()=>open(label)}><Icon/>{label}</button>)}</nav>
      <div className="mcBody">
        {ready&&<>
          <div hidden={tab!=='Fleet'}><FleetPositions viewing={tab==='Fleet'} map={map} onCounts={count} onOpen={()=>open('Fleet')}/></div>
          <div hidden={tab!=='Hazards'}><HazardMapLayer map={map} onError={trackError}/></div>
          <div hidden={tab!=='Quakes'}><EarthquakeLayer map={map} session={session} onOpen={()=>open('Quakes')}/></div>
        </>}
        <div hidden={tab!=='Zones'}>
          <label className="mcCheck"><input type="checkbox" checked={drawZones} onChange={e=>draw(e.target.checked)}/> Show zone boundaries</label>
    <h2>Demonstration hazard zones</h2>
    {error ? <p role="alert">{error} <button onClick={()=>setAttempt(n=>n+1)}>Retry</button></p> :
      !zones ? <p>Loading zones…</p> : zones.features.length === 0 ? <p>No zones recorded.</p> :
      <div className="zoneList">{zones.features.map(z=><button key={z.id} aria-pressed={selected?.id===z.id} onClick={()=>focusZone(z)}>{z.properties.name}</button>)}</div>}
    {selected && <article className="zoneInfo" aria-live="polite"><h3>{selected.properties.name}</h3>
      <p>{selected.properties.description}</p><p>Source · {selected.properties.source}</p>
      <details><summary>Boundary coordinates (WGS84)</summary><ol>{selected.geometry.coordinates[0].slice(0,-1).map(([lon,lat],i)=><li key={i}>{lat.toFixed(3)}° latitude, {lon.toFixed(3)}° longitude</li>)}</ol></details>
    </article>}
        </div>
      </div>
      <footer>Check-in data · Training use only</footer>
    </aside>
  </section>;
}
