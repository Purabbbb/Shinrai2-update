import { test, expect } from '@playwright/test';

// Software video rendering avoids Windows GPU-helper contention during media checks.
test.use({ launchOptions: { args: ['--disable-gpu'] } });

test('brand film decodes as 15 seconds of 1080p video with original stereo audio and working controls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto('/about#brand-film');
  const film = page.locator('.brand-film video');
  await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2);
  const metadata = await film.evaluate((video: HTMLVideoElement) => ({ width: video.videoWidth, height: video.videoHeight, duration: video.duration, muted: video.muted }));
  expect(metadata).toEqual({ width: 1920, height: 1080, duration: 15, muted: true });
  await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0.1);
  await page.getByRole('button', { name: 'Pause film', exact: true }).click();
  expect(await film.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  const seek = page.getByRole('slider', { name: 'Seek film' });
  await seek.press('Home');
  await seek.press('ArrowRight');
  await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeCloseTo(0.05, 2);
  await page.getByRole('button', { name: 'Turn film sound on' }).click();
  expect(await film.evaluate((video: HTMLVideoElement) => video.muted)).toBe(false);
  await page.getByRole('button', { name: 'Mute film', exact: true }).click();
  await page.getByRole('button', { name: 'Full screen film' }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await film.evaluate(async (video: HTMLVideoElement) => { video.currentTime = 14.8; await video.play(); });
  await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime), { timeout: 5000 }).toBeLessThan(2);
  await page.getByRole('button', { name: 'Pause film', exact: true }).click();
  await film.evaluate((video: HTMLVideoElement) => new Promise<void>(resolve => { video.addEventListener('seeked', () => resolve(), { once: true }); video.currentTime = 7.4; }));
  await page.screenshot({ path: '.tools/screenshots/brand-film-desktop.png', fullPage: false });
  const sound = await page.evaluate(async () => {
    const context = new AudioContext();
    try {
      const bytes = await (await fetch('/motion/shinrai-brand-film.mp4')).arrayBuffer();
      const buffer = await context.decodeAudioData(bytes);
      const data = buffer.getChannelData(0);
      let energy = 0;
      for (let i = 0; i < data.length; i += 100) energy += data[i] * data[i];
      return { duration: buffer.duration, channels: buffer.numberOfChannels, energy };
    } finally { await context.close(); }
  });
  expect(sound.duration).toBeCloseTo(15, 1);
  expect(sound.channels).toBe(2);
  expect(sound.energy).toBeGreaterThan(1);
});

test('front-page film is embedded on mobile and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.getByRole('link', { name: 'Watch our 15-second film' })).toHaveCount(0);
  const film = page.locator('.brand-film video');
  await expect(film).toBeInViewport();
  await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2);
  expect(await film.evaluate((video: HTMLVideoElement) => ({ paused: video.paused, time: video.currentTime }))).toEqual({ paused: true, time: 0 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Play film', exact: true }).click();
  await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0.1);
  await page.getByRole('button', { name: 'Pause film', exact: true }).click();
  await film.evaluate((video: HTMLVideoElement) => new Promise<void>(resolve => { video.addEventListener('seeked', () => resolve(), { once: true }); video.currentTime = 1.85; }));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: '.tools/screenshots/front-page-film-mobile.png', fullPage: false });
  await page.getByRole('link', { name: 'Create a report', exact: true }).click();
  await expect(page).toHaveURL(/\/community\/report$/);
});

test('film load failure has a recoverable retry and offscreen playback pauses', async ({ page }) => {
  await page.route('**/motion/shinrai-brand-film.mp4', route => route.fulfill({ status: 503, body: 'Temporarily unavailable' }));
  await page.goto('/about#brand-film');
  await expect(page.getByRole('alert')).toContainText('film could not load');
  await page.unroute('**/motion/shinrai-brand-film.mp4');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await page.getByRole('button', { name: 'Play film', exact: true }).click();
  await expect.poll(() => page.locator('.brand-film video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(false);
  await page.locator('.public-footer').scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator('.brand-film video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
});


test('front page autoplays and repeats continuously while the public feed polls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/community$/);
  const film = page.locator('.cm-home-film video');
  await expect(film).toBeInViewport();
  await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0.1);
  expect(await film.evaluate((video: HTMLVideoElement) => ({ muted: video.muted, loop: video.loop, paused: video.paused }))).toEqual({ muted: true, loop: true, paused: false });
  // Two natural repeats cover multiple feed polling cycles without restarting the media element.
  const repeats = await film.evaluate((video: HTMLVideoElement) => new Promise<number>((resolve, reject) => {
    let previous = video.currentTime;
    let count = 0;
    video.playbackRate = 4;
    const finish = () => { clearTimeout(timeout); video.removeEventListener('timeupdate', observe); video.playbackRate = 1; };
    const observe = () => {
      if (video.currentTime < previous - 1) count += 1;
      previous = video.currentTime;
      if (count >= 2) { finish(); resolve(count); }
    };
    const timeout = setTimeout(() => { finish(); reject(new Error('Film did not loop twice automatically')); }, 12000);
    video.addEventListener('timeupdate', observe);
  }));
  expect(repeats).toBe(2);
  expect(await film.evaluate((video: HTMLVideoElement) => video.paused)).toBe(false);
  await expect(page.locator('.cm-report').first()).toBeAttached();
  await page.screenshot({ path: '.tools/screenshots/front-page-film-desktop.png', fullPage: false });
});
