type Props = {
  departed:string;
  arrived:string;
  eta:string;
  revisions:{version:number;previous_eta:string}[];
};

export function duration(milliseconds:number) {
  const minutes=Math.floor(milliseconds/60000);
  if(milliseconds===0) return '0 min';
  if(minutes===0) return 'less than 1 min';
  if(minutes<60) return minutes+' min';
  const remainder=minutes%60;
  return Math.floor(minutes/60)+' h'+(remainder?' '+remainder+' min':'');
}

export function comparison(arrival:number,eta:string) {
  const difference=arrival-Date.parse(eta);
  if(difference===0) return 'On time';
  return duration(Math.abs(difference))+(difference>0?' late':' early');
}

export function ArrivalSummary({departed,arrived,eta,revisions}:Props) {
  const arrival=Date.parse(arrived);
  const original=revisions.find(r=>r.version===1)?.previous_eta;
  const estimates=original ? [['Original ETA',original],['Final ETA',eta]] : [['Scheduled ETA',eta]];
  return <section><h4>Arrival summary</h4>
    <p>Arrived {new Date(arrival).toLocaleString()} · Voyage duration {duration(arrival-Date.parse(departed))}</p>
    <div className="scroll"><table aria-label="Arrival compared with ETA"><thead>
      <tr><th>Estimate</th><th>Expected arrival (local time)</th><th>Actual arrival vs. ETA</th></tr>
    </thead><tbody>{estimates.map(([label,time])=><tr key={label}>
      <th scope="row">{label}</th><td>{new Date(time).toLocaleString()}</td><td>{comparison(arrival,time)}</td>
    </tr>)}</tbody></table></div>
  </section>;
}
