# Historical Phase 6 verification

Current release: [VERIFICATION.md](VERIFICATION.md).

# SHINRAI verification through Phase 6

Updated on 25 September 2026. Phase 6 was checked against the running local application. The earlier full application comparison was performed on 20 September; Phase 5 also verifies field evidence and work state across an API restart and MongoDB reconnect.

## Completed checks

| Check | Result |
| --- | --- |
| npm run typecheck | PASS: frontend and backend |
| npm run build / launcher build | PASS: compiled API and Vite frontend; 1,537 modules |
| npm test | PASS: 39 authentication, complaint, intelligence, field-work and administrator integration tests using isolated real MongoDB databases; intelligence tests use the real Python service |
| npm run test:ai | PASS: 5 test groups covering all categories, hints, negation, urgency and similarity |
| npm run test:e2e | PASS: all 12 Chrome tests in the Phase 6 full run |
| Full application restart | PASS: analysis, department routing, SLA deadline, parent association, history, distinct counts and session remained identical |
| AI health | HTTP 200 at http://127.0.0.1:8000/health; development_fallback, trained_model=false, phase 4 |
| API health | HTTP 200 at http://127.0.0.1:4000/api/health; MongoDB connected, phase 6 |
| Frontend proxy | HTTP 200 at http://localhost:5173/api/health; MongoDB connected, phase 6 |
| Visual review | Desktop/mobile analysis result, urgency gauge, routing, duplicate cards and safe match dialog inspected |

## Phase 6 coverage

Seven administrator integration tests cover protected reads, strict filters and date validation, empty metrics, idempotent verification, opposing review races, rejection/rework/resubmission, preserved private review evidence, missing evidence, linked citizen counts/status filters, audited department and priority edits, access revocation, escalation markers, SLA versions/replays/stale edits, no retroactive deadline changes, independent-issue aggregation arithmetic, IST dates, literal search and priority/SLA sorting. A real-Python regression confirms administrator overrides survive reanalysis. Review decisions, files and work state also survive an isolated API restart and MongoDB reconnect.

Two Phase 6 Chrome scenarios cover the real citizen-to-officer-to-admin review loop, fresh after evidence following rejection, protected archived photos, forbidden officer verification, a committed verification with a lost response and identical retry, no duplicate review history, automatic citizen count refresh for parent and linked reports, actual metric deltas, chart interaction, filters and mobile overflow. SLA UI saving/reload is exercised with the original rule restored afterward. An injected analytics outage displays an error and recovers on a real API retry. Existing role, complaint, analysis and field-work scenarios remain passing.

Screenshots: `.tools/screenshots/phase6-dashboard.png`, `phase6-verification.png`, `phase6-queue-mobile.png`, `phase6-analytics-mobile.png`, `phase6-sla.png`. Desktop/mobile screenshots were inspected; mobile chart sizing was subsequently improved for legible axis labels. The focused final browser check passed responsive chart sizing, keyboard counts, open/high-priority metric links, matching queue counts and mobile overflow, with no browser runtime errors. Automated test photos are tiny format fixtures, not evidence of real civic repairs. Operational percentages are calculated from local records and do not represent field performance.

Recharts installation was blocked; the automatic approval service returned HTTP 404 before the escalated install ran. Local React/SVG charts provide working live analytics, keyboard/hover counts and a daily table. No downloaded chart dependency is claimed.

## Backend and Python coverage

Phase 5 adds six integration tests covering admin-only assignment, completed analysis, root eligibility, department and active-officer checks, unassigned officer privacy, concurrent assignment retries, stale/modified command rejection, acceptance versus reassignment, removal of previous officer access, enforced before-photo/start-work/after-photo order, work notes, required resolution evidence, rejection of direct officer closure, distinct resolution submission history on retries, field image access, evidence replacement cleanup, and actual filtered task/workload/SLA counts. Work status, notes, resolution, timestamps and exact image bytes survive API restart and MongoDB reconnect.

Existing authentication, roles, registration, revocation, seeding, complaint validation, private media, byte ranges, upload cleanup, submission retries, search and pagination continue to pass.

New integration coverage exercises the actual Python HTTP service: classification differing from the citizen hint, preserved original category, variable scores, configured department routing, deadline arithmetic, atomic analysis/history completion, duplicate geography and text scores, safe summaries across citizen accounts, repeated/concurrent association, unique citizen counts, refusal to reparent an existing group, self/arbitrary-link rejection, distance-only/text-only negatives, resolved/old report exclusion, AI outage with saved report and retry, concurrent job claims, expired-lease recovery, explicit legacy-report analysis, and missing routing configuration.

