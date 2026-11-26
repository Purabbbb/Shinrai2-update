# SHINRAI architecture

The new public community interface, APIs and exact visibility rules are in [COMMUNITY.md](COMMUNITY.md). Every original report is public; field evidence, operational notes and account contacts retain role-based protection.

## Implemented prototype architecture

```mermaid
flowchart LR
    Browser[Responsive React web app] -->|same-origin REST + session cookie| API[Express TypeScript API]
    API --> Mongo[(MongoDB)]
    API --> AI[Python FastAPI inference service]
    API --> Media[Original uploads and protected work evidence]
    AI --> Classifier[Classification and urgency]
    AI --> Similarity[Text similarity and geographical matching]
    AI --> CCTV[Grayscale motion screening / human review]
```

The browser never connects directly to MongoDB. Express owns authentication, permissions, validation, persistence, the complaint lifecycle, and AI orchestration. AI modules provide predictions and explanatory metadata; they do not decide user permissions or close complaints.

The Phase 2 location picker uses OpenStreetMap tiles with a small React implementation. Leaflet installation was rejected by the dependency approval service (HTTP 404 deployment error), so the picker keeps a replaceable coordinate interface for a later Leaflet migration. Community maps, clustering and density are connected in Phase 7; Phase 6 operational charts use local React/SVG components because the Recharts install also hit the approval-service HTTP 404. UI building blocks in `components/ui.tsx` use React, Tailwind, shared CSS, and Lucide icons.

## Folder structure

```text
SHINRAI/
├── frontend/
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── components/       # Brand, feedback, and SVG illustration
│   │   ├── hooks/            # Authentication and resource requests
│   │   ├── layouts/          # Shared role workspace shell
│   │   ├── pages/            # Landing, auth, dashboard, account, roadmap
│   │   ├── services/api.ts   # Same-origin API client and error handling
│   │   ├── types/            # Frontend contracts and role helpers
│   │   ├── App.tsx           # Route tree and role guard
│   │   ├── main.tsx
│   │   └── styles.css
│   ├── vite.config.ts
│   └── package.json
├── backend/
│   ├── src/
│   │   ├── middleware/auth.ts
│   │   ├── models/           # Users, departments, officers, SLA rules
│   │   ├── routes/           # Auth and protected portal APIs
│   │   ├── services/         # Password hashing and demo seed
│   │   ├── utils/errors.ts
│   │   ├── app.ts            # Express setup, headers, API, static build
│   │   ├── config.ts
│   │   ├── index.ts          # Database connection and server lifecycle
│   │   └── seed.ts
│   ├── tests/
│   └── package.json
├── ai-service/
│   ├── app/
│   │   ├── classifier/      # Rule-based classification
│   │   ├── urgency/
│   │   ├── duplicate/
│   │   ├── accident/
│   │   └── main.py          # Classification, urgency, similarity and health
│   └── requirements.txt
├── scripts/dev.mjs          # Compiles and starts MongoDB, API, and frontend
├── scripts/frontend.mjs     # Shared Vite build, preview, and live-editing commands
├── tests/e2e/auth.spec.ts
├── uploads/                 # Private image/video evidence
├── docs/
├── .env.example
├── docker-compose.yml
├── package.json
└── README.md
```

Runtime-only `.data/` stores the persistent development database and signing secret. `.cache/` stores the local MongoDB binary. These are not application source.

The default local launcher runs compiled backend JavaScript and the compiled frontend with an API proxy. This avoids Windows failures in the runtime TypeScript loader and native dependency scanner. Startup prints each stage, waits for valid backend health and frontend responses, and reports a failed child process immediately. Restart the launcher to apply source changes; the separate frontend development command supports Vite live editing.

## Frontend routes

