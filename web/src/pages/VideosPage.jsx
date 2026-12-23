import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth';
import PageBand from '../components/PageBand.jsx';
import './public-pages.css';

function VideoCard({ video, featured, playing, onPlay }) {
  return <article className={`video-item${featured ? ' is-featured' : ''}`}>
    <div className="video-frame">{playing
      ? <iframe src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?autoplay=1`} title={video.title} allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      : <button type="button" onClick={onPlay} aria-label={`Play ${video.title}`}><img src={`https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`} alt="" loading="lazy" />
        <span aria-hidden="true"><svg viewBox="0 0 16 16" width="26" height="26" fill="currentColor"><path d="M4 2.5v11l9-5.5z" /></svg></span></button>}</div>
    <div className="video-words"><h2>{video.title}</h2><p>{video.description}</p>
      <a className="btn btn-secondary" href={`https://www.youtube.com/watch?v=${video.youtubeId}`} target="_blank" rel="noopener noreferrer">Watch on YouTube</a></div>
  </article>;
}

export default function VideosPage() {
  const [videos, setVideos] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [playing, setPlaying] = useState(null), [search, setSearch] = useState(''), [refresh, setRefresh] = useState(0);
  useEffect(() => { let active = true; setLoading(true); apiRequest('/public-videos').then(data => { if (active) { setVideos(data.videos); setError(''); } }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [refresh]);
  const filtered = videos.filter(v => `${v.title} ${v.description}`.toLowerCase().includes(search.toLowerCase()));
  return <main className="cp-page videos-page">
    <PageBand title="Videos" text="Walkthroughs, explanations, and updates from our YouTube channel. Free to watch for everyone.">
      <span>In the library</span><strong>{loading && !videos.length ? '--' : `${videos.length} ${videos.length === 1 ? 'video' : 'videos'}`}</strong></PageBand>
    <div className="cp-wrap cp-body">
      <section className="cp-controls" aria-label="Find a video">
        <label className="cp-field video-search" htmlFor="video-search">Find a video<input id="video-search" type="search" placeholder="Search titles and descriptions" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <button className="btn btn-secondary" onClick={() => setRefresh(n => n + 1)} disabled={loading}>Refresh</button>
      </section>
      {error && <p className="cp-message" role="alert">Could not load the library: {error}</p>}
      {loading && !videos.length && <p className="cp-message" role="status">Loading videos...</p>}
      {!loading && !error && !videos.length && <section className="cp-panel"><h2>New videos are on the way</h2><p className="cp-lead">Check back for the first walkthrough.</p></section>}
      {!loading && videos.length > 0 && !filtered.length && <p className="cp-message" role="status">No matching videos. Try another search.</p>}
      {filtered.length > 0 && <div className="video-library">{filtered.map((v, index) => <VideoCard key={v.id} video={v} featured={index === 0} playing={playing === v.id} onPlay={() => setPlaying(v.id)} />)}</div>}
      <p className="cp-note">Playing a video connects to YouTube. If embedding is unavailable, use Watch on YouTube.</p>
    </div>
  </main>;
}
