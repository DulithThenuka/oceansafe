import {useRef, useState} from 'react';

export type WarningAction = {
  id:string; description:string; assignedBy:string; completedBy:string|null; completedAt:string|null;
};
type Props = {
  reportId:string; actions:WarningAction[]; acknowledged:boolean; officer:boolean;
  captain:boolean; busy:boolean;
  post:(path:string, body:unknown, message:string)=>Promise<boolean>;
};

export function WarningChecklist({reportId,actions,acknowledged,officer,captain,busy,post}:Props) {
  const [description,setDescription]=useState('');
  const requestId=useRef(crypto.randomUUID());
  const remaining=actions.filter(action=>!action.completedAt).length;
  const path='/'+reportId+'/actions';
  return <section className="warningChecklist">
    <h4>Follow-up checklist</h4>
    {actions.length===0 ? <p>No actions assigned.</p> :
      <p><strong>{remaining===0?'All assigned actions complete':remaining+' of '+actions.length+' actions open'}</strong></p>}
    {actions.length>0 && <ul>{actions.map(action=><li key={action.id}>
      <strong>{action.description}</strong>
      {action.completedAt ? <span> · Completed by {action.completedBy} on {new Date(action.completedAt).toLocaleString()}</span> :
        <span> · Open · Assigned by {action.assignedBy}</span>}
      {captain && acknowledged && !action.completedAt && <button className="secondary" disabled={busy}
        onClick={()=>void post(path+'/'+action.id+'/complete',{},'Action marked complete.')}
        aria-label={'Mark complete: '+action.description}>Mark complete</button>}
    </li>)}</ul>}
    {captain && remaining>0 && !acknowledged && <p>Acknowledge the warning to start completing its actions.</p>}
    {officer && <form onSubmit={async event=>{
      event.preventDefault();
      if(await post(path,{id:requestId.current,description:description.trim()},'Action assigned to the receiving captain.')){
        requestId.current=crypto.randomUUID();setDescription('');
      }
    }}>
      <label>Action for the receiving captain<input required maxLength={300} value={description} disabled={busy}
        onChange={event=>setDescription(event.target.value)}/></label>
      <button disabled={busy || !description.trim()}>Assign action</button>
    </form>}
  </section>;
}
