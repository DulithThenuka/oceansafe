import {useEffect,useState} from 'react';

import {RouteEditor,type Waypoint} from './RouteEditor';

type Fields = {
  origin:string; destination:string; departedAt:string; expectedAt:string;
  openingFood:string; openingMedicine:string;
};
type Submission = Omit<Fields,'openingFood'> & {openingFood:number;waypoints:Waypoint[]};
type Props = {homePort:string; crewCount:number; lastArrival:string|null; busy:boolean;
  message:string; start:(payload:Submission)=>Promise<boolean>};

function check(fields:Fields,lastArrival:string|null) {
  const departure=Date.parse(fields.departedAt);
  const arrival=Date.parse(fields.expectedAt);
  const food=Number(fields.openingFood);
  return {
    origin:fields.origin.trim() ? '' : 'Enter the departure port.',
    destination:fields.destination.trim() ? '' : 'Enter the destination port.',
    departedAt:!Number.isFinite(departure) ? 'Enter the actual departure date and time.'
      : departure>Date.now() ? 'Actual departure must be now or in the past.'
      : lastArrival && departure<Date.parse(lastArrival) ? 'Choose a departure at or after the previous arrival ('+new Date(lastArrival).toLocaleString()+').'
      : '',
    expectedAt:!Number.isFinite(arrival) ? 'Enter the expected arrival date and time.'
      : arrival<=departure ? 'Expected arrival must be after departure.' : '',
    openingFood:!fields.openingFood.trim() ? 'Enter the starting food portions.'
      : !Number.isInteger(food) || food<0 || food>2147483647 ? 'Enter a whole number from 0 to 2147483647.' : '',
    openingMedicine:fields.openingMedicine.trim() ? '' : 'Describe the starting medical supplies and quantities.'
  };
}

export function DepartureCheck({homePort,crewCount,lastArrival,busy,message,start}:Props) {
  const [fields,setFields]=useState<Fields>({origin:homePort,destination:'',departedAt:'',expectedAt:'',openingFood:'',openingMedicine:''});
  const [waypoints,setWaypoints]=useState<Waypoint[]>([]);
  const [saved,setSaved]=useState(false);
  const [,updateClock]=useState(0);
  useEffect(()=>{
    const delay=Date.parse(fields.departedAt)-Date.now();
    if(delay>0 && delay<2147483647){
      const timer=setTimeout(()=>updateClock(n=>n+1),delay+1);
      return ()=>clearTimeout(timer);
    }
  },[fields.departedAt]);
  const issues=check(fields,lastArrival);
  function input(name:keyof Fields) {
    return {name,required:true,value:fields[name],'aria-invalid':Boolean(issues[name]),
      'aria-describedby':'departure-'+name,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>
        setFields({...fields,[name]:e.target.value})};
  }
  function hint(name:keyof Fields) {
    return <small id={'departure-'+name}>{issues[name] || 'Ready'}</small>;
  }
  const remaining=Object.values(issues).filter(Boolean).length;
  return <form className="checkin" noValidate onSubmit={async e=>{
    e.preventDefault();
    if(busy || saved || waypoints.length===1)return;
    const first=Object.entries(check(fields,lastArrival)).find(([,issue])=>issue);
    if(first){
      const control=e.currentTarget.elements.namedItem(first[0]);
      if(control instanceof HTMLElement)control.focus();
      return;
    }
    if(await start({...fields,waypoints,departedAt:new Date(fields.departedAt).toISOString(),
      expectedAt:new Date(fields.expectedAt).toISOString(),openingFood:Number(fields.openingFood)}))setSaved(true);
  }}>
    <p><a href="#readiness">Prepare voyage for shore review</a></p>
    <h3>Pre-departure check</h3><p>Currently signed-on crew: {crewCount}</p>
    <label>Departure port<input {...input('origin')} maxLength={120}/></label>{hint('origin')}
    <label>Destination<input {...input('destination')} maxLength={120}/></label>{hint('destination')}
    <label>Actual departure (local time)<input {...input('departedAt')} type="datetime-local"/></label>{hint('departedAt')}
    <label>Expected arrival (local time)<input {...input('expectedAt')} type="datetime-local"/></label>{hint('expectedAt')}
    <label>Starting food portions<input {...input('openingFood')} type="number" min="0" step="1"/></label>{hint('openingFood')}
    <label>Starting medical supplies and quantities<textarea {...input('openingMedicine')} maxLength={500}/></label>{hint('openingMedicine')}
    <p role="status">{remaining ? remaining+' of 6 fields need attention.' : 'All 6 fields are ready.'}</p>
    <RouteEditor points={waypoints} change={setWaypoints} disabled={busy || saved}/>
    <button disabled={busy || saved || waypoints.length===1}>{busy?'Saving…':'Start voyage'}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
