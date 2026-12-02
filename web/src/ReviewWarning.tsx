import {useState} from 'react';
import type {Hazard} from './Hazards';

export function ReviewWarning({report,busy,review}:{report:Hazard;busy:boolean;
  review:(decision:'Issued'|'Dismissed',note:string)=>Promise<boolean>}) {
  const [note,setNote]=useState('');
  const vessel=report.review_vessel;
  const eligible=Boolean(vessel && report.fix_at && report.miles!==null && report.miles<=25);
  let position='';
  if(!vessel)position='No receiving vessel is assigned for this report.';
  else if(!report.latest_fix_at)position=vessel+' has no recorded check-in. Ask its captain to submit a voyage check-in so shore can check warning range.';
  else if(!report.fix_at || report.miles===null)position=vessel+' last reported at '+new Date(report.latest_fix_at).toLocaleString()+'. A position observed within the past 6 hours is required.';
  else {
    const distance=new Intl.NumberFormat(undefined,{maximumFractionDigits:3}).format(report.miles);
    position=vessel+' is '+distance+' NM from this report, '+(eligible?'within':'outside')+' the 25 NM warning range. Position observed at '+new Date(report.fix_at).toLocaleString()+'.';
  }
  return <section aria-label="Shore review">
    <p>{position}</p>
    {report.review_vessel_id && <p><a href={'#voyage/'+report.review_vessel_id+'/'+report.id}>
      Open {vessel} voyage log</a></p>}
    <label>Shore review note<input required maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
    {!note.trim() && <p>Enter a review note to record your decision.</p>}
    <div className="actions">
      <button type="button" className="secondary" disabled={busy || !note.trim()} onClick={()=>{
        if(window.confirm('Dismiss this report without issuing a vessel warning?'))void review('Dismissed',note.trim());
      }}>Dismiss report</button>
      <button type="button" disabled={busy || !eligible || !note.trim()} onClick={()=>void review('Issued',note.trim())}>Issue vessel warning</button>
    </div>
  </section>;
}
