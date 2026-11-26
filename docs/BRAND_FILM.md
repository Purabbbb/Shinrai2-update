# SHINRAI brand film: Your city. Your move.

The finished film is embedded directly on the front page at **http://localhost:5173** (`/community`), above the report feed. It starts muted and repeats automatically, with no navigation or Play click required under normal browser preferences. The player also remains available on `/about`.

## Delivered media

- `frontend/public/motion/shinrai-brand-film.mp4`: exactly 15 seconds, 1920 x 1080, 60 fps, 900 frames, AVC/H.264 video and original AAC stereo soundtrack; 5,690,466 bytes (about 5.4 MiB).
- `frontend/public/motion/shinrai-poster.jpg`: the static opening poster.
- `frontend/public/motion/manifest.json`: render dimensions, duration, frame count, bytes and audio metadata.
- `.tools/motion-review/contact-sheet.jpg`: six storyboard frames for review.

The MP4 uses a fast-start layout so metadata is available before the full file downloads. It is a standalone video, not a screen recording of the app or an animation that requires JavaScript to export. All graphics and audio were generated locally; no stock footage, music download, external render service or new runtime dependency is used.

## Creative sequence

| Time | Scene |
| --- | --- |
| 0.00-2.70 | Oversized kinetic typography: A better city starts with you. An olive shield and gently moving civic symbols establish the identity. |
| 2.70-5.35 | See it. Say it. A floating report card, illustrated street, terracotta issue pin and submission confirmation. |
| 5.35-8.15 | One voice. Shared purpose. Community nodes connect; a neighbour and an official team reply. |
| 8.15-11.45 | Progress. In plain sight. An illustrated road repair reveal, Reported/Assigned/Resolved milestones and a drawn completion check. |
| 11.45-13.05 | A fast typographic sequence: Report. Connect. Resolve. |
| 13.05-15.00 | SHINRAI brand signature and From concern to completion, with a light transition back to the opening. |

The instrumental score combines a soft electronic pulse, plucked harmonics, transition swells and a closing chime. The visuals are illustrative brand storytelling; the staged report, comments and repair are not records of actual field work.

## Landing integration

`frontend/src/components/BrandFilm.tsx` uses a single video element so picture and audio stay synchronized. It supplies play/pause, keyboard-operable seeking, mute, full screen, poster and recoverable error handling. Muted looping playback starts when the video is visible. It pauses when scrolled away or the tab is hidden. Reduced-motion and data-saving preferences disable automatic playback; a visitor can still start the film intentionally. Music only becomes audible after choosing the sound control.

`frontend/src/motion.css` supplies the player structure; `theme.css` and `editorial.css` apply the cream/olive presentation across the app. The film source and poster use this palette too. `Landing.tsx` provides the public report/community calls to action and a text description of the film. Community Home embeds the same player above its report list. The old watch link is removed; feed polling preserves the player instance and continuous loop.

## Editable source and reproduction

The motion piece is deterministic and editable:

- `scripts/motion/scene.mjs`: geometry, cards, typography, easings, scene timing and transitions.
- `scripts/motion/sound.mjs`: original stereo synthesis.
- `scripts/motion/mp4.mjs`: AVC/AAC ISO BMFF muxing with a front-loaded metadata box.
- `scripts/render-brand-film.mjs`: local Chrome/WebCodecs renderer, frame export, poster and MP4 output.

With the existing Node dependencies and Chrome installed:

```powershell
npm.cmd run render:film:preview
npm.cmd run render:film
npm.cmd run build --workspace frontend
```

The renderer starts its own temporary loopback server and closes it afterwards. It does not need MongoDB or the app server. Chrome must support Canvas, AVC WebCodecs encoding and AAC for the original audio export. The renderer reports the actual audio mode in the manifest; an encoder without AAC support produces a silent video. The delivered artifact includes verified AAC stereo.

## Verification

The frontend TypeScript check and production build passed. Browser checks cover 15-second duration, 1920 x 1080 decoding, actual non-silent stereo audio, autoplay/mute, keyboard seeking, looping, mobile overflow, reduced-motion behavior, inline playback on Home, error recovery and pausing offscreen. The existing mobile landing/sign-in/workspace scenario also passed. All three focused film scenarios passed, including native full-screen and decoded seek frames; the existing mobile landing/sign-in/workspace scenario passed separately.

Screenshots are in `.tools/screenshots/brand-film-desktop.png` and `brand-film-mobile.png`. Validation used local Chrome at desktop and mobile viewport sizes; physical iOS/Android devices and public hosting were not exercised. For local viewing, start `npm.cmd run dev` and open `/`.




Front-page embedding update: frontend build passed and both focused browser checks passed. The default front page starts playback without a click and completed two natural loops across multiple feed refreshes; the mobile embed has no horizontal overflow and preserves reduced-motion behavior. Screenshots: .tools/screenshots/front-page-film-desktop.png and front-page-film-mobile.png.


Editorial redesign verification: all 21 existing browser workflow tests passed, including all four film scenarios. The player implementation is unchanged. See EDITORIAL_REDESIGN.md for the typography fallback limitation.
