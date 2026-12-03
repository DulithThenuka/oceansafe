import type {LatLngTuple} from 'leaflet';

type Fix = {entry:{latitude:number;longitude:number}};

// The check-in API returns newest first. Unwrap longitude across the date line.
export function trackPoints(rows:Fix[]):LatLngTuple[] {
  const points:LatLngTuple[] = [];
  for (const {entry} of [...rows].reverse()) {
    let longitude=entry.longitude;
    const previous=points.at(-1);
    if(previous) longitude+=360*Math.round((previous[1]-longitude)/360);
    points.push([entry.latitude,longitude]);
  }
  return points;
}
