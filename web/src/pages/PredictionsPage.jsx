import '../../../balls49-extension/bet49-staking.js';
import OwnerTools from '../components/OwnerTools';
import Bet49Pick, { bet49Numbers } from '../components/Bet49Pick';
import '../../../balls49-extension/tc1-staking.js';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import PredictionMarketStats from '../components/PredictionMarketStats.jsx';
import PredictionAnalysisPanel from '../components/PredictionAnalysisPanel.jsx';
import TotalColorPick from '../components/TotalColorPick.jsx';
import RuleTag from '../components/RuleTag.jsx';
import './predictions-page.css';
import { OptimizerCall, OptimizerRecord } from '../components/OptimizerCall.jsx';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const CLOCK_API = import.meta.env.VITE_CLOCK_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-clock');
const LIVE_PREDICTION_API = import.meta.env.VITE_LIVE_PREDICTION_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-current-prediction');
const games = [
  { id: 'betzero', name: 'BetZero', detail: 'Uses the saved BetZero - Streak 1 Lab prediction for this draw. Requires exactly four numbers; otherwise skips. Wins when none of the four appear.' },
  { id: 'bet49', name: 'Bet49', detail: 'One number: the longest-missing number in the last 100 draws, kept until it appears. Wins when that number appears.' },
  { id: 'betzeroSingle', name: 'BetZero Single', detail: 'The saved 1-Number BetZero Lab prediction (Smallest +10) at 1.10 odds. Wins when that number does not appear.' },
  { id: 'rainbow', name: 'Rainbow Color', detail: 'One color pick, graded by the draw’s color result.' },
  { id: 'totalColor', name: 'Total Color (3-way)', detail: 'Pick the three outcomes other than the previous draw result. No frequency filter.' },
  { id: 'totalColor1', name: 'Winning Color', detail: 'The top-ranked color from the shared color ranking.' },
  { id: 'hilo', name: 'High / Low', detail: 'A prediction on the draw total range.' },
];



