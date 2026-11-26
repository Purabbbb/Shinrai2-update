# SHINRAI

**From Concern to Completion** - a connected civic reporting capstone web prototype.

The app now opens with a teal-and-white, mobile-first public community: report feed, photos/video, nested discussion, official replies, likes, follows, notifications and profiles. It also retains all nine prototype phases: analysis, duplicate association, assignment, field work, verification, maps, analytics and human-reviewed video screening. See [the community guide](docs/COMMUNITY.md).

## Run locally

Requirements: Node.js 22.12+ (Node 24 recommended), npm, Python 3.10+, and internet for the initial dependency/MongoDB download.

```powershell
npm.cmd install
python -m pip install -r ai-service/requirements.txt
npm.cmd run dev
```

Open **http://localhost:5173** for the public community. Sign in to post, comment, follow or upvote; Profile links to your role workspace. The launcher starts real persistent MongoDB, FastAPI on 8000, Express on 4000 and the compiled frontend on 5173. Wait for the frontend-ready message. Ctrl+C stops the services owned by this launcher. Restart after source edits; `npm run dev:frontend` supports live frontend editing with a separately running backend.

Database: `.data/mongo`. Cached MongoDB binary: `.cache/mongodb`. Original public uploads and protected internal evidence: `uploads/`. Keep these folders to retain your work. The development signing secret is persisted in `.data/jwt-secret`. No global MongoDB or Docker is needed for this local path.

If a port is occupied, stop the SHINRAI terminal that owns it before starting another instance. For an existing database, copy `.env.example` to `.env` and set `MONGODB_URI`; the launcher does not stop an external MongoDB server. `docker-compose.yml` is an optional local database configuration.

The front page at **http://localhost:5173** plays the original 15-second SHINRAI brand film directly above the community feed in a continuous loop: 1080p, 60 fps, with an optional soundtrack. Use the speaker control to hear it. See [the film and editable source](docs/BRAND_FILM.md).

## Explore the demonstration

Use the role buttons on Sign in, or these credentials:

| Role | Email | Password |
| --- | --- | --- |
| Citizen | citizen@shinrai.demo | Shinrai@123 |
| Officer | officer@shinrai.demo | Shinrai@123 |
| Admin | admin@shinrai.demo | Shinrai@123 |

Demo mode seeds 10 citizens, 5 officers, 1 admin, 8 departments and 3 SLA targets. Accounts share sessions: signing out revokes other sessions for that account. Public registration creates citizens only. Administrators use **Add officer** on Overview to create an officer or grant access to an existing citizen. Officers have both personal Citizen and Officer workspaces. Use `/admin/login` for administrators and `/login` for citizens/officers; public demo-role shortcuts and credential disclosure are removed. See [Staff workspaces](docs/STAFF_WORKSPACES.md).

On the admin overview choose **Load demo dataset**, or run `npm.cmd run seed:demo` while MongoDB and AI are available. This adds **30 labelled synthetic reports** around Faridabad: 27 independent issues and 3 linked reports, varied priorities/work stages, and clearly illustrated before/after evidence. Repeating it does not overwrite reports, passwords, configuration or completed work. It is presentation data, not training data or genuine civic incidents.

See [the demonstration walkthrough](docs/DEMO.md).

## What works

| Phase | Connected behavior |
| --- | --- |
| 1 | Responsive role portals, registration, signed HttpOnly sessions and API role checks |
| 2 | Reports, GPS/manual/map location, original photo/video uploads and searchable history |
| 3 | Durable Python analysis, category, configurable urgency, department routing and deadlines |
| 4 | Nearby text matches, safe previews and duplicate association with derived citizen counts |
| 5 | Department-matched assignments, acceptance, before/after photos, work notes and resolution submission |
| 6 | Verification/rework, final closure, live analytics and configurable SLA targets |
| 7 | Filtered issue map, clusters/density, recurring areas, notification center and automatic overdue escalation |
| 8 | Video upload, real frame sampling, Python motion candidates, human review and confirmed in-app alerts |
| 9 | Synthetic dataset, connected navigation, responsive polish, tests, operational account setup and deployment files |

Maps use OpenStreetMap tiles and local React map controls. The older role map still rounds other citizens' locations to approximately 1 km. The new public community intentionally exposes every original report, including names, exact issue locations and original uploads. Internal work evidence, review notes and account contacts remain protected. The map shows at most 500 matching independent issues and discloses truncation. Density describes these reports, not population or measured risk. Tiles need internet; coordinates and the issue list remain available without them.

Notifications are real MongoDB records. Creation, assignment and resolution immediately notify affected users, with a durable outbox for recovery. Dashboards update every three seconds while visible. Officers can resolve assigned work with optional notes/proof, or use the existing administrator verification workflow. Optional email/SMS/WhatsApp gateway adapters have a separate retry queue and require configuration plus verified recipient consent; they are off by default. No emergency dispatch is connected. See [assignment and notification setup](docs/ASSIGNMENT_NOTIFICATIONS.md).

## AI and deployment boundaries

Text analysis uses rules and weighted token similarity, labelled **development fallback**. Video screening uses grayscale changes from browser-decoded frames, labelled **Prototype Detection**. It detects motion changes; it does not recognize vehicles, injuries or collisions. Scores are not accident probabilities. No trained model, benchmark accuracy, YOLO/OpenCV integration or live CCTV feed is claimed.

The local prototype is working software; a public production service still needs hosting, a domain, secrets, backups, monitoring and a deployment validation pass. Docker/HTTPS configuration and a dedicated administrator bootstrap are provided in [DEPLOYMENT.md](docs/DEPLOYMENT.md). Docker was unavailable on this machine, so containers have not been built or deployed here. Public deployment has not been performed.

The original Leaflet/Recharts installs were blocked by an approval-service HTTP 404; working local React map controls and SVG charts remain in use. Voice notes, password recovery and external government integrations are outside this release.

## Checks and documentation

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:ai
npm.cmd run test:e2e
```

Browser tests require the running local app and Chrome. Integration tests use isolated real MongoDB databases and the Python HTTP service. Browser fixtures and synthetic evidence do not measure field performance.

- [Architecture and API](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [Assignment, resolution and notification API/setup](docs/ASSIGNMENT_NOTIFICATIONS.md)
- [Public community UI, API and visibility policy](docs/COMMUNITY.md)
- [Current community verification](docs/VERIFICATION_COMMUNITY.md)
- [Earlier assignment flow verification](docs/VERIFICATION_ASSIGNMENT.md)
- [Maps and notifications](docs/PHASE7.md)
- [Video prototype](docs/PHASE8.md)
- [Final release and dataset](docs/PHASE9.md)
- [Verification evidence and limits](docs/VERIFICATION.md)
- [Earlier officer workflow](docs/PHASE5.md) and [administrator workflow](docs/PHASE6.md)


