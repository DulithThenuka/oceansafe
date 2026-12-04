import {useEffect, useRef, useState} from 'react';
import {HazardMapLayer} from './HazardMapLayer';
import {EarthquakeLayer} from './EarthquakeLayer';
import {FleetPositions} from './FleetPositions';
import * as L from 'leaflet';
import type {Feature, FeatureCollection, Polygon} from 'geojson';
import 'leaflet/dist/leaflet.css';

type Properties = {name: string; description: string; source: string};
type Zone = Feature<Polygon, Properties>;
type Zones = FeatureCollection<Polygon, Properties>;

import type {Session} from './main';

export function MarineMap({session}:{session:Session}) {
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
    const view = L.map(canvas.current).setView([6.05, 80.22], 9);
    map.current = view;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    }).on('tileerror', () => setTilesMissing(true)).addTo(view);
    L.control.scale({imperial:false}).addTo(view);
    return () => { view.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!zones || !map.current) return;
    const layer = L.geoJSON<Properties>(zones, {
      style: feature => ({
        color: '#873900', weight: feature?.id === selected?.id ? 4 : 2,
        fillColor: '#f8a846', fillOpacity: 0.48
      }),
      onEachFeature: (feature, polygon) => polygon.on('click', () => setSelected(feature as Zone))
    }).addTo(map.current);
    return () => { layer.remove(); };
  }, [zones, selected]);

  function focusZone(zone: Zone) {
    setSelected(zone);
    map.current?.fitBounds(L.geoJSON(zone).getBounds(), {padding:[30,30], maxZoom:11});
  }

  return <section className="panel mapPanel">
    <h1>Marine map</h1><p>View vessel positions, crew-reported hazards and demonstration zones.</p>
    <div ref={canvas} className="mapCanvas" aria-label="Fleet positions, crew-reported hazards and demonstration zones"/>
    {tilesMissing && <p role="status">Some background tiles are unavailable. The zone boundary and coordinates come from OceanSafe.</p>}
    <EarthquakeLayer map={map} session={session}/>
    <HazardMapLayer map={map}/>
    <FleetPositions map={map}/>
    <h2>Demonstration hazard zones</h2>
    {error ? <p role="alert">{error} <button onClick={()=>setAttempt(n=>n+1)}>Retry</button></p> :
      !zones ? <p>Loading zones…</p> : zones.features.length === 0 ? <p>No zones recorded.</p> :
      <div className="zoneList">{zones.features.map(z=><button key={z.id} aria-pressed={selected?.id===z.id} onClick={()=>focusZone(z)}>{z.properties.name}</button>)}</div>}
    {selected && <article className="zoneInfo" aria-live="polite"><h3>{selected.properties.name}</h3>
      <p>{selected.properties.description}</p><p>Source · {selected.properties.source}</p>
      <details><summary>Boundary coordinates (WGS84)</summary><ol>{selected.geometry.coordinates[0].slice(0,-1).map(([lon,lat],i)=><li key={i}>{lat.toFixed(3)}° latitude, {lon.toFixed(3)}° longitude</li>)}</ol></details>
    </article>}
  </section>;
}
