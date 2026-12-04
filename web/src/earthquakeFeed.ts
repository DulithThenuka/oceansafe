export const earthquakeFeed='https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson';

export type Earthquake = {
  id:string; place:string; magnitude:number; time:number; latitude:number; longitude:number;
  depth:number|null; source:string;
};

const validTime=(value:unknown):value is number =>
  typeof value==='number' && Number.isFinite(new Date(value).getTime());

export function parseEarthquakes(raw:unknown) {
  if(!raw || typeof raw!=='object' || !('type' in raw) || raw.type!=='FeatureCollection' ||
     !('features' in raw) || !Array.isArray(raw.features)) throw new Error('Invalid USGS feed');
  const events=new Map<string,Earthquake>();
  let skipped=0;
  for(const feature of raw.features) {
    const properties=feature?.properties;
    if(properties?.type && properties.type!=='earthquake') continue;
    const coords=feature?.geometry?.coordinates;
    if(typeof feature?.id!=='string' || !feature.id || feature.geometry?.type!=='Point' ||
       !Array.isArray(coords) || !Number.isFinite(coords[0]) || Math.abs(coords[0])>180 ||
       !Number.isFinite(coords[1]) || Math.abs(coords[1])>90 || !validTime(properties?.time) ||
       !Number.isFinite(properties.mag)) { skipped++; continue; }
    const source='https://earthquake.usgs.gov/earthquakes/eventpage/'+encodeURIComponent(feature.id);
    events.set(feature.id,{id:feature.id,place:typeof properties.place==='string' && properties.place.trim()
      ? properties.place : 'Location unnamed',magnitude:properties.mag,time:properties.time,
      longitude:coords[0],latitude:coords[1],depth:Number.isFinite(coords[2])?coords[2]:null,source});
  }
  const metadata='metadata' in raw ? raw.metadata : null;
  const generated=metadata && typeof metadata==='object' && 'generated' in metadata && validTime(metadata.generated)
    ? metadata.generated : null;
  return {events:[...events.values()].sort((a,b)=>b.time-a.time),generated,skipped};
}
