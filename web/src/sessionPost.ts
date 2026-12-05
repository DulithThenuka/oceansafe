import type {Session} from './main';

export async function sessionPost(url:string, session:Session, body:unknown, signal?:AbortSignal) {
  const response = await postWithSession(url,session,body,signal);
  if (response.ok && /^\/api\/v1\/maritime\/vessels\/[^/]+\/(?:checkins|voyages)(?:[/?]|$)/.test(url)) {
    window.dispatchEvent(new Event('voyage-updated'));
  }
  return response;
}

async function postWithSession(url:string, session:Session, body:unknown, signal?:AbortSignal) {
  const options = (account:Session):RequestInit => ({
    method:'POST',signal,
    headers:{'Content-Type':'application/json',[account.csrfHeader]:account.csrfToken},
    body:JSON.stringify(body)
  });
  const response = await fetch(url,options(session));
  if (response.status !== 403) return response;

  // Another tab can replace the login session. Only retry an explicitly rejected
  // request after verifying the same account still holds the same permissions.
  const current = await fetch('/api/v1/session',{cache:'no-store',signal});
  if (current.status === 401) return current;
  if (!current.ok) throw new Error('Could not verify your session. Reload this page.');
  const account:Session = await current.json();
  if (account.username !== session.username || account.canManageVoyage !== session.canManageVoyage ||
      account.canRegister !== session.canRegister || account.shipboard !== session.shipboard ||
      account.fleetManager !== session.fleetManager) {
    throw new Error('The signed-in account changed. Reload this page before continuing.');
  }
  const retry = await fetch(url,options(account));
  if (retry.status === 403) throw new Error('Access denied. Reload this page and check the signed-in account and vessel.');
  return retry;
}
