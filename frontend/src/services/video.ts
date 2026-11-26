export interface VideoSamples { duration: number; frames: { time: number; pixels: string }[] }
function waitFor(video: HTMLVideoElement, event: string, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error('The browser could not decode this video in time. Try a short MP4 or WebM clip.')), 12000);
    function cleanup() { clearTimeout(timer); video.removeEventListener(event, ready); video.removeEventListener('error', failed); signal?.removeEventListener('abort', aborted); }
    function finish(error?: Error) { cleanup(); error ? reject(error) : resolve(); }
    function ready() { finish(); } function failed() { finish(new Error('This video format could not be decoded. Try an H.264 MP4 or VP8 WebM clip.')); } function aborted() { finish(new Error('Video processing cancelled.')); }
    video.addEventListener(event, ready, { once: true }); video.addEventListener('error', failed, { once: true }); signal?.addEventListener('abort', aborted, { once: true }); if (signal?.aborted) aborted();
  });
}
export async function extractFrames(file: File, progress: (value: number) => void, signal: AbortSignal): Promise<VideoSamples> {
  if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > 20 * 1024 * 1024 || file.size === 0) throw new Error('Choose a nonempty MP4 or WebM video up to 20 MB.');
  const video = document.createElement('video'); video.muted = true; video.preload = 'auto'; video.playsInline = true;
  const url = URL.createObjectURL(file);
  try {
    const loaded = waitFor(video, 'loadeddata', signal); video.src = url; await loaded;
    if (!Number.isFinite(video.duration)) { const seeked = waitFor(video, 'seeked', signal); video.currentTime = 1e10; await seeked; }
    const duration = Number(video.duration.toFixed(3)); if (!Number.isFinite(duration) || duration < 1 || duration > 60) throw new Error('Use a video between 1 and 60 seconds long.');
    const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 18; const context = canvas.getContext('2d', { willReadFrequently: true }); if (!context) throw new Error('Frame extraction is unavailable in this browser.');
    const frames: VideoSamples['frames'] = []; const samples = Math.min(121, Math.max(3, Math.ceil(duration * 2) + 1));
    for (let index = 0; index < samples; index++) {
      if (signal.aborted) throw new Error('Video processing cancelled.'); const time = Number((index * (duration - .05) / (samples - 1)).toFixed(3));
      if (Math.abs(video.currentTime - time) > .001) { const seeked = waitFor(video, 'seeked', signal); video.currentTime = time; await seeked; }
      context.drawImage(video, 0, 0, 32, 18); const data = context.getImageData(0, 0, 32, 18).data; const values = [];
      for (let pixel = 0; pixel < data.length; pixel += 4) values.push(Math.round(.299 * data[pixel] + .587 * data[pixel + 1] + .114 * data[pixel + 2]));
      frames.push({ time, pixels: btoa(String.fromCharCode(...values)) }); progress(Math.round(100 * (index + 1) / samples));
    }
    return { duration, frames };
  } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); }
}

/** A bundled procedural clip: no external or real surveillance footage. */
export async function createTrafficDemo(): Promise<File> {
  const response = await fetch('/demo/synthetic-traffic.webm');
  if (!response.ok) throw new Error('The bundled sample is unavailable. Choose a short MP4 or WebM clip instead.');
  const blob = await response.blob();
  if (blob.size === 0 || blob.type !== 'video/webm') throw new Error('The bundled video sample could not be loaded.');
  return new File([blob], 'shinrai-synthetic-traffic.webm', { type: 'video/webm' });
}
