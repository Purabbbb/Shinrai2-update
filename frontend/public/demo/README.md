# Synthetic traffic sample

`synthetic-traffic.webm` is an original procedural animation made for SHINRAI with browser canvas/MediaRecorder. It contains moving rectangles and an obvious spatial flash, not real traffic or an accident. Its visible title and footer identify it as synthetic. It is bundled to keep demonstrations independent of browser recording support.

Regenerate with `node scripts/generate-demo-video.mjs` from the project root while the frontend runs locally (Chrome and the development Playwright dependency are required). This is not a training/evaluation dataset. The real video frames are decoded and screened on upload just like user-selected footage.
