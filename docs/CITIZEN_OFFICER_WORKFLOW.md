# Connected citizen–officer workflow

## Inspection and current flow (before implementation)

SHINRAI uses React 18/TypeScript/Vite, Express, MongoDB and Mongoose. Cookie-based JWT authentication reloads the active user and checks the session version and role. `User`, `Officer` and `Department` already establish officer identity and department membership; no second identity or assignment model is needed.

Citizens register/sign in through the existing auth routes. Both report forms POST to `/api/complaints`, with a stable submission UUID, optional images/video, category, description and GPS/map/manual coordinates. The complaint, initial history and notification outbox are written together. Citizen/admin receipt notices already exist. A leased Python-backed analysis job classifies the saved report, routes its department and persists urgency/deadline information. Citizens track it through My complaints or the public community interface.

Admins already assign active department officers using `/api/complaints/:id/assign`. Only the assigned officer can accept/start work and upload evidence using the existing work routes. Completion has two established paths: direct resolution with optional notes/proof, or before/after evidence and administrator verification. Returned verification work cannot bypass re-review through direct resolution. Work versions and command receipts protect concurrent writes and retries. Original citizen identity is retained.

Notifications already use the `notifications` collection, an embedded outbox, unique `(userId,key)` delivery, read timestamps and authenticated owner-only endpoints. Email/SMS/WhatsApp delivery has optional configured adapters and a retry queue. There is no WebSocket/SSE dependency: existing `useResource` polling and cross-tab invalidation update dashboards and inboxes every three seconds.

The protected complaint API is restricted to the original citizen, currently assigned officer and admins. Public community routes intentionally expose original report details under the existing sharing policy, but never internal work evidence/review notes. Linked citizens receive effective status updates without access to another case's private work record.

Gaps identified:

1. Unassigned department officers receive no alert when analysis routes a new report.
2. Dashboard notification access is a bell/inbox link, without a list of recent personal notifications on the dashboard.
3. Notification content lacks complaint/resolution context; both inboxes start a read update while navigating immediately, losing visible error feedback if marking read fails.
4. Saved resolution actors and completion timestamps are not clearly rendered in the field-work record. Officer details omit the reporter's display name and submission time.

## Extension decisions

- Reuse the existing outbox, notification collection, worker, auth and APIs. Add optional complaint context to existing notices; legacy notices remain valid.
- Notify active officer accounts in the uniquely routed department only after routing commits. Refreshing analysis into the same department must not resend that alert. Admin rerouting notifies the new department.
- Before assignment, department notices open the existing public complaint detail route. They grant no private case or mutation access. Admin assignment remains authoritative; its existing officer notification opens the protected work page.
- Reuse existing polling to display recent personal notifications in citizen/officer dashboards and richer context in both inboxes. On an ordinary notification click, persist that one read state before navigating; failures remain visible and retryable.
- Show the actual assigned officer, resolution actor, department, submitted/completed timestamps and notes/evidence already saved on the case. For verified work, distinguish the field officer from the administrator who verified closure.
- Preserve the cream/olive design, all routes, statuses, uploads, forms, verification rules, public discussion and external-channel configuration.

## Implemented integration

The existing notification/outbox schemas now accept an optional `complaint` snapshot: reference, title, category, public location label, reporter display name, original submission time, status at the event, department, assigned officer, resolution actor, method and completion time. Existing notices continue to render without that field. No complaint status or collection was replaced and no data reset or migration is required.

`departmentComplaintNotices` selects active officer profiles in the saved department and checks that each linked user is an active officer account. The analysis lease commits routing and this notice together. A refresh into the same department does not resend it. The existing admin rerouting command also includes the new department's notice in its version-checked write. Delivery begins only after a successful commit, with the existing three-second worker recovering interruptions.

`complaintNotices` now receives the server's resulting complaint state rather than the previous assignment/status. Closure uses the actual saved resolver and resolution time. A `resolutionSummary` of up to 240 characters accompanies only recipients authorized for the original work record: the original citizen, assigned officer and admins. Linked citizens continue to receive their own complaint link and effective status, without another case's private notes or work evidence. Email/SMS/WhatsApp adapters retain their existing configuration and delivery rules.

Citizen and officer dashboards have a recent personal notifications panel with unread counts, three latest updates and an inbox link. Both existing inboxes show the optional context. `useNotificationActions` awaits the selected notification's read update before ordinary navigation; a failed request leaves the current page and a visible error, and the same link retries it. Mark-all remains an explicit separate action. Existing polling, focus refresh and cross-tab invalidation are reused.

Protected complaint responses include the original citizen's display name from the existing user relationship. The officer work page shows this name and the actual submission time, plus a link to the existing public discussion. The shared field-work record displays saved resolution notes/evidence, department, actor and completion timestamp. Verified closures label the field officer and verifying administrator separately.

### Event and access contract

| Saved event | Who receives it | Destination |
| --- | --- | --- |
| Report submitted | Original citizen and active admins | Their existing case workspace |
| Department first routed or changed | Active officers in that department | Public report detail; no private case access before assignment |
| Assignment, acceptance, work started, review submission | Original citizen, assigned officer, active admins; linked status recipients | Each recipient's authorized case |
| Direct resolution or verified closure | Same affected recipients; private resolution excerpt only for original-case readers | Citizen's own complaint, officer task or admin case |

`GET /api/notifications` still filters by authenticated user, not a client-supplied recipient. `PATCH /api/notifications/:id/read` checks ownership and preserves the first read timestamp. The public community policy does not grant assignment, resolution, private media or internal case access.

## Verification

- `npm.cmd run build`: backend/frontend TypeScript and production bundle passed.
- `npm.cmd test`: 67 tests passed, including real Python routing, inactive/wrong-department exclusion, public-only officer access before assignment, rerouting/reanalysis retries, actual resolution snapshots, linked-note privacy, owner-only read state and outbox recovery after a simulated notification storage outage.
- `npm.cmd run test:e2e`: all 21 browser tests passed against the running API, persistent MongoDB and Python service. The extended resolution scenario receives a department notice on an already-open officer dashboard, opens the real public report, confirms private access is denied before assignment, follows all three dashboards through assignment/closure, verifies the saved citizen resolution context, simulates a failed read update, retries the same link and confirms other notices remain unread. Existing registration, authentication, uploads, maps, discussion, verification and continuous front-page film checks also passed.
- Six focused UI checks at 1440px/390px covered both dashboard panels and both inboxes with the real saved test notifications: no horizontal overflow or browser runtime errors. Review results and screenshots are in `.tools/workflow-ui-review.json` and `.tools/screenshots/workflow-*`.

Department alerts require a uniquely routed department with an active officer account. Missing or failed routing remains visible to admins and retryable through the existing analysis workflow. Unassigned officers can review a department report but still need an administrator to assign it. Updates poll every three seconds while visible; no WebSocket service was added. Public deployment, real provider delivery and trained-model accuracy are outside these local workflow checks.

### Local restart observation

On this Windows session, two ordinary hidden launcher restarts reported MongoDB ready but then failed the backend connection with `ECONNREFUSED 127.0.0.1:27018`. Launching with `MONGOMS_DEBUG=1` succeeded twice, including the browser regression run and final health checks. The current launcher has diagnostic logging enabled; the underlying intermittent startup cause has not been established. Existing database files were retained. If reproducing startup diagnostics after stopping the running instance, use:

```powershell
$env:MONGOMS_DEBUG = '1'
npm.cmd run dev
```

Logs for the current hidden launcher are `.tools/dev.stdout.log` and `.tools/dev.stderr.log`; this environment setting was not added to production configuration.
