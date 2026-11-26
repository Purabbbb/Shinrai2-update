# Public community verification

Checked locally on 26 September 2026 against the running React web app, Express API, Python service and persistent local MongoDB. The community opens at http://localhost:5173/community.

| Check | Result |
| --- | --- |
| Frontend/backend TypeScript and build | PASS; frontend bundle contains 1,561 modules |
| Backend integration coverage | PASS: all 64 tests; the 8 community tests passed again after the final filter/priority changes |
| Existing browser workflows | PASS: all 15 scenarios in the complete browser run |
| Community filters, navigation and sign-in return | PASS in the complete browser run |
| Expanded community workflow including sharing/media | PASS in the final focused rerun; 17 distinct browser scenarios passed across the full run and this rerun |
| Running services | Frontend/API/AI respond successfully; API reports MongoDB connected |
| Mobile/desktop review | Screenshots inspected at 390px and 1440px; mobile overflow assertions passed |

## What the community tests verify

The backend suite exercises anonymous report and original-media reads before analysis; exclusion of internal evidence/account/work fields; trusted role badges for all three roles; rejected forged roles, invalid input and anonymous mutations; cross-report reply rejection and four-level nesting; concurrent retry deduplication; owner/follower notifications and unsubscribe behavior; idempotent report/comment reactions; own-only bio edits; effective linked status/priority; category/search/nearby filters; and API/Mongo reconnect persistence.

The browser workflow uses dedicated citizens plus separate admin/officer sessions. A citizen creates a report with a synthetic PNG and hashtags; an already-open anonymous feed sees it through polling. It checks the public share-link fallback and photo viewer, following, likes, real assignment, an official reply, a nested citizen reply and comment upvoting. The committed comment response is deliberately lost; retry preserves one saved comment. A follower reads the notification, reloads and keeps its read state. Officer resolution updates the public status. Profile bio, tabs and saved counts are checked against the API.

The other community scenario checks area/category filtering, the empty state, Discover, phone navigation and returning to the community profile after sign-in. Existing scenarios cover authentication, reporting, maps/GPS, upload validation, form retention, duplicate association, assignments, field evidence, verification/rework, SLA settings, outage recovery, video screening/alerts and direct resolution across all role dashboards.

## Visual evidence and limits

Screenshots are stored in `.tools/screenshots/`:

- `community-home-mobile.png` and `community-home-desktop.png`
- `community-create-mobile.png`
- `community-discussion-mobile.png`
- `community-profile-mobile.png`
- `community-discover-mobile.png`

The road illustration is labelled synthetic test evidence. It validates layout/upload/viewing, not a genuine civic incident or repair. Map tiles are stubbed in browser tests. Full-page captures made after scrolling may show sticky headers at the capture scroll position.

These are Chrome desktop/mobile-viewport tests, not an Android/iOS binary or physical-device test. Hardware keyboards, phone share sheets, camera capture, real provider delivery and public HTTPS deployment have not been validated. The existing optional external notification channels remain disabled unless configured. No live messages were sent. Public deployment and community moderation tools are outside this UI extension.

## Reproduce

Start the app with `npm.cmd run dev`, wait for the frontend-ready message, then run:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:e2e
```

Do not build concurrently with browser tests. Tests deliberately create accounts/reports in the local demo database. Rapid full-suite and focused reruns can reach the existing 40-login-attempt/15-minute limit; wait for the limit to reset or restart only your local test instance. Authentication protection is unchanged. Browser test selectors for the new sheets are scoped to the visible dialog and named report photo.

See [COMMUNITY.md](COMMUNITY.md) for the current public data policy and API contracts. Older privacy tests still verify protected operational endpoints; they do not imply that original reports/uploads are private in the community.