| Route | Access | Current behavior |
| --- | --- | --- |
| `/`, `/community` | Public | Mobile-first public report feed |
| `/about` | Public | Previous landing page and connected workflow |
| `/community/reports/:id` | Public | Report, media, timeline and discussion; sign-in required to participate |
| `/community/report` | Citizen | Public report submission with upload grid and GPS/map/manual location |
| `/community/grievances`, `/community/discover` | Public | Report filters and actual category counts |
| `/community/profile`, `/community/profile/:id` | Own/public | Profile, bio, reports and comments |
| `/community/notifications` | Authenticated | Own notification center |
| `/login` | Public | Citizen/officer credential sign-in; `/admin/login` is the administrator form |
| `/register` | Public | Citizen registration |
| `/roadmap` | Public | All nine phases and current release |
| `/citizen` | Citizen | Redirect to dashboard |
| `/citizen/dashboard` | Citizen | Actual complaint counts, recent reports, and submission activity |
| `/citizen/report` | Citizen | Validated report, evidence previews, GPS/map/manual location |
| `/citizen/complaints` | Citizen | Own reports with search, category/status filters, sorting and pagination |
| `/citizen/complaints/:id` | Citizen | Authorized case workspace: analysis, matches, evidence and history |
| `/citizen/complaints/:id/analysis` | Citizen | Actual job progress, results, retry and duplicate association |
| `/citizen/account` | Citizen | Own profile and session information |
| `/officer` | Officer | Redirect to dashboard |
| `/officer/dashboard` | Officer | Department, real task statistics and searchable queue |
| `/officer/tasks` | Officer | Assigned task queue and filters |
| `/officer/complaints/:id` | Assigned officer | Acceptance, work notes, before/after evidence, resolution submission |
| `/officer/account` | Officer | Own profile and session information |
| `/admin` | Admin | Redirect to dashboard |
| `/admin/dashboard`, `/admin/analytics` | Admin | Complaint metrics and activity/category/department/priority/status charts |
| `/admin/directory` | Admin | Database account counts and directory |
| `/admin/complaints`, `/admin/complaints/:id` | Admin | Filtered queue and complete complaint/review workspace |
| `/admin/verification` | Admin | Pending resolution reviews |
| `/admin/sla` | Admin | Live deadline monitoring and target configuration |
| `/admin/account` | Admin | Own profile and session information |
| `/admin/assignments` | Admin | Department-matched assignment and unaccepted reassignment |
| `/admin/assignments/:id` | Admin | Complaint, work history and submitted evidence inspection |
| Unknown paths | Any | Explicit not-found screen |

Anonymous users can browse community routes; protected role routes send them to login. An authenticated user requesting a different role's portal sees an access explanation and a link to their own workspace. The API independently enforces the same roles.

All roles have `/{role}/map` and `/{role}/notifications`. Admins have `/admin/cctv` and `/admin/cctv/:id` for uploaded video screening/review. Directory also provisions officer accounts.

## Implemented REST API

Responses use JSON except logout (204) and authenticated evidence streams (including byte ranges). Errors use `{ message, errors?: [{ field, message }] }`. Password hashes and session versions are never returned. Authenticated requests use the `shinrai_session` HttpOnly cookie; `fetch` must include credentials.

| Method | Endpoint | Access / purpose |
| --- | --- | --- |
| GET | `/api/health` | Public; database readiness, phase, demo flag |
| GET | `/api/auth/demo` | Public; returns the demo-enabled flag only, never credentials |
| POST | `/api/auth/register` | Public; `{ name, email, password }`, citizen only |
| POST | `/api/auth/login` | Public; `{ email, password }` |
| GET | `/api/auth/me` | Authenticated; current account |
| POST | `/api/auth/logout` | Clears cookie and revokes existing account sessions |
| GET | `/api/citizen/summary` | Citizen or officer personal workspace; own counts and recent five reports |
| POST | `/api/complaints` | Citizen only; JSON or bounded multipart submission |
| GET | `/api/complaints` | Citizen own reports; admin all reports; validated search/filter/pagination |
| GET | `/api/complaints/:id` | Citizen owner, assigned active officer or admin; ID or Mongo ObjectId lookup |
| GET | `/api/complaints/:id/media/:mediaId` | Same ownership check; operational media stream with range support (originals also have public community URLs) |
| GET | `/api/officer/summary` | Active officer; own department and real work statistics |
| GET | `/api/admin/summary` | Admin only; account counts and directory |
| GET | `/api/departments` | Authenticated directory |
| GET | `/api/officers` | Admin only; officer profiles |
| POST | `/api/complaints/:id/analyze` | Citizen owner/admin; queue/retry analysis; optional `{refresh:true}` |
| GET | `/api/complaints/:id/similar` | Citizen owner/admin; safe summaries of identified matches |
| POST | `/api/complaints/:id/upvote` | Citizen owner; `{parentComplaintId: "SHN-..."}` associates this report with an eligible match |
| GET | `http://127.0.0.1:8000/health` | Local inference service and development-fallback metadata |

Successful registration returns 201 and signs the citizen in. Login returns 200. Invalid input returns 400, invalid sessions/credentials 401, denied roles/origins 403, duplicate emails 409, oversized requests 413, and throttled authentication 429. Unique email indexes prevent registration races from creating duplicate accounts.

