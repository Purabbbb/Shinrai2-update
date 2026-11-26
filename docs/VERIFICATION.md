# Phase 9 verification

Current community extension: [COMMUNITY.md](COMMUNITY.md) and [VERIFICATION_COMMUNITY.md](VERIFICATION_COMMUNITY.md). Earlier privacy descriptions below refer to operational APIs; original reports and uploads are now public through the community API.

> This records the earlier Phase 9 validation. For the current assignment, direct resolution, notifications and regression results, see [VERIFICATION_ASSIGNMENT.md](VERIFICATION_ASSIGNMENT.md).

Updated 25 September 2026. This verifies the local capstone prototype, not a public deployment or model accuracy.

## Automated checks

| Check | Result |
| --- | --- |
| Full application build | PASS: API TypeScript and frontend TypeScript/Vite; 1,546 modules |
| Backend integration suite | PASS: all 48 tests against isolated real MongoDB databases; AI tests use the actual Python HTTP service |
| Legacy SLA compatibility | PASS: focused regression confirms older records without stored workVersion get one breach event, including concurrent retries |
| Python suite | PASS: all 8 tests |
| Browser suite | All 14 scenarios passed across the full run and focused follow-up; details below |
| Runtime health after restart | PASS: API, frontend proxy and AI return HTTP 200, phase 9; no legacy overdue roots remain un-escalated |
| Container/public deployment | NOT RUN: Docker is unavailable on this machine; no public site published |

The final full browser run passed 13 scenarios and hit a five-second load assertion on the citizen's linked-report detail in the administrator workflow. That complete administrator scenario passed on its focused rerun, including rework, final closure, linked citizen counts, archived evidence and analytics. The full build and isolated database suite were also running during the initial browser run; the focused follow-up ran without a competing build. No timeout was relaxed and no application behavior was replaced to make it pass.

## New connected coverage

Backend checks exercise notification delivery/read ownership, concurrent delivery deduplication, preservation of read timestamps, exactly-once breach events per saved deadline, linked/closed exclusions, safe linked-citizen destinations, map redaction/rounding/filtering, video validation/private byte ranges, UUID/content replay rules, real Python static-versus-motion results, outage/retry, concurrent review/alert commands, synthetic dataset idempotence and evidence, officer provisioning/role checks/stale edits/active-work protection, and fresh non-demo configuration/administrator bootstrap.

Python checks cover existing text/category/urgency/similarity behavior plus static/fade rejection, content-dependent motion candidates and malformed frame/timestamp rejection. The additional compatibility check reflects 18 older local reports found without a stored workflow version; escalation now treats a missing version as zero without losing the conditional update fence.

The new Chrome scenarios exercise the actual map/list/density controls, category selection, mobile overflow, notification read/reload, field account creation/deactivation, and a playable bundled synthetic WebM through browser frame extraction, saved upload, real motion screening, human confirmation and in-app alert delivery. The alert response is deliberately lost after the server commits; retry still produces one alert. There are no injected classification/motion results.

Earlier browser coverage includes authentication, registration, roles, report/evidence/GPS/map submission, retained forms during failures, real duplicate preview/association, officer assignment/work/evidence, administrator rejection/resubmission/closure, operational charts, SLA edits and error recovery. Earlier detailed evidence is retained in [VERIFICATION_PHASE6.md](VERIFICATION_PHASE6.md).

## Visual and data checks

Desktop/mobile map, notification and video pages were inspected from screenshots in `.tools/screenshots/phase9-*`. Automated map tests substitute tile images to avoid depending on external network access; those screenshots establish layout/controls, not tile-provider availability. The final live-browser check verified private video playback after restart, zero JavaScript errors and mobile overflow. External OpenStreetMap tiles failed to load in this environment (0 of 12); the explicit unavailable-tile message, saved markers and all 27 demo roots remained usable. A final focused check confirmed failed tile images are hidden cleanly and the mobile layout has no horizontal overflow. The synthetic clip is visibly labelled and all 30 showcase records have demo identifiers. Seed loading preserves existing work and only fills missing uniquely keyed records.

Full restart comparison: PASS. All 30 showcase complaint documents, hashes of 20 illustrated evidence files, the reviewed/alerted video and its exact media bytes, and three read notification records remained identical. The earlier SHN-1033/SHN-1034 group also preserved both review decisions, three archived image hashes, effective status, deadlines and SLA configuration.

One immediate restart attempt hit a local MongoDB connection refusal before API readiness. A subsequent launcher start recovered the same persistent database without deletion or reseeding/resetting reports; the comparisons above passed after recovery. MongoDB diagnostic logs are in `.tools/dev.stderr.log`. This observation is not a claim that every possible startup failure has been eliminated.

## Limits

Text uses English rules and weighted token similarity; video uses a grayscale motion heuristic on admin/browser-provided samples. Neither is a trained/evaluated accident model. Sample/video correspondence is not independently decoded on the server. Test photos/signature fixtures, illustrated demo evidence and procedural video are synthetic, not field repairs or genuine incidents.

Map density counts the displayed independent reports (up to 500), not population or measured danger. Maps use local React/OpenStreetMap controls and analytics use SVG charts; the earlier Leaflet/Recharts installs were blocked by the dependency approval service (HTTP 404). Notifications and escalation are in-app only. Single-process coordination, external dispatch, identity recovery and public operating procedures remain deployment considerations described in [DEPLOYMENT.md](DEPLOYMENT.md).

## Reproduce

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run test:ai
npm.cmd run dev
```

With the local app running, in a separate terminal:

```powershell
npm.cmd run test:e2e
```

Use a local/test database for the browser suite: it intentionally creates accounts, synthetic reports and reviewed videos. It is not a load test. Do not present these checks as benchmark accuracy or a guarantee of production reliability.
