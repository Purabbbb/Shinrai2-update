# Assignment and resolution verification

Current community extension: [COMMUNITY.md](COMMUNITY.md) and [VERIFICATION_COMMUNITY.md](VERIFICATION_COMMUNITY.md). Earlier privacy descriptions below refer to operational APIs; original reports and uploads are now public through the community API.

Checked locally on 25 September 2026. The running app is at http://localhost:5173; API port 4000, AI port 8000, persistent local MongoDB port 27018.

| Check | Result |
| --- | --- |
| TypeScript checks | PASS for frontend and backend |
| Application build | PASS for backend and frontend; final frontend build contains 1,549 modules |
| Backend integration tests | PASS: 56 tests against isolated real MongoDB databases |
| Extended review guard | PASS: focused resolution suite rerun, including rejection followed by attempted direct closure and corrected resubmission |
| Browser regression scenarios | PASS: all 15 distinct scenarios in two sequential groups; new resolution scenario repeated after presentation fixes |
| Optional gateway adapters | PASS with a local HTTP test gateway for email, SMS and WhatsApp; no real provider contacted |
| Compose files | Parsed successfully as YAML; container execution NOT RUN |
| Running services | API, frontend and AI HTTP 200; API reports database connected |

The new backend suite verifies immediate admin notifications at creation, role-only assignment, current officer ownership, stale/concurrent commands, deactivated officers, optional notes, private proof images, file cleanup on concurrent retries, linked citizen status/privacy, API/Mongo reconnect persistence, and a reassignment-versus-resolution race. Direct and verified closure both notify admins and citizens without duplicate closure notices. Pending and rejected reviews cannot be closed through the direct endpoint.

External delivery checks exercise authenticated gateway payloads and stable idempotency keys, provider failure/retry, atomic lease recovery, retry exhaustion, protected failed-job retry and cancellation after consent changes. These validate the queue and adapter contract, not carrier delivery or a live email/SMS/WhatsApp account.

The browser resolution scenario uses three separate authenticated contexts. It observes a newly submitted complaint on an already-open admin dashboard, assigns an officer, observes the citizen/officer dashboards update, resolves with proof, deliberately loses the committed response and retries. Exactly one resolution event and notification per recipient remain saved. The dashboards move the issue to resolved sections without manual reload. Invalid proof disables submission until corrected or explicitly removed.

All prior browser workflows also passed: authentication/registration, responsive pages, report submission and private evidence, form retention on errors, GPS/map input, duplicate matching/association, formal field work, administrator rejection/resubmission/verification, SLA editing, dashboard error recovery, maps, notification read persistence, officer administration and video review/alerts.

Desktop workflow and mobile closure screenshots were inspected in `.tools/screenshots/assignment-notification-board.png` and `.tools/screenshots/direct-resolution-mobile.png`. Test proof is a tiny synthetic PNG; map tiles are stubbed during browser tests. These images verify presentation, not real repair evidence or external tile availability.

Reproduce with the app running and without a competing frontend build:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npx.cmd playwright test tests/e2e/admin.spec.ts tests/e2e/connected.spec.ts tests/e2e/work.spec.ts tests/e2e/resolution.spec.ts
npx.cmd playwright test tests/e2e/auth.spec.ts tests/e2e/complaints.spec.ts tests/e2e/intelligence.spec.ts tests/e2e/resolution.spec.ts
```

Browser checks intentionally add test accounts/reports to the local demo database. Keep them out of a public production database. Public hosting, Docker execution, contact verification UI and real provider delivery remain unvalidated/unconfigured as described in [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md) and [DEPLOYMENT.md](DEPLOYMENT.md).