function formatCountdown(seconds) {
  if (seconds === null) return '--:--';
  const safeSeconds = Math.max(0, seconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}

function formatPredictionUpdate(value) {
  const date = new Date(value);
  return !value || Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function formatStake(value) {
  return `₦${Number(value).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getRecommendedStake(marketId, baseAmount, step, prediction, bet49ProfitMode = 'fixed') {
  const market = marketId;
  if (market === 'betzero' && prediction?.predicted?.betzero?.length !== 4) return null;

  const marketStrategies = {
    betzero: { odds: 1.65 },
    bet49: { odds: 7.8, bet49: true, count: bet49Numbers(prediction?.predicted?.bet49).length },
    rainbow: { odds: 1.5 },
    hilo: { odds: 2, multiplier: 2 },
    totalColor: { odds: 3.8, costFactor: 3 },
  };
  if (market === 'totalColor1') return globalThis.TC1Staking.stakeAtStep(Number(baseAmount), Math.max(1, Number(step) || 1), 'fixed');
  const strategy = marketStrategies[market];
  if (!strategy) return null;

  const base = Number(baseAmount);
  const safeStep = Number.isSafeInteger(Number(step)) ? Math.max(1, Number(step)) : 1;
  if (!Number.isFinite(base) || base < 0.01) return null;
  const roundMoney = value => Math.round((value + Number.EPSILON) * 100) / 100;
  const targetProfit = base * (strategy.odds - 1);
  let totalCost = 0;
  let nextStake = base;

  for (let currentStep = 1; currentStep <= safeStep; currentStep += 1) {
    if (strategy.bet49) {
      // Bet49 plays one number; older multi-number records get no recommendation.
      if (strategy.count !== 1) return null;
      nextStake = globalThis.Bet49Staking.nextStake(base, totalCost, currentStep - 1, bet49ProfitMode);
    } else if (strategy.multiplier) {
      nextStake = roundMoney(currentStep === 1 ? base : nextStake * strategy.multiplier);
    } else if (strategy.costFactor) {
      nextStake = roundMoney(currentStep === 1 ? base : totalCost / 0.8);
    } else {
      nextStake = roundMoney(currentStep === 1 ? base : (totalCost + targetProfit) / (strategy.odds - 1));
    }
    if (!Number.isFinite(nextStake)) return null;
    totalCost += nextStake * (strategy.count || strategy.costFactor || 1);
  }
  return nextStake;
}

function SummaryModelBadge({ label }) {
  if (!['ENTER', 'HOLD', 'LEARNING'].includes(label)) return null;
  return <span className={`summary-model-badge summary-model-${label.toLowerCase()}`} aria-label={`Summary model recommendation: ${label.toLowerCase()}`}>Summary · {label}</span>;
}

function getBallColor(number) {
  const value = Number(number);
  if (value === 49) return 'yellow';
  return value % 3 === 1 ? 'red' : value % 3 === 2 ? 'blue' : 'green';
}

function LiveMarketPick({ record, marketId }) {
  const predicted = record?.predicted || {};
  if (!record) return <span className="no-pick">Waiting for next prediction</span>;
  if (marketId === 'betzero') {
    return predicted.betzero?.length
      ? <span className="pick-balls">{predicted.betzero.map((number, index) => <span className={`ball-number ball-${getBallColor(number)}`} key={`${number}-${index}`}>{number}</span>)}</span>
      : <span className="no-pick">Waiting</span>;
  }
  if (marketId === 'bet49') return <Bet49Pick value={predicted.bet49} />;
  if (marketId === 'betzeroSingle') {
    const number = Number(predicted.betzeroSingle);
    return Number.isInteger(number) && number >= 1 && number <= 49
      ? <span className="pick-balls"><span className={`ball-number ball-${getBallColor(number)}`}>{number}</span><small className="pick-note">must not appear</small></span>
      : <span className="no-pick">Waiting</span>;
  }
  if (marketId === 'rainbow') {
    return predicted.rainbow && predicted.rainbow !== 'SKIP'
      ? <span className={`color-name color-${String(predicted.rainbow).toLowerCase()}`}><i aria-hidden="true" />{predicted.rainbow}</span>
      : <span className="no-pick">Waiting</span>;
  }
  if (marketId === 'totalColor') {
    return <TotalColorPick pick={predicted.totalColor} />;
  }
  if (marketId === 'totalColor1') {
    const colors = predicted.totalColor1?.top1 || [];
    return predicted.totalColor1?.status === 'ACTIVE' && colors.length
      ? <span className="pick-colors">{colors.map((color) => <span className={`color-name color-${String(color).toLowerCase()}`} key={color}><i aria-hidden="true" />{color === 'black' ? 'No winning color' : color}</span>)}</span>
      : <span className="no-pick">Waiting</span>;
  }
  if (marketId === 'hilo') {
    return predicted.hilo && predicted.hilo !== 'SKIP'
      ? <span className={`range-tag range-${String(predicted.hilo).toLowerCase()}`}>{predicted.hilo}</span>
      : <span className="no-pick">Waiting</span>;
  }
  return <span className="no-pick">Waiting</span>;
}

export default function PredictionsPage() {
  const [sessionKind, setSessionKind] = useState('');
  const [accountPlan, setAccountPlan] = useState(null);
  const [previewPlan, setPreviewPlan] = useState(null);
  const [activeMarketId, setActiveMarketId] = useState('betzero');
  const [activeDetailTabs, setActiveDetailTabs] = useState(() => window.location.hash === '#analysis' ? { betzero: 'analysis' } : {});
  const [compactTabs, setCompactTabs] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)');
    const update = () => setCompactTabs(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [clock, setClock] = useState(null);
  const [marketPredictions, setMarketPredictions] = useState({});
  const [previousPrediction, setPreviousPrediction] = useState(null);
  const [predictionLastUpdated, setPredictionLastUpdated] = useState(null);
  const [predictionRefreshError, setPredictionRefreshError] = useState(null);
  const [stakePlans, setStakePlans] = useState({});
  const [bet49ProfitMode, setBet49ProfitMode] = useState('fixed');
  const [stakeDrafts, setStakeDrafts] = useState({});
  const [stakePlanNotice, setStakePlanNotice] = useState('');
  const [stakePlanError, setStakePlanError] = useState('');
  const [stakePlansLoading, setStakePlansLoading] = useState(false);
  const [savingStakePlan, setSavingStakePlan] = useState(false);
  const [now, setNow] = useState(Date.now());
  const secondsLeft = clock
    ? Math.max(0, Math.ceil((clock.deadline - now) / 1000))
    : null;

  useEffect(() => {
    let active = true;
    let clockPoll;
    let controller;
    async function refreshClock() {
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(CLOCK_API, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Clock unavailable');
        const payload = await response.json();
        if (!Number.isFinite(Number(payload.timeLeftSeconds)) || !payload.drawId) throw new Error('Invalid clock');
        if (active) {
          const receivedAt = Date.now();
          const ageMs = Math.max(0, Number(payload.ageMs) || 0);
          setClock(current => Number(current?.drawId) > Number(payload.drawId) ? current
            : { ...payload, receivedAt, deadline: receivedAt - ageMs + Number(payload.timeLeftSeconds) * 1000 });
        }
      } catch {
        if (active) setClock(current => current && Date.now() - current.receivedAt < 15000 ? current : null);
      } finally {
        window.clearTimeout(timeout);
        if (active) clockPoll = window.setTimeout(refreshClock, 2500);
      }
    }
    refreshClock();
    const displayTick = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      active = false;
      controller?.abort();
      window.clearTimeout(clockPoll);
      window.clearInterval(displayTick);
    };
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest('/admin/preview')
      .then(plan => { if (active) { setSessionKind('admin'); setPreviewPlan(plan); setAccountPlan(null); } })
      .catch(() => apiRequest('/auth/me')
        .then(result => { if (active) { setSessionKind('account'); setPreviewPlan(null); setAccountPlan(result.account?.plan || null); } })
        .catch(() => { if (active) { setSessionKind(''); setPreviewPlan(null); setAccountPlan(null); } }));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (sessionKind !== 'account') {
        setStakePlans({});
        setStakePlansLoading(false);
        return undefined;
    }
    let active = true;
    async function refreshStakePlans() {
        try {
          const payload = await apiRequest('/account/stake-plans');
          if (active) {
            setStakePlans(payload.plans || {});
            setStakePlanError('');
          }
        } catch (error) {
          if (active) setStakePlanError(error.message);
        } finally {
          if (active) setStakePlansLoading(false);
        }
    }
    setStakePlansLoading(true);
    refreshStakePlans();
    const refreshInterval = window.setInterval(refreshStakePlans, 10000);
    return () => {
        active = false;
        window.clearInterval(refreshInterval);
    };
  }, [sessionKind]);

  useEffect(() => {
    let active = true;
    let predictionPoll;
    let controller;
    async function refreshPrediction() {
      const plan = previewPlan || accountPlan;
      const premium = [...new Set(plan?.games || [])];
      const markets = plan?.tier === 'elite' ? games.map(game => game.id) : plan?.tier === 'premium' ? (premium.includes('bet49') ? [...premium, 'betzeroSingle'] : premium) : [activeMarketId];
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const results = await Promise.all(markets.map(async market => {
          const predictionUrl = new URL(LIVE_PREDICTION_API, window.location.href);
          predictionUrl.searchParams.set('market', market);
          const response = await fetch(predictionUrl, { cache: 'no-store', credentials: 'include', signal: controller.signal });
          if (!response.ok) throw Object.assign(new Error('Prediction feed unavailable'), { status: response.status });
          return [market, await response.json()];
        }));
        if (active) {
          setMarketPredictions(current => Object.fromEntries(results.map(([market, payload]) => {
            const previous = current[market];
            const incoming = payload.prediction || null;
            // Reject older draw responses; render eligibility still follows the live clock.
            return [market, incoming && previous && Number(incoming.drawId) < Number(previous.drawId)
              ? previous : incoming];
          })));
          setPreviousPrediction(results[0]?.[1]?.previous || null);
          const updatedPayload = results.find(([, payload]) => payload.lastUpdated);
          setPredictionLastUpdated(updatedPayload ? updatedPayload[1].lastUpdated : null);
          setPredictionRefreshError(null);
        }
      } catch (error) {
        controller.abort();
        if (active) {
          const accessDenied = error.status === 401 || error.status === 403;
          if (accessDenied) { setMarketPredictions({}); setPreviousPrediction(null); }
          setPredictionRefreshError(accessDenied
            ? 'Prediction access unavailable. Check your sign-in and plan.'
            : 'Connection interrupted?retrying. Any visible numbers are the last received prediction for this draw.');
        }
      } finally {
        window.clearTimeout(timeout);
        if (active) predictionPoll = window.setTimeout(refreshPrediction, 2500);
      }
    }
    refreshPrediction();
    return () => {
      active = false;
      controller?.abort();
      window.clearTimeout(predictionPoll);
    };
  }, [sessionKind, accountPlan, previewPlan, activeMarketId]);

  async function saveStakePlan(locked) {
    const plan = stakePlans[activeGame.id];
    const baseAmount = Number(stakeDrafts[activeGame.id] ?? plan?.baseAmount);
    if (!Number.isFinite(baseAmount) || baseAmount < 0.01 || baseAmount > 1_000_000_000) {
      setStakePlanError('Enter a base stake of at least ₦0.01 and no more than ₦1,000,000,000.');
      return;
    }
    setSavingStakePlan(true);
    setStakePlanError('');
    setStakePlanNotice('');
    try {
      const result = await apiRequest('/account/stake-plan', {
        method: 'POST',
        body: JSON.stringify({ market: activeGame.id, baseAmount, locked }),
      });
      setStakePlans(current => ({ ...current, [activeGame.id]: result.plan }));
      setStakeDrafts(current => ({ ...current, [activeGame.id]: String(result.plan.baseAmount) }));
      setStakePlanNotice(locked
        ? `${activeGame.name} base stake saved and locked.`
        : `${activeGame.name} base stake unlocked for editing.`);
    } catch (error) {
      setStakePlanError(error.message);
    } finally {
      setSavingStakePlan(false);
    }
  }

  const clockIsCurrent = clock && now < clock.deadline && now - clock.receivedAt < 15000;
  const currentPrediction = Object.values(marketPredictions).find(record => record && clockIsCurrent && clock.drawId === record.drawId) || null;
  const activeGame = games.find(game => game.id === activeMarketId) || games[0];
  const activeDetailTab = activeDetailTabs[activeGame.id] || 'prediction';
  const activeMarketPrediction = clockIsCurrent && clock.drawId === marketPredictions[activeGame.id]?.drawId ? marketPredictions[activeGame.id] : null;
  const activePlanId = activeGame.id === 'betzeroSingle' ? 'bet49' : activeGame.id;
  const activeMarketHasAccess = previewPlan?.tier === 'elite' || accountPlan?.tier === 'elite' || (previewPlan?.tier === 'premium' && previewPlan.games.includes(activePlanId)) || (accountPlan?.tier === 'premium' && accountPlan.games.includes(activePlanId));
  const activeMarketReveal = Boolean(activeMarketPrediction && activeMarketHasAccess);
  const activePredictionKey = activeMarketPrediction
    ? `${activeMarketPrediction.drawId}:${JSON.stringify(activeMarketPrediction.predicted || {})}`
    : 'waiting';
  return (
    <main className="page-wrap prediction-page prediction-clean-layout">
      <div className="prediction-stage">
      <section className="page-intro prediction-intro">
        <span className="overline">BALLS49 · LIVE PICKS</span>
        <h1>Predictions for the next draw.</h1>
        <p>Current picks for your approved plan appear here. Try one market on the separate Free Trial page, revealed during the final 10 seconds.</p>
      </section>

      <section className={`prediction-countdown${secondsLeft !== null && secondsLeft <= 10 ? ' is-final' : ''}`} aria-label="Time remaining until the next prediction">
        <div className="countdown-copy"><span className="overline">LIVE DRAW CLOCK</span><strong>Time left for the next prediction</strong><span>{clock ? `Draw #${clock.drawId}` : 'Waiting for the live clock from the bot…'}</span>{formatPredictionUpdate(predictionLastUpdated) && <time className="prediction-last-updated" dateTime={predictionLastUpdated}>Prediction last updated: {formatPredictionUpdate(predictionLastUpdated)}</time>}</div>
        <div className="countdown-display" aria-live="off">{formatCountdown(secondsLeft)}</div>
        <span className={`countdown-live${clock && now - clock.receivedAt < 15000 ? ' is-live' : ''}`}><i />{clock && now - clock.receivedAt < 15000 ? 'LIVE' : 'CONNECTING'}</span>
      </section>
      </div>

      <section className="prediction-access-state" aria-label="Current access status">
        <span className="access-state-icon" aria-hidden="true">◉</span>
        <div><strong>{previewPlan?.tier ? `Owner preview: ${previewPlan.tier}` : accountPlan?.tier ? `${accountPlan.tier} plan` : 'Plan access'}</strong><p>{(previewPlan?.tier || accountPlan?.tier) === 'elite' ? 'Every market is available in this plan.' : (previewPlan?.tier || accountPlan?.tier) === 'premium' ? `Approved markets: ${(previewPlan?.games || accountPlan?.games || []).map(id => games.find(game => game.id === id)?.name || id).join(', ') || 'none'}.` : 'Your Free Trial is on its own page, with one selected market revealed in the final 10 seconds.'}</p></div>
        <a className="btn btn-secondary" href="pricing.html">Compare plans</a>
      </section>

      <details className="owner-tools-disclosure"><summary>Site owner tools</summary><OwnerTools games={games} onSession={(kind, plan) => { setSessionKind(kind); setPreviewPlan(plan || null); if (kind !== 'account') setAccountPlan(null); }} /></details>

      {(!accountPlan || accountPlan.tier === 'trial') && !previewPlan && <p className="trial-page-link"><a className="btn btn-secondary" href="free-trial.html">Open the Free Trial page</a></p>}

      <section className="prediction-games-section" aria-labelledby="available-games-title">
        <div className="prediction-section-heading">
          <div><span className="overline">EIGHT MARKETS</span><h2 id="available-games-title">Current prediction{currentPrediction ? ` · Draw #${currentPrediction.drawId}` : ''}</h2></div>
          <a className="text-link" href="guide.html">Read the market guide <span aria-hidden="true">→</span></a>
        </div>
        <div className="prediction-market-browser">
          <div className="prediction-market-tabs" role="tablist" aria-label="Choose a prediction market" aria-orientation={compactTabs ? 'horizontal' : 'vertical'} onKeyDown={event => {
            if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key)) return;
            event.preventDefault();
            const direction = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
            const nextIndex = (games.findIndex(game => game.id === activeMarketId) + direction + games.length) % games.length;
            setActiveMarketId(games[nextIndex].id);
            event.currentTarget.querySelectorAll('[role="tab"]')[nextIndex]?.focus();
          }}>
            {games.map((game, index) => {
              const planId = game.id === 'betzeroSingle' ? 'bet49' : game.id;
              const hasAccess = previewPlan?.tier === 'elite' || accountPlan?.tier === 'elite' || (previewPlan?.tier === 'premium' && previewPlan.games.includes(planId)) || (accountPlan?.tier === 'premium' && accountPlan.games.includes(planId));
              const selected = game.id === activeGame.id;
              return <button className={`prediction-market-tab${selected ? ' is-active' : ''}`} id={`market-tab-${game.id}`} type="button" role="tab" aria-selected={selected} aria-controls="prediction-market-panel" tabIndex={selected ? 0 : -1} key={game.id} onClick={() => setActiveMarketId(game.id)}><span className="market-tab-index">{String(index + 1).padStart(2, '0')}</span><span className="market-tab-copy"><strong>{game.name}</strong><small>{hasAccess ? 'Included in your plan' : `Premium market`}</small></span><span className={`market-tab-state${hasAccess ? ' is-unlocked' : ''}`} aria-label={hasAccess ? 'Included' : 'Locked'}>{hasAccess ? '✓' : '›'}</span></button>;
            })}
          </div>
          <article className="prediction-game-card prediction-market-panel clean-prediction-card" id="prediction-market-panel" role="tabpanel" aria-labelledby={`market-tab-${activeGame.id}`}>
            <div className="prediction-game-heading"><span className="prediction-game-icon" aria-hidden="true">✦</span><span className={`locked-label${activeMarketHasAccess ? ' prediction-active-label' : ''}`}>{activeMarketHasAccess ? 'YOUR PLAN' : 'PREMIUM ACCESS'}</span></div>
            <h3>{activeGame.name}</h3>
            <div className="prediction-detail-tabs" role="tablist" aria-label={`${activeGame.name} details`} onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')];
              const currentIndex = tabs.indexOf(event.target);
              const nextIndex = event.key === 'Home' ? 0
                : event.key === 'End' ? tabs.length - 1
                  : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
              setActiveDetailTabs(current => ({ ...current, [activeGame.id]: nextIndex === 1 ? 'analysis' : 'prediction' }));
              tabs[nextIndex]?.focus();
            }}>
              <button id={`prediction-detail-tab-${activeGame.id}`} type="button" role="tab" aria-selected={activeDetailTab === 'prediction'} aria-controls={`prediction-detail-panel-${activeGame.id}`} className={activeDetailTab === 'prediction' ? 'is-active' : ''} onClick={() => setActiveDetailTabs(current => ({ ...current, [activeGame.id]: 'prediction' }))}>Prediction</button>
              <button id={`analysis-detail-tab-${activeGame.id}`} type="button" role="tab" aria-selected={activeDetailTab === 'analysis'} aria-controls={`prediction-detail-panel-${activeGame.id}`} className={activeDetailTab === 'analysis' ? 'is-active' : ''} onClick={() => setActiveDetailTabs(current => ({ ...current, [activeGame.id]: 'analysis' }))}>Analysis</button>
            </div>
            <div id={`prediction-detail-panel-${activeGame.id}`} className="prediction-detail-panel" role="tabpanel" aria-labelledby={`${activeDetailTab === 'analysis' ? 'analysis' : 'prediction'}-detail-tab-${activeGame.id}`}>
            {activeDetailTab === 'analysis'
              ? activeGame.id === 'betzeroSingle'
                ? <p className="prediction-market-description">BetZero Single follows the saved 1-Number BetZero Lab prediction. It skips when no valid Lab prediction is available for this draw.</p>
                : <PredictionAnalysisPanel market={activeGame.id} hasAccess={activeMarketHasAccess} signedIn={sessionKind === 'account' || sessionKind === 'admin'} />
              : <>
            <div className="prediction-card-draw"><span>{activeMarketReveal ? `Draw #${activeMarketPrediction.drawId}` : 'Waiting for prediction'}</span><span>{formatCountdown(secondsLeft)}</span></div>
            {predictionRefreshError && <p className="stake-plan-error" role="status">{predictionRefreshError}</p>}
            <p className="prediction-market-description">{activeGame.detail}</p>
            <div className={`live-prediction-value${activeMarketReveal ? ' is-revealed' : ' is-hidden'}`}>
              {activeMarketReveal
                ? <LiveMarketPick key={activePredictionKey} record={activeMarketPrediction} marketId={activeGame.id} />
                : <span className="trial-pick-message">{activeMarketHasAccess ? 'No prediction is available for this market yet. It will appear here when the bot publishes one.' : previewPlan?.tier === 'trial' || accountPlan?.tier === 'trial' ? 'Your trial pick is on the Free Trial page' : 'Unlock this market with Premium or Elite'}</span>}
            </div>
            {activeMarketReveal && activeMarketPrediction.ruleTag && <div className="prediction-rule-row"><span>Rule</span><RuleTag tag={activeMarketPrediction.ruleTag} /></div>}
            {activeGame.id === 'betzeroSingle'
              ? <p className="prediction-market-description">BetZero Single is played with rollover stakes, not a stake plan. Set it up on the <a href="automation.html#rollover">Automation page, Rollover tab</a>.</p>
              : <section className="prediction-stake-plan" aria-label={`${activeGame.name} personal stake plan`}>
              <div className="prediction-stake-plan-heading"><div><span className="overline">YOUR STAKE</span><strong>Personal stake plan</strong></div>{stakePlans[activeGame.id]?.locked && <span className="stake-plan-lock-state">LOCKED</span>}</div>
              {sessionKind !== 'account'
                ? <p className="stake-plan-message">Sign in to save a personal base stake and track this market’s steps.</p>
                : !activeMarketHasAccess
                  ? <p className="stake-plan-message">Your plan needs access to this market before a personal stake plan can be set.</p>
                  : stakePlansLoading
                    ? <p className="stake-plan-message">Loading your saved stake plan…</p>
                    : stakePlans[activeGame.id]?.locked
                      ? <div className="stake-plan-locked">
                        <div className="stake-plan-recommendation"><span>{activeGame.id === 'bet49' ? 'Estimated stake per number' : 'Recommended stake'}</span><strong>{getRecommendedStake(activeGame.id, stakePlans[activeGame.id].baseAmount, stakePlans[activeGame.id].step, activeMarketPrediction, bet49ProfitMode) === null
                          ? 'Waiting for pick'
                          : formatStake(getRecommendedStake(activeGame.id, stakePlans[activeGame.id].baseAmount, stakePlans[activeGame.id].step, activeMarketPrediction, bet49ProfitMode))}</strong></div>
                        <div><span>Locked base stake</span><strong>{formatStake(stakePlans[activeGame.id].baseAmount)}</strong></div>
                        <div><span>Next step</span><strong>Step {stakePlans[activeGame.id].step}</strong></div>

                        <button className="btn btn-secondary" type="button" disabled={savingStakePlan} onClick={() => saveStakePlan(false)}>Change base stake</button>
                      </div>
                      : <form className="stake-plan-form" onSubmit={event => { event.preventDefault(); saveStakePlan(true); }}>
                        <label htmlFor={`stake-base-${activeGame.id}`}>Base stake (₦)</label>
                        <input id={`stake-base-${activeGame.id}`} type="number" min="0.01" max="1000000000" step="0.01" inputMode="decimal" value={stakeDrafts[activeGame.id] ?? stakePlans[activeGame.id]?.baseAmount ?? ''} onChange={event => setStakeDrafts(current => ({ ...current, [activeGame.id]: event.target.value }))} placeholder="Enter your base stake" required />
                        <button className="btn btn-primary" type="submit" disabled={savingStakePlan}>{savingStakePlan ? 'Saving…' : 'Lock base stake'}</button>
                      </form>}
              {activeGame.id === 'totalColor1' && <p className="stake-plan-disclaimer">Fixed-profit estimate at 3.80 odds, rounded up to whole naira. Both recovery modes are available in the calculator and extension settings.</p>}
              {stakePlanError && sessionKind === 'account' && <p className="stake-plan-error" role="alert">{stakePlanError}</p>}
              {stakePlanNotice && <p className="stake-plan-notice" role="status">{stakePlanNotice}</p>}
              {activeGame.id === 'bet49' && <label>Estimate profit mode<select value={bet49ProfitMode} onChange={e=>setBet49ProfitMode(e.target.value)}><option value="fixed">Same profit</option><option value="accumulating">Accumulating profit</option></select><small>Preview only. Choose the execution mode separately in Automation or the extension. Accumulating mode applies to single-number predictions.</small></label>}
              <p className="stake-plan-disclaimer">A loss advances this market’s step; a win returns it to Step 1. Skips do not change the step. Stakes are estimates only and do not place bets. Bet49 estimates assume the current number count at every step; actual recovery costs can differ when that count changes.</p>
            </section>}
            <div className="prediction-card-meta">
            {activeMarketReveal && <SummaryModelBadge label={activeMarketPrediction.summaryLabel} />}
            {activeMarketReveal && <OptimizerCall optimizer={activeMarketPrediction.optimizer} />}
            
            {activeMarketReveal && activeMarketPrediction.marketStats?.step > 0 && <span className="prediction-tracking-step">Tracking step {activeMarketPrediction.marketStats.step}</span>}
            </div>
            <div className="game-last-result">
              <div className="game-last-result-label"><span>LAST DRAW{previousPrediction ? ` · #${previousPrediction.drawId}` : ''}</span><small>Previous pick</small></div>
              <div className="game-last-pick"><LiveMarketPick record={previousPrediction} marketId={activeGame.id} /></div>
              <span className={`outcome-badge ${String(previousPrediction?.result?.[activeGame.id] || 'pending').toLowerCase()}`}>{previousPrediction?.result?.[activeGame.id] || 'WAITING'}</span>
            </div>
            {activeMarketReveal && activeMarketPrediction.marketStats && <details className="prediction-streaks-disclosure" key={activeGame.id}>
              <summary><span>Maximum losing streaks</span><span className="streaks-toggle" aria-hidden="true">+</span></summary>
              <PredictionMarketStats stats={activeMarketPrediction.marketStats} marketName={activeGame.name} showStep={false} />
            </details>}
              </>}
            </div>
          </article>
        </div>
      </section>

      <OptimizerRecord markets={games} />

      <aside className="prediction-responsibility"><strong>Predictions are uncertain.</strong> Review the public track record, make your own decisions, and bet responsibly.</aside>
    </main>
  );
}
