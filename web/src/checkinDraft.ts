export function blankCheckin() {
  return {id:crypto.randomUUID(),observedAt:'',latitude:'',longitude:'',peopleOnBoard:'',
    foodPortions:'',medicalStores:'',logEntry:''};
}
type Draft=ReturnType<typeof blankCheckin>;

export function checkinDraftKey(account:string,vessel:string,voyage?:string) {
  return 'oceansafe:checkin:'+JSON.stringify([account,vessel,voyage ?? null]);
}

export function loadCheckin(key:string) {
  const blank=blankCheckin();
  try {
    const snapshot=localStorage.getItem(key);
    const data=snapshot && JSON.parse(snapshot);
    if(data && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.id)
      && Object.keys(blank).every(k=>typeof data[k]==='string')) {
      const draft={...blank};
      for(const k of Object.keys(blank) as (keyof Draft)[]) Object.assign(draft,{[k]:data[k]});
      return {draft,snapshot};
    }
  } catch { /* The online form also works without browser storage. */ }
  return {draft:blank,snapshot:null};
}

export function clearCheckin(key:string,snapshot:string|null) {
  if(snapshot!==null && localStorage.getItem(key)===snapshot) localStorage.removeItem(key);
}
