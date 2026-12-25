import React, { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE, apiRequest } from '../auth.js';
import { bestPick } from '../football-picks.js';
import { postText } from '../pick-post.js';
import { createVideoFile, drawFrame, drawThumbnail, FORMATS, prepareVideo, THUMBNAILS, timeline } from '../pick-video.js';
import { mixSoundtrack, readAloud, stopVoice, voiceLines, VOICES } from '../pick-sound.js';
import { loadPresenter } from '../pick-presenter.js';
import { mouthTrack, previewTrack } from '../pick-speech.js';
import './pick-videos.css';
import PageBand from '../components/PageBand.jsx';
import SignInPanel from '../components/SignInPanel.jsx';
import './member-pages.css';

// Owner only: turns the football picks into videos to post. Made in the browser; nothing is uploaded.
const LEAGUES = ['PL', 'PD', 'BL1', 'SA', 'FL1', 'CL'];
const COUNTS = { vertical: 5, horizontal: 10 };
const site = /^(localhost|127\.|\[)/.test(window.location.hostname) ? 'predictions.emmyfxchart.com' : window.location.hostname;
const dayKey = date => date.toLocaleDateString('en-CA');
const dayText = date => date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const kickoffText = value => new Date(value).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function loadPicks() {
  const answers = await Promise.all(LEAGUES.map(code => apiRequest(`/public-football?league=${code}`)));
  const now = Date.now();
  const matches = answers.flatMap(answer => (answer.upcoming || []).map(m => {
    const pick = bestPick(m.prediction, m.home, m.away);
    return pick && Date.parse(m.kickoff) > now ? { id: m.id, home: m.home, away: m.away, homeId: m.homeId, awayId: m.awayId, kickoff: m.kickoff,
      league: answer.leagues.find(l => l.code === answer.league)?.name, pick: pick.label, probability: pick.probability } : null;
  }).filter(Boolean));
  const today = dayKey(new Date()), tomorrow = dayKey(new Date(now + 86400000));
  const days = [...new Set(matches.map(m => dayKey(new Date(m.kickoff))))].sort().map(key => {
    const list = matches.filter(m => dayKey(new Date(m.kickoff)) === key).sort((a, b) => b.probability - a.probability), date = new Date(list[0].kickoff);
    const day = key === today ? "Today's" : key === tomorrow ? "Tomorrow's" : `${date.toLocaleDateString('en-GB', { weekday: 'long' })}'s`;
    return { id: key, name: `${dayText(date)} (${list.length} ${list.length === 1 ? 'match' : 'matches'})`, title: `${day} best picks`, subtitle: dayText(date), matches: list };
  });
  const combinations = (answers[0].combinations || []).filter(list => list.size <= 10 && list.selections.length === list.size
    && list.selections.every(p => p.result === 'PENDING' && Date.parse(p.kickoff) > now)).map(list => ({
    id: `combination-${list.size}`, name: `${list.size}-match combination`, title: `${list.size}-match combination`, subtitle: 'Our surest football picks', all: true,
    matches: list.selections.map(p => ({ ...p, pick: p.label }))
  }));
  return [...days, ...combinations];
}

// The thumbnail, title and description for a video. The words can be changed before they are copied.
function PostKit({ video, prepared, format, fileName, presenter }) {
  const [lead, setLead] = useState(0), [copied, setCopied] = useState(''), [error, setError] = useState('');
  const [post, setPost] = useState(() => postText({ ...video, presenter }));
  const canvas = useRef(null);
  useEffect(() => { if (prepared && canvas.current) drawThumbnail(canvas.current.getContext('2d'), format, prepared, lead); }, [prepared, format, lead]);
  function change(fields) { setPost({ ...post, ...fields }); setCopied(''); }
  async function copy(field) {
    setError('');
    try { await navigator.clipboard.writeText(post[field]); setCopied(field); }
    catch { setError('The browser did not allow copying. Select the text and copy it yourself.'); }
  }
  function download() {
    canvas.current.toBlob(blob => {
      const link = document.createElement('a'), url = URL.createObjectURL(blob);
      link.href = url; link.download = `${fileName}-thumbnail.jpg`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/jpeg', .92);
  }
  return <section className="content-card pick-post">
    <h2>To post with the video</h2>
    <div className={`pick-post-layout is-${format}`}>
      <div className="pick-post-picture">
        <canvas ref={canvas} {...THUMBNAILS[format]} role="img" aria-label={`Thumbnail: ${video.title}, ${video.matches[lead].home} and ${video.matches[lead].away}`} />
        {video.matches.length > 1 && <><label htmlFor="post-match">{presenter ? 'First match on the thumbnail' : 'Match on the thumbnail'}</label>
          <select id="post-match" value={lead} onChange={event => { const index = Number(event.target.value); setLead(index); change({ title: postText({ ...video, presenter }, index).title }); }}>{video.matches.map((m, i) => <option key={m.id || i} value={i}>{m.home} v {m.away}</option>)}</select></>}
        <button type="button" className="btn btn-primary" disabled={!prepared} onClick={download}>Download thumbnail</button>
      </div>
      <div className="pick-post-words">
        <label htmlFor="post-title">Title</label>
        <input id="post-title" type="text" maxLength={100} value={post.title} onChange={event => change({ title: event.target.value })} />
        <button type="button" className="btn btn-secondary" onClick={() => copy('title')}>{copied === 'title' ? 'Title copied' : 'Copy title'}</button>
        <label htmlFor="post-description">Description</label>
        <textarea id="post-description" rows={16} value={post.description} onChange={event => change({ description: event.target.value })} />
        <button type="button" className="btn btn-secondary" onClick={() => copy('description')}>{copied === 'description' ? 'Description copied' : 'Copy description'}</button>
        <span className="sr-only" role="status">{copied && `The ${copied} was copied`}</span>
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  </section>;
}

export default function PickVideosPage() {
  const [state, setState] = useState({ loading: true });
  const [chosen, setChosen] = useState(''), [format, setFormat] = useState('vertical');
  const [presenter, setPresenter] = useState(true), [images, setImages] = useState(null);
  const [voice, setVoice] = useState('bryce'), [music, setMusic] = useState(true), [step, setStep] = useState('');
  const [ready, setReady] = useState(null), [progress, setProgress] = useState(null), [file, setFile] = useState(null), [error, setError] = useState('');
  const canvas = useRef(null), cancelled = useRef(false), stopWaiting = useRef(() => {});

  useEffect(() => {
    let active = true;
    apiRequest('/admin/preview').then(loadPicks)
      .then(sets => { if (active) { setState({ sets }); setChosen(sets[0]?.id || ''); } })
      .catch(e => { if (active) setState(e.status === 401 ? { signedOut: true } : { error: e.message }); });
    return () => { active = false; cancelled.current = true; stopVoice(); };
  }, []);

  const set = state.sets?.find(item => item.id === chosen);
  const video = useMemo(() => set && { title: set.title, subtitle: set.subtitle, site, combination: !!set.all,
    matches: (set.all ? set.matches : set.matches.slice(0, COUNTS[format])).map(m => ({ ...m, when: kickoffText(m.kickoff) })) }, [set, format]);

  useEffect(() => {
    if (!video) return undefined;
    let active = true;
    setReady(null); setFile(null); setError('');
    prepareVideo(video, API_BASE).then(done => { if (active) setReady(done); }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [video]);
  useEffect(() => {
    if (!presenter || images || !video) return;
    loadPresenter().then(setImages).catch(e => { setError(e.message); setPresenter(false); });
  }, [presenter, images, video]);
  const prepared = useMemo(() => ready && (!presenter || images) ? { ...ready, presenter: presenter ? images : null } : null, [ready, presenter, images]);
  useEffect(() => { setFile(null); }, [voice, music, presenter]);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  // The preview plays on a loop until the video is being made.
  const making = progress !== null;
  useEffect(() => {
    if (!prepared || making || file || !canvas.current) return undefined;
    const ctx = canvas.current.getContext('2d'), { scenes, total } = timeline(format, prepared.matches.length), track = voice ? previewTrack(scenes, total) : null, start = performance.now();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { drawFrame(ctx, format, 4.5, prepared, scenes); return undefined; }
    let frame;
    const draw = now => { drawFrame(ctx, format, Math.max(0, now - start) / 1000 % total, prepared, scenes, track); frame = requestAnimationFrame(draw); };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [prepared, making, format, file, voice]);

  async function make() {
    cancelled.current = false; setError(''); setProgress(0); setFile(null);
    try {
      let clips = [];
      if (voice) {
        setStep('Getting the voice ready');
        clips = await Promise.race([readAloud(voiceLines(prepared), voice, (part, downloading) => { setStep(downloading ? 'Downloading the voice (first time only)' : 'Recording the voice'); setProgress(part); }),
          new Promise(resolve => { stopWaiting.current = () => resolve(null); })]);
        if (!clips) return;
      }
      const plan = timeline(format, prepared.matches.length, clips);
      plan.track = mouthTrack(plan.clips, plan.total);
      setStep('Mixing the sound'); setProgress(0);
      const sound = voice || music ? await mixSoundtrack({ total: plan.total, drop: plan.scenes[1].start, clips: plan.clips, music }) : null;
      setStep('Making the video');
      const blob = await createVideoFile(format, prepared, plan, sound, setProgress, () => cancelled.current);
      if (blob) setFile({ url: URL.createObjectURL(blob), name: `emmy-bet-${chosen}-${format}.mp4`, size: blob.size });
    } catch (e) { setError(e.message || 'The video could not be made. Try again.'); }
    finally { setProgress(null); }
  }

  return <main className="cp-page pick-videos">
    <PageBand title="Pick videos" text="Turn the football picks into videos for your channels. Only you can see this page." />
    <div className="cp-wrap cp-body member-body">
    {state.loading && <section className="content-card" role="status">Loading the picks…</section>}
    {state.signedOut && <SignInPanel owner title="Owner sign-in required" text="Sign in with the owner key to make videos." points={['Tall and wide videos of the picks', 'A voice and background music', 'A thumbnail, title and description to post']} />}
    {state.error && <section className="content-card" role="alert"><h2>The picks could not be loaded</h2><p>{state.error}</p></section>}
    {state.sets && !state.sets.length && <section className="content-card"><h2>No picks to show yet</h2><p>Videos can be made once there are upcoming football matches with a pick.</p></section>}
    {video && <div className="pick-videos-layout">
      <section className="content-card pick-videos-controls">
        <label htmlFor="video-picks">Picks</label>
        <select id="video-picks" value={chosen} disabled={making} onChange={event => setChosen(event.target.value)}>{state.sets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <span id="video-shape">Shape</span>
        <div className="pick-videos-shapes" role="group" aria-labelledby="video-shape">{Object.entries(FORMATS).map(([id, item]) => <button type="button" key={id} aria-pressed={format === id} disabled={making} onClick={() => setFormat(id)}><strong>{item.label}</strong><small>{item.use}</small></button>)}</div>
        <label className="pick-videos-music"><input type="checkbox" checked={presenter} disabled={making} onChange={event => setPresenter(event.target.checked)} /> Presenter who talks and points</label>
        <label htmlFor="video-voice">Voice</label>
        <select id="video-voice" value={voice} disabled={making} onChange={event => setVoice(event.target.value)}>{Object.entries(VOICES).map(([id, name]) => <option key={id} value={id}>{name} (male)</option>)}<option value="">No voice</option></select>
        <label className="pick-videos-music"><input type="checkbox" checked={music} disabled={making} onChange={event => setMusic(event.target.checked)} /> Background music</label>
        <p>{video.matches.length} {video.matches.length === 1 ? 'match' : 'matches'}, about {Math.round(voice ? 10 + video.matches.length * 7 : timeline(format, video.matches.length).total)} seconds{!set.all && set.matches.length > video.matches.length ? `. The surest ${video.matches.length} of ${set.matches.length} that day` : ''}.</p>
        {making ? <div className="pick-videos-progress"><progress value={progress} max="1" aria-label={step} /><span role="status">{step}, {Math.round(progress * 100)}%</span>
            <button type="button" className="btn btn-secondary" onClick={() => { cancelled.current = true; stopVoice(); stopWaiting.current(); }}>Cancel</button></div>
          : <button type="button" className={`btn ${file ? 'btn-secondary' : 'btn-primary'}`} disabled={!prepared} onClick={make}>{file ? 'Make it again' : 'Make video'}</button>}
        {file && <a className="btn btn-primary" href={file.url} download={file.name}>Download video ({(file.size / 1048576).toFixed(1)} MB)</a>}
        {file && presenter && <p className="resource-note">The presenter is made with AI. When you post, tick the box that says so: “Altered content” on YouTube, “AI-generated content” on TikTok.</p>}
        {error && <p role="alert">{error}</p>}
        <p className="resource-note">The first video with a voice downloads it (about 60 MB). The music is made here, so nobody else owns it.</p>
      </section>
      <div className={`pick-videos-preview is-${format}`}>{file ? <video src={file.url} controls playsInline aria-label={`Finished video: ${video.title}`} />
        : <canvas ref={canvas} width={FORMATS[format].width} height={FORMATS[format].height} role="img" aria-label={`Preview: ${video.title}`} />}</div>
    </div>}
    {video && <PostKit key={`${chosen}-${format}-${presenter}`} presenter={presenter} video={video} prepared={prepared} format={format} fileName={`emmy-bet-${chosen}-${format}`} />}
  </div>
  </main>;
}
