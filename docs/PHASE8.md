# Phase 8: video screening and human review

Admin **Video reviews** accepts MP4/WebM, 1-60 seconds, up to 20 MB. Provide camera ID, location, coordinates and recorded time (the input is UTC). The **Use synthetic traffic demo** button loads a bundled, explicitly labelled short synthetic traffic animation. No external footage is downloaded.

The browser decodes approximately two frames per second, resizes them to 32 x 18 grayscale samples and uploads those samples with the original video. Express validates bounded frame counts, lengths, increasing timestamps and clip coverage. A durable job sends samples to FastAPI `/accident/screen`.

The Python fallback removes uniform brightness shifts, measures spatial motion and abrupt changes, then returns candidate timestamps, motion scores and explanations. Static content and uniform fades can return no candidates. The UI allows jumping to candidates and watching the original private video.

**No trained accident model is installed.** No vehicle, injury or collision recognition occurs. Sparse samples can miss brief incidents, and camera motion or scene edits can trigger candidates. A motion score is not accident probability or validated accuracy. No candidates does not establish safety. The server trusts admin-supplied frame content after validation; it does not independently decode the video or prove sample/video correspondence. A future trusted server decoder and evaluated model are needed for actual accident detection.

## Review and delivery

A person watches the footage and confirms or dismisses it with notes. A confirmed incident can generate a separate **Send in-app alert** action. The database saves the review, alert notes, reviewer name, timestamps and command receipts. Concurrent/stale actions are rejected; identical retries return the committed result.

Confirmed alerts are delivered to active administrators and active officers in departments configured for Accident. Officers receive the notification summary; footage and review remain admin-only. The sender sees queued delivery, not an invented emergency response. No external emergency dispatch, SMS or government integration exists.

Uploaded media and extracted samples survive analysis failure. Retry requeues the saved incident. Expired processing leases are reclaimable after restart. Upload retries use a UUID and content hash to prevent duplicate records. Private video streaming supports byte ranges; upload signature checks are not complete malware or media validation.

## API (administrator only)

| Method | Endpoint | Behavior |
| --- | --- | --- |
| POST | /api/cctv/analyze | Bounded multipart metadata + video; UUID/content retry protection |
| GET | /api/cctv/incidents | Paginated all/pending/confirmed/dismissed/failed views |
| GET | /api/cctv/incidents/:id | Saved state, result and review |
| GET | /api/cctv/incidents/:id/video | Private footage stream |
| POST | /api/cctv/incidents/:id/retry | Requeue failed analysis |
| POST | /api/cctv/incidents/:id/action | requestId, expectedVersion, CONFIRM/DISMISS/ALERT, notes |

Backend tests use explicit signature fixtures for storage validation and synthetic frame arrays for analysis. The browser test separately loads the real playable synthetic WebM and sends its actually decoded frames through the live API and Python service.
