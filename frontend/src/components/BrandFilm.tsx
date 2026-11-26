import { useEffect, useRef, useState } from 'react';
import { Maximize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';

const FILM = '/motion/shinrai-brand-film.mp4';
const clock = (seconds: number) => `0:${Math.floor(seconds).toString().padStart(2, '0')}`;

/** Picture, original score and timeline share one media element and one clock. */
export function BrandFilm() {
  const video = useRef<HTMLVideoElement>(null);
  const figure = useRef<HTMLElement>(null);
  const wantsPlayback = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(15);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = video.current!;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    let inView = false;
    let active = true;
    wantsPlayback.current = !preference.matches && !connection?.saveData;
    const sync = () => {
      if (active && wantsPlayback.current && inView && document.visibilityState === 'visible') {
        // Autoplay can be blocked by the browser; the visible Play control remains available.
        void element.play().catch(() => {});
      } else element.pause();
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.25;
      sync();
    }, { threshold: 0.25 });
    observer.observe(element);
    const preferenceChanged = () => {
      if (preference.matches) wantsPlayback.current = false;
      sync();
    };
    document.addEventListener('visibilitychange', sync);
    preference.addEventListener('change', preferenceChanged);
    return () => {
      active = false;
      observer.disconnect();
      element.pause();
      document.removeEventListener('visibilitychange', sync);
      preference.removeEventListener('change', preferenceChanged);
    };
  }, []);

  async function togglePlayback() {
    const element = video.current!;
    setError('');
    if (!element.paused) {
      wantsPlayback.current = false;
      element.pause();
      return;
    }
    wantsPlayback.current = true;
    try { await element.play(); }
    catch { setError('Playback could not start. Please try again.'); }
  }

  async function fullscreen() {
    const element = video.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    try {
      if (figure.current?.requestFullscreen) await figure.current.requestFullscreen();
      else if (element.webkitEnterFullscreen) element.webkitEnterFullscreen();
      else setError('Full screen is unavailable in this browser.');
    } catch { setError('Full screen could not open. The film can still play here.'); }
  }

  return <figure ref={figure} className="brand-film" aria-label="SHINRAI brand film">
    <div className="film-frame">
      <video
        ref={video}
        src={FILM}
        poster="/motion/shinrai-poster.jpg"
        muted={muted}
        loop
        playsInline
        preload="metadata"
        aria-label="Your city. Your move. A 15-second SHINRAI motion film"
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={event => {
          const value = event.currentTarget.duration;
          if (Number.isFinite(value) && value > 0) setDuration(value);
        }}
        onError={() => setError('The film could not load. Please retry.')}
      />
      {!playing && <button className="film-big-play" onClick={() => void togglePlayback()} aria-label="Play SHINRAI film"><Play size={27} fill="currentColor" /></button>}
    </div>
    <figcaption className="film-controls">
      <button className="film-icon film-play-toggle" onClick={() => void togglePlayback()} aria-label={playing ? 'Pause film' : 'Play film'}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
      <span className="film-title"><strong>Your city. Your move.</strong><span>The SHINRAI film</span></span>
      <label className="film-seek"><span className="film-sr-only">Seek film</span><input type="range" min={0} max={duration} step={0.05} value={time} aria-valuetext={`${time.toFixed(1)} of ${duration.toFixed(0)} seconds`} onChange={event => { const value = Number(event.target.value); if (video.current) video.current.currentTime = value; setTime(value); }} /></label>
      <span className="film-clock" aria-hidden="true">{clock(time)} <span>/ {clock(duration)}</span></span>
      <button className="film-icon" onClick={() => setMuted(value => !value)} aria-label={muted ? 'Turn film sound on' : 'Mute film'} aria-pressed={!muted}>{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
      <button className="film-icon" onClick={() => void fullscreen()} aria-label="Full screen film"><Maximize size={18} /></button>
    </figcaption>
    {error && <div className="film-error" role="alert"><span>{error}</span><button onClick={() => { setError(''); video.current?.load(); }}><RotateCcw size={15} />Retry</button></div>}
  </figure>;
}
