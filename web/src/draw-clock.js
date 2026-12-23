import { useEffect, useState, useSyncExternalStore } from 'react';

// The live Balls49 draw clock, asked for once however many places show it.
const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const CLOCK_API = import.meta.env.VITE_CLOCK_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-clock');
const FRESH = 15000;
let clock = null, poll = null, controller = null;   // clock: { drawId, receivedAt, deadline }
const listeners = new Set();
const publish = next => { if (next !== clock) { clock = next; listeners.forEach(l => l()); } };

async function refresh() {
  const mine = controller = new AbortController();
  const timeout = setTimeout(() => mine.abort(), 8000);
  try {
    const response = await fetch(CLOCK_API, { cache: 'no-store', signal: mine.signal });
    if (!response.ok) throw new Error('Clock unavailable');
    const body = await response.json(), drawId = Number(body.drawId);
    if (!Number.isFinite(Number(body.timeLeftSeconds)) || !drawId) throw new Error('Invalid clock');
    const receivedAt = Date.now(), age = Math.max(0, Number(body.ageMs) || 0);
    if (mine === controller && !(clock?.drawId > drawId)) publish({ drawId, receivedAt, deadline: receivedAt - age + Number(body.timeLeftSeconds) * 1000 });
  } catch {
    if (mine === controller && clock && Date.now() - clock.receivedAt >= FRESH) publish(null);
  } finally {
    clearTimeout(timeout);
    if (mine === controller && listeners.size) poll = setTimeout(refresh, 2500);
  }
}
function subscribe(listener) {
  listeners.add(listener);
  if (listeners.size === 1) refresh();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { clearTimeout(poll); const old = controller; controller = null; old?.abort(); }
  };
}
export const useDrawClock = () => useSyncExternalStore(subscribe, () => clock);
// Only the number of the draw that is open now, so a page changes once for each draw.
export const useOpenDraw = () => useSyncExternalStore(subscribe, () => clock?.drawId || 0);

// The clock with its seconds left, counted down twice a second.
export function useCountdown() {
  const current = useDrawClock(), [now, setNow] = useState(Date.now());
  useEffect(() => { const tick = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(tick); }, []);
  const seconds = current ? Math.max(0, Math.ceil((current.deadline - now) / 1000)) : null;
  return { drawId: current?.drawId || 0, seconds, live: !!current && now - current.receivedAt < FRESH,
    text: seconds === null ? '--:--' : `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` };
}