The 25 September follow-up adds regressions for match ordering (similarity, then distance), changed candidate coordinates/category/status, and association eligibility during reanalysis or after joining/owning a group. The two new integration tests reproduced failures against the previous build, then passed with the shared preview/link eligibility checks. Both TypeScript projects and all five Python test groups passed again. The local launcher reopened the existing database and built the frontend successfully without downloading dependencies or models.

Pure Python checks cover all eight specific categories plus Other/hint fallback; confidence limitations; simple negated accidents; bounded and variable urgency; real contribution explanations; synonym/case normalization; and insufficient/unrelated text negatives. No downloaded model or external inference API is used.

## Browser coverage

The Phase 5 browser scenario exercises a real citizen submission and AI routing, admin assignment, officer acceptance, required before evidence, work notes, after evidence and resolution submission. A controlled upload failure retains the selected file. A resolution request is committed on the real API and its response deliberately lost; retrying returns the same submission without duplicate history. The citizen can read the resulting field evidence and pending verification record, and an admin can inspect it. Completed counts do not increase before verification. Desktop/mobile screens are captured under `.tools/screenshots/phase5-*`. Screenshot review prompted additional panel padding; the focused field-work scenario passed again after that adjustment, including a check that the mobile sidebar is fully closed. Test photos are small format fixtures, not actual repair evidence.

The nine workflows cover demo roles, registration/account sessions, mobile shell, full submission with image evidence and analysis, saved report details/search/counts, GPS success/denial and manual/map input, retained form/files during submission failure, cross-account safe duplicate preview, Escape/focus restoration, association/reload, and different issue descriptions producing different priorities/departments with explanations. The added workflow checks failed match lookup without a false empty result, successful retry, visible association failure from the preview dialog, focus restoration, successful association retry, distinct counts, and no reparenting choices on the root. The analysis and duplicate workflow uses the real API, MongoDB and FastAPI service.

Map tile requests use a tiny local fixture in automated tests so external network availability does not affect form assertions. Outage tests deliberately substitute only the request failures under test; subsequent retries reach the real API. Test accounts/reports are local fixtures, not genuine civic incidents; the shared demo citizen receives no automatically seeded complaint dataset.

Screenshots are in the ignored `.tools/screenshots` directory. The previous Phase 2 checks also verified actual WebM preview/upload/playback and exact image bytes across restart; the upload pipeline remains in place.

## Environment observations

Integration test files now run sequentially after starting three temporary MongoDB instances concurrently caused a Windows MongoDB startup failure. A Playwright trace file was briefly locked under OneDrive; the HTTP-only privacy probe now uses an API request context and the final full browser run passes.

One full-launcher restart attempt lost its MongoDB connection after initial readiness. A diagnostic relaunch reopened the same stored data successfully; the restart comparison and all browser tests subsequently passed. The cause of that single startup failure was not established. Startup logs are retained under `.tools`; no database reset was performed.

The existing Windows launcher compiles backend TypeScript and serves the compiled frontend, avoiding the previous tsx/native live-scan failures. It now also starts the Python service and checks its readiness. An AI service failure after startup leaves the complaint API running; jobs fail with a retry message rather than deleting saved reports. Interrupted RUNNING jobs become reclaimable after 90 seconds.

Leaflet remains unavailable from the earlier approval-service download failure; the existing OSM coordinate picker is retained. External map tiles may be blocked in the agent environment, with GPS/manual entry still available.

## Limits and reproduction

The classifier is an English keyword-rule fallback; confidence is rule support, not measured model accuracy. Similarity uses weighted normalized tokens and bigrams, not SBERT. There is no image/video recognition. Density is an explicitly labeled activity proxy. Duplicate association is optional, and structural changes assume the single local API process. The 200-candidate inspection limit and best-10 display limit are documented.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:ai
npm.cmd run dev
```

With the app running, in a separate terminal:

```powershell
npm.cmd run test:e2e
```

See [DEMO.md](DEMO.md) and [PHASE5.md](PHASE5.md) for the demonstrations and [ARCHITECTURE.md](ARCHITECTURE.md) for APIs and execution details. Administrator verify/reject controls, final closure and operational analytics are available; see [PHASE6.md](PHASE6.md).

The Phase 6 full restart comparison exposed SLA seed writes changing updatedAt without a rule edit. Seeding now sets timestamps only on insertion, and the seed regression compares complete saved rule records after a second seed. Complaint records and all current/archived review image hashes were unchanged during the comparison.

Final full-launcher restart: PASS for SHN-1033 and linked SHN-1034, both review decisions, exact hashes for three retained work images, local/root status, deadlines and complete SLA rule metadata. The seeding timestamp regression and the updated administrator open-filter checks passed their focused suites after the full 39-test run. The app remains running at http://localhost:5173 with a phase-6 healthy API and connected MongoDB.
