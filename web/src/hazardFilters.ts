import type {Hazard} from './Hazards';

export type HazardFilter='Current'|'Pending'|'Issued'|'Dismissed'|'Closed'|'All'|'Unacknowledged';

export function matchesStatus(report:Hazard,filter:HazardFilter) {
  if(filter==='All') return true;
  if(report.closed_at || filter==='Closed') return Boolean(report.closed_at) && filter==='Closed';
  if(filter==='Current') return report.decision!=='Dismissed';
  if(filter==='Pending') return report.decision===null;
  if(filter==='Unacknowledged') return report.decision==='Issued' && report.deliveries.some(d=>!d.acknowledged);
  return report.decision===filter;
}

export function matchesSearch(report:Hazard,term:string) {
  if(!term) return true;
  return [report.source,report.details,report.review_note,report.outcome,...report.deliveries.map(d=>d.name)]
    .some(value=>value?.toLowerCase().includes(term));
}
