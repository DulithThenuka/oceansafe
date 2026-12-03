import {useState} from 'react';
import type {Hazard} from './Hazards';

export function ReviewWarning({report,busy,review}:{report:Hazard;busy:boolean;
  review:(decision:'Issued'|'Dismissed',note:string,recipients:string[])=>Promise<boolean>}) {
  const [note,setNote]=useState('');
  const [selected,setSelected]=useState<string[]>([]);
  const valid=report.candidates.filter(c=>c.recent && c.miles!==null && c.miles<=25).map(c=>c.id);
  const ready=selected.length>0 && selected.every(id=>valid.includes(id));

  return <section aria-label="Shore review"><fieldset disabled={busy}><legend>Receiving vessels</legend>
    <p>Select vessels within 25 nautical miles whose position was reported in the past six hours.</p>
    {!report.candidates.length && <p>No receiving captains configured for this report.</p>}
    {report.candidates.map(c=><div key={c.id}><label>
      <span><input style={{width:'auto'}} type="checkbox" checked={selected.includes(c.id)}
        disabled={!valid.includes(c.id) && !selected.includes(c.id)}
        onChange={e=>setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/> {c.name}</span></label>
      <p>{!c.fix?'Awaiting first check-in':!c.recent?'Position outside the six-hour window':c.miles!==null && c.miles>25?'Outside warning range':'Eligible'}
        {c.miles!==null && ' · '+c.miles.toFixed(2)+' NM'}{c.fix && ' · '+new Date(c.fix).toLocaleString()} · <a href={'#voyage/'+c.id+'/'+report.id}>Voyage log</a></p>
    </div>)}</fieldset>
    <label>Shore review note<input required maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <div className="actions"><button type="button" className="secondary" disabled={busy || !note.trim()}
      onClick={()=>{if(window.confirm('Dismiss this report without sending warnings?'))void review('Dismissed',note.trim(),[]);}}>Dismiss report</button>
      <button type="button" disabled={busy || !note.trim() || !ready}
        onClick={()=>void review('Issued',note.trim(),selected)}>Issue warning to selected vessels ({selected.length})</button></div>
  </section>;
}
