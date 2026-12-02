export type Harbor = {id: string; name: string};
export type Vessel = {id: string; vesselName: string; registrationNumber: string; vesselType: string; homeHarbor: string; status: string};
export const kinds: Record<string, string> = {FISHING_BOAT: 'Fishing boat', RESEARCH: 'Research vessel', PATROL: 'Patrol vessel'};
export async function request<T>(resource: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/v1/maritime/' + resource, options);
  if (response.status === 401) {
    window.location.assign('/login');
    throw new Error('Sign in again to continue.');
  }
  if (response.status === 403) throw new Error('Request denied. Check your permissions or refresh your session.');
  if (response.status === 409) throw new Error('That registration number is already in the fleet. Check the number and try again.');
  if (response.status === 400) throw new Error('Check the vessel details and selected harbor.');
  if (!response.ok) throw new Error('The registry is unavailable. Please try again.');
  const body = await response.json();
  return body.data as T;
}