Phase 6 administrator endpoints are documented in [PHASE6.md](PHASE6.md).

## Additional implemented APIs

| Module | Endpoints | Implementation phase |
| --- | --- | --- |
| Officer administration | `POST /api/officers`, `PATCH /api/officers/:id` | 9 |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/:id/read` | 7 |
| CCTV | `POST /api/cctv/analyze`, `GET /api/cctv/incidents` | 8 |

Citizen ownership and officer assignment ownership are enforced on complaint details and evidence. The general complaint list returns personal reports to citizens and officers, and all reports to admins. Officers use their dedicated task queue for assigned work. See [STAFF_WORKSPACES.md](STAFF_WORKSPACES.md) for dual workspace access and officer provisioning. Administrator-only verification remains available. Assigned officers and admins can also directly resolve eligible open work; pending or rejected reviews retain their verification requirements. See [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md) for the current endpoints, status contract and channel adapters.

## Session and access design

- Node scrypt derives a password hash from a unique random 16-byte salt. Verification uses constant-time comparison.
- JWT uses HS256 with fixed issuer and audience, an eight-hour expiry, user ID, and session version. Browser storage does not receive the token.
- Every protected request reloads the user and checks active state, demo availability, current session version, and role.
- Logout increments `sessionVersion`, revoking existing JWTs for the account.
- SameSite=Lax cookies and a configured browser-origin allowlist protect browser mutations. Local dev uses the Vite same-origin proxy.
- Login and registration share a per-IP 40-attempt/15-minute limiter. JSON bodies have a 32 KB limit; authenticated multipart requests have a 36 MB total limit. Submissions are limited to 60 per IP per hour. Security headers are configured with Helmet.
- `DEMO_MODE=false` prevents seeded demo accounts from authenticating, even if those accounts remain in MongoDB.

Own bio editing is available in Community Profile. Password recovery, credential/name editing and external identity providers are not implemented. Deployment preparation is described in DEPLOYMENT.md; public hosting has not been performed.

## Complaint submission and storage

The client sends `clientRequestId` (UUID), title, description, optional category/hashtags, and location. Multipart requests serialize location as JSON and attach optional `images` (up to three) and `video` (up to one). JSON requests support reports without evidence. Location requires a landmark, finite latitude/longitude, and GPS/MAP/MANUAL source. GPS accuracy is optional.

Node parses bounded multipart data using its built-in FormData support after authentication and rate limiting. Files must meet MIME, extension, basic file-signature, size, and count checks. Limits are 5 MB per JPEG/PNG/WebP image and 20 MB per MP4/WebM video. These are format checks, not full decoder validation or malware scanning; playback depends on browser codec support. Files use generated UUID names and exclusive creation inside the upload directory. User-supplied filesystem paths are never used.

A unique citizen/submission-reference index and normalized content hash make retries idempotent. A successful new report returns 201; an identical replay returns 200 with the same ID; a changed replay returns 409. Failed writes and losing concurrent retries clean up their newly created evidence. The initial submission event is embedded and saved with the complaint.

List query parameters: `search` (literal ID/title/landmark match, max 100 characters), `category` (including Uncategorized), `status`, `sort=newest|oldest`, `page` (starting at 1), and `limit` (1-50, default 10). Ownership filtering is combined with every query. Inaccessible complaints return 404 to other citizens. Original uploads have public community URLs; internal work/review evidence does not. AI_ANALYZED is set only after successful analysis; Phase 5 adds validated transitions through assignment, acceptance, work and verification submission.

## Phases 3 and 4 execution

The launcher starts Python/FastAPI on loopback port 8000 before Express. A stateless `/classify`, `/duplicates`, `/urgency` API performs deterministic calculations. Express validates all inference responses and owns data access, routing, history, deadlines and job state. The browser never sends other citizens' data to an external service.

A new complaint is committed with `analysisState=PENDING`. One background worker claims the oldest eligible job atomically with a UUID token and a 90-second lease. It persists actual stages (CLASSIFYING, DUPLICATES, URGENCY, ROUTING), then commits analysis, routing, AI_ANALYZED status and history together. Lease-token conditions prevent stale workers from committing over a later attempt. An interrupted job is reclaimed after expiry; a normal failure stays FAILED for explicit retry. The failure does not remove the report or evidence. A runtime AI-service exit leaves the web app and complaint API available.

Routing uses a unique configured department category match. It never fabricates an officer assignment. Missing or ambiguous mappings and missing SLA rules produce explicit warnings and null routing/deadline fields. Refresh records an ANALYSIS_REFRESHED event; ordinary repeated analyze requests do not rerun completed jobs.

Duplicate candidate selection uses MongoDB geospatial proximity, an age window, open status, and older independent reports. The Python service compares normalized tokens and phrase overlap, using category consistency and a configurable score threshold. At most 200 nearest candidates are compared; truncation is disclosed and up to 10 matches are retained. Text similarity is not a claim of semantic model accuracy.

Only an owner/admin can request matches for a complaint. Match summaries contain category, status, department, date, counts, distance and similarity, not the other citizen's title/description, identity, precise coordinates or media. Operational detail/media endpoints require owner, assigned active officer or admin access. Separate community detail/media endpoints deliberately publish original report fields and uploads. The View existing complaint dialog renders this safe summary; owners can also open their own original report.

Saved matches are rechecked against current category, coordinates, status, age and root eligibility before preview and association. Results sort by descending similarity, then ascending current distance, then ID. Reports undergoing analysis, already linked reports, and roots with associated reports have no association choices. The analysis result count is a historical snapshot; eligible choices can decrease as reports change. A lookup failure displays an explicit retry state, and an association failure closes the preview so the error remains visible. Conflict responses refresh the candidate list.

Add my report updates only the requesting citizen's existing complaint. The parent must be an identified, older, nearby, open root report. Self-links, arbitrary IDs, cycles, reparenting, and joining a root that already has child reports to another root are rejected. Repeating the same association is idempotent. A process-local queue serializes structural changes for the single local API instance. Link and history are committed in one document; group report counts and distinct citizen support counts are derived from current links. There is no mutable cross-document counter to drift after a crash. Scaling beyond one API instance needs shared coordination.

## Phase 5 execution

See [PHASE5.md](PHASE5.md) for field routes, payloads, transition requirements and demo steps. The new `routes/work.ts` and `services/work.ts` implement admin assignment and officer updates. `services/complaintAccess.ts` shares the owner/assigned-officer/admin read policy. Status, work evidence metadata, retry receipts and history commit in one version-checked complaint update. Resolution submission records RESOLUTION_SUBMITTED and VERIFICATION_PENDING together, leaving the complaint open. Phase 6 now adds the administrator review endpoint for final closure or rework.

## Phase 6 execution

See [PHASE6.md](PHASE6.md) for routes, exact metric definitions, constraints and demonstration steps. `routes/admin.ts` implements the queue, details, configuration and administrator mutations. `services/analytics.ts` computes all-time root metrics and IST daily trends in MongoDB. `services/complaintQueries.ts` shares derived priority ordering, deadline filters and linked-report effective workflow lookups.

Review snapshots, state changes, work version increments, events and retry receipts commit atomically through `commitWork`. Competing review decisions cannot both win. Media authorization includes archived review images. Successful image replacement only removes a prior file if no review references it. Root/child outcome consistency uses read-through state rather than a cross-document status update.

React admin pages consume real APIs through `useResource` polling every 3 seconds when visible and on window focus. Background refresh retains the previous successful data; forms preserve unsaved values. Admin command retries retain their exact UUID/version payload after a lost response. Auth roles remain enforced by Express, not only frontend guards. Local React/SVG charts replace the unavailable Recharts dependency; no external chart API is called. Notifications and automatic in-app escalation are connected. Distributed push delivery remains outside the single-process prototype.

## Connected delivery and video pipeline

Phase 7: [map privacy, filters, notification APIs and SLA worker](PHASE7.md). Phase 8: [bounded frame sampling, actual motion screening, review APIs and limitations](PHASE8.md). Phase 9: [idempotent synthetic dataset and operational setup](PHASE9.md).

Complaint, incident and community comment changes append immutable notification intent atomically. A worker upserts per-user notices using a unique key before acknowledging intent. This makes delivery retryable across a process restart. It never rewrites read timestamps on replay. Overdue checks run every three seconds; video work uses a separate bounded lease/token. Frontend polling retains the last loaded record and provides explicit retry/error states.

`GET /api/admin/team`, `POST /api/officers` and `PATCH /api/officers/:id` are admin-only. `GET/POST /api/admin/demo` require admin; inserts additionally require demo mode. Demo seed keys are unique and never overwrite existing complaints.

The optional container stack serves frontend/API together behind Caddy with private AI/MongoDB services and persistent volumes. Host binding is configurable for containers while local development defaults to loopback. See [deployment status and instructions](DEPLOYMENT.md).
