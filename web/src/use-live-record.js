import { useEffect, useRef, useState } from 'react';
import { apiRequest } from './auth.js';

const drawOf = body => body?.latest?.drawId;

// Asks a public record every few seconds while the page is open, so each draw shows soon after it finishes.
// before: the record as it was before a new draw, for a few seconds after it changes.
export function useLiveRecord(url) {
  const [data, setData] = useState(null), [failed, setFailed] = useState(false);
  const [before, setBefore] = useState(null), last = useRef(null);
  useEffect(() => {
    let stopped = false, request, timer, calm;
    async function load() {
      window.clearTimeout(timer);
      request?.abort();
      if (document.hidden || stopped) return;
      const mine = request = new AbortController();
      // A request that hangs is given up, so it can never stop the counting.
      const late = window.setTimeout(() => mine.abort(), 8000);
      try {
        const response = await fetch(url, { cache: 'no-store', signal: mine.signal });
        if (!response.ok) throw new Error('unavailable');
        const body = await response.json();
        if (stopped || mine !== request) return;
        if (last.current && drawOf(body) !== drawOf(last.current)) {
          setBefore(last.current);
          window.clearTimeout(calm);
          calm = window.setTimeout(() => setBefore(null), 7000);
        }
        last.current = body;
        setData(body); setFailed(false);
      } catch { if (stopped || mine !== request) return; setFailed(true); } finally { window.clearTimeout(late); }
      timer = window.setTimeout(load, 4000);
    }
    load();
    document.addEventListener('visibilitychange', load);
    return () => { stopped = true; request?.abort(); window.clearTimeout(timer); window.clearTimeout(calm); document.removeEventListener('visibilitychange', load); };
  }, [url]);
  return { data, failed, before };
}

// The practice picks for the draw after `latest`, for members with this market in their plan: [the pick, BetZero's second one].
export function usePracticePicks(market, member, latest) {
  const [picks, setPicks] = useState([]);
  useEffect(() => {
    if (!member || !latest) return undefined;
    let active = true, timer;
    // The bot sends its pick a few seconds after the draw, so ask again until it is there.
    async function load() {
      let found = [null];
      try { const body = document.hidden ? {} : await apiRequest(`/account/analysis?market=${market}`); found = body.repeatPick === undefined ? [body.practicePick] : [body.practicePick, body.repeatPick]; } catch { /* asked again below */ }
      if (!active) return;
      if (found.some(Boolean)) setPicks(found);
      if (!found.every(p => Number(p?.drawId) > Number(latest))) timer = window.setTimeout(load, 3000);
    }
    load();
    return () => { active = false; window.clearTimeout(timer); };
  }, [market, member, latest]);
  return [0, 1].map(i => picks[i] && Number(picks[i].drawId) > Number(latest) ? picks[i] : null);
}
export const usePracticePick = (market, member, latest) => usePracticePicks(market, member, latest)[0];
