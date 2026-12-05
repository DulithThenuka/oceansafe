import type {Vessel} from './api';

type Entry = {id:string; observedAt:string; latitude:number; longitude:number; peopleOnBoard:number;
  foodPortions:number; medicalStores:string; logEntry:string};
export type Logged = {entry:Entry; receivedAt:string; recordedBy:string; voyageId:string|null; signedCrewCount:number};

function csvCell(value:string|number) {
  if (typeof value === 'number') return String(value);
  const text = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value) ? "'"+value : value;
  return '"'+text.replaceAll('"','""')+'"';
}

export function downloadVoyageLog(vessel:Vessel, voyageId:string|undefined, rows:Logged[]) {
  const header = ['Vessel','Registration','Voyage ID','Check-in ID','Observed (UTC)','Received (UTC)',
    'Latitude','Longitude','People aboard','Food portions','Medical supplies','Log entry','Recorded by','Signed crew at observation'];
  const records = rows.map(({entry,receivedAt,recordedBy,signedCrewCount})=>[
    vessel.vesselName,vessel.registrationNumber,voyageId ?? '',entry.id,
    new Date(entry.observedAt).toISOString(),new Date(receivedAt).toISOString(),
    entry.latitude,entry.longitude,entry.peopleOnBoard,entry.foodPortions,entry.medicalStores,entry.logEntry,recordedBy,signedCrewCount
  ]);
  const registration = vessel.registrationNumber.replace(/[^a-zA-Z0-9_-]/g,'_');
  downloadCsv('OceanSafe-'+registration+'-'+(voyageId ?? 'outside-voyages')+'-checkins.csv',header,records);
}

export function downloadCsv(filename:string,header:string[],records:(string|number)[][]) {
  const csv = [header,...records].map(record=>record.map(csvCell).join(',')).join('\r\n')+'\r\n';
  const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try { link.click(); }
  finally { link.remove(); window.setTimeout(()=>URL.revokeObjectURL(url),1000); }
}
