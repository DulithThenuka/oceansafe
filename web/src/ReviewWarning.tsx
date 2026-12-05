import {useRef, useState} from 'react';
import {RouteMatches} from './RouteMatches';
import type {Hazard} from './Hazards';

export function ReviewWarning({report,busy,review,issueRoute}:{report:Hazard;busy:boolean;issueRoute:(body:unknown)=>Promise<boolean>;
  review:(decision:'Issued'|'Dismissed',note:string,recipients:string[])=>Promise<boolean>}) {
  const [note,setNote]=useState('');
  const [selected,setSelected]=useState<string[]>([]);
  const valid=report.candidates.filter(c=>c.recent && c.miles!==null && c.miles<=25).map(c=>c.id);
  const [feedback,setFeedback]=useState('');
  const noteInput=useRef<HTMLInputElement>(null);
  // A refreshed position can make a previously selected vessel ineligible.
  const recipients=selected.filter(id=>valid.includes(id));
  function submit(decision:'Issued'|'Dismissed') {
    const message=note.trim();
    if (!message) {
      setFeedback('Enter a shore review note.');
      noteInput.current?.focus();
      return;
    }
    if (decision==='Issued' && selected.some(id=>!valid.includes(id))) {
      setSelected(recipients);
      setFeedback('Vessel eligibility changed. Review the updated selection before issuing.');
      return;
    }
    if (decision==='Issued' && !recipients.length) {
      setFeedback(valid.length ? 'Select at least one eligible vessel above.' :
        'No vessel is eligible. Check the receiving vessels and their latest voyage check-ins above.');
      return;
    }
    setFeedback('');
    if (decision==='Dismissed' && !window.confirm('Dismiss this report without sending warnings?')) return;
    void review(decision,message,decision==='Issued' ? recipients : []);
  }

  return <section aria-label="Shore review"><RouteMatches key={report.id} reportId={report.id} busy={busy} issue={issueRoute}/><fieldset disabled={busy}><legend>Receiving vessels</legend>
    <p>Select vessels within 25 nautical miles whose position was reported in the past six hours.</p>
    {!report.candidates.length && <p>No receiving captains configured for this report.</p>}
    {report.candidates.map(c=><div key={c.id}><label>
      <span><input style={{width:'auto'}} type="checkbox" checked={selected.includes(c.id)}
        disabled={!valid.includes(c.id) && !selected.includes(c.id)}
        onChange={e=>{setFeedback('');setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id));}}/> {c.name}</span></label>
      <p>{!c.fix?'Awaiting first check-in':!c.recent?'Position outside the six-hour window':c.miles!==null && c.miles>25?'Outside warning range':'Eligible'}
        {c.miles!==null && ' · '+c.miles.toFixed(2)+' NM'}{c.fix && ' · '+new Date(c.fix).toLocaleString()} · <a href={'#voyage/'+c.id+'/'+report.id}>Voyage log</a></p>
    </div>)}</fieldset>
    <label>Shore review note (required)<input ref={noteInput} required maxLength={500} value={note}
      onChange={e=>{setNote(e.target.value);setFeedback('');}}/></label>
    <p role="alert">{feedback}</p>
    <div className="actions"><button type="button" className="secondary" disabled={busy}
      onClick={()=>submit('Dismissed')}>Dismiss report</button>
      <button type="button" disabled={busy} onClick={()=>submit('Issued')}>
        Issue warning to selected vessels ({recipients.length})</button></div>
  </section>;
}
