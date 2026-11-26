# Complaint assignment, resolution and notifications

Citizens report an issue, administrators assign an eligible officer, and that officer can mark the issue resolved with optional notes and a proof image. All three workspaces read the same saved complaint. The existing before/after evidence and administrator verification workflow is also available.

## Data and status contract

`Complaint` retains its existing enum for compatibility:

| Display meaning | Stored status |
| --- | --- |
| Reported / pending analysis | `SUBMITTED` |
| Reported / ready for assignment | `AI_ANALYZED` |
| Assigned | `ASSIGNED`, then `OFFICER_ACCEPTED` if accepted |
| In progress | `IN_PROGRESS` |
| Submitted for administrator review | `VERIFICATION_PENDING` |
| Resolved / closed | `RESOLVED` |

`RESOLUTION_SUBMITTED` is also retained as a legacy enum/milestone; the current review submission commits directly to `VERIFICATION_PENDING`. `RESOLVED` is terminal; there is no separate closed transition.

Stored fields include `complaintId`, `citizenId`, `officerId` (Officer profile reference), `officerName`, `assignedAt`, `status`, `resolvedAt`, `resolutionNotes`, `resolutionMethod`, `resolvedBy`, and `resolvedByName`. `resolutionMethod` distinguishes `DIRECT_OFFICER`, `DIRECT_ADMIN` and `VERIFIED`. Existing verified records derive that label from their review history. No destructive migration is required.

The API exposes `assignedOfficerId` as an alias of `officerId`; do not write two competing assignment references. `assignment: {officerId, officerName, assignedAt} | null` follows the root for linked reports, as do their effective status and closure time. These operational endpoints do not expose the root's internal work/review notes or field evidence to linked citizens. The new [community API](COMMUNITY.md) deliberately publishes every original report, including the author's name, exact issue location and original uploads. Internal actor IDs, storage keys, retry receipts and notification outboxes remain private.

The mobile public feed and discussion are documented in [COMMUNITY.md](COMMUNITY.md). Their public projection does not change assignment, resolution or internal-evidence authorization described below.

## Endpoints

All routes use the existing HttpOnly session, origin checks and role middleware. Paths below include `/api`.

| Method and path | Access and behavior |
| --- | --- |
| `POST /complaints` | Citizen or officer reporting personally; existing JSON/multipart submission. Saves `SUBMITTED` plus admin/citizen notification intent atomically. |
| `POST /complaints/:id/assign` | Admin; active officer in the routed department, independent analyzed report. Saves assignment and notifies officer, citizen and admins. |
| `POST /complaints/:id/resolve` | Currently assigned active officer or admin; resolves assigned/open independent work. Optional notes/proof. |
| `GET /complaints` | Citizens and officers see their own personal reports; admin sees all. Assigned work remains in the officer task queue. |
| `GET /complaints/:id` | Owner (including an officer reporting personally), currently assigned active officer or admin only. |
| `GET /admin/workflow?view=unassigned` | Admin; `unassigned`, `assigned`, `resolved` groups, counts and available officers. Includes reports before analysis finishes. |
| `GET /officer/tasks?status=ACTIVE` | Officer; own assignments only. `RESOLVED` selects completed tasks. |
| `GET /citizen/summary` | Citizen or officer personal workspace; own counts/recent reports with effective assignment/status. |
| `GET /notifications` | Own saved notifications and unread count. |
| `GET /notifications/deliveries?state=FAILED` | Admin; paginated external delivery state, attempts and sanitized error; no contact addresses or credentials. |
| `POST /notifications/deliveries/:id/retry` | Admin; `{}` requeues a failed delivery using its original idempotency key. |

Assignment JSON:

```json
{"officerId":"OFFICER_PROFILE_OBJECT_ID","requestId":"NEW_UUID","expectedVersion":0}
```

Direct resolution JSON:

```json
{"requestId":"NEW_UUID","expectedVersion":1,"notes":"Road repaired and inspected."}
```

For proof, submit multipart fields `requestId`, `expectedVersion` (decimal string), optional `notes`, and optional `proof` (one JPEG/PNG/WebP, at most 5 MB). Notes are limited to 3,000 characters. Responses return `{complaint: ...}`. Use the actual `workVersion` from the latest response, not the example values. Identical retries reuse the UUID and body and return the existing result; altered retries and stale versions return 409.

Direct resolution accepts `ASSIGNED`, `OFFICER_ACCEPTED` or `IN_PROGRESS`. A pending verification request must use the existing admin review route. Rejected work must supply corrected evidence and be resubmitted; direct resolution cannot bypass that review. The formal workflow still requires before/after photos and resolution notes. Both paths set `resolvedAt` and notify the same affected users.

Analysis and department routing still precede assignment. Pending/failed reports are visible immediately in the new admin overview; the existing complaint analysis page supports retry. This preserves department matching and the prior workflow checks.

## Notification triggers and recovery

| Committed event | Recipients |
| --- | --- |
| New report | Reporting citizen and all active admins |
| Department first routed or changed | Active officer accounts in that department; public report link until an admin assigns the case |
| Public comment/reply | Report creator, active followers and parent-comment author, excluding the commenter |
| Assignment/reassignment | Citizen, assigned officer, all active admins, linked citizens |
| Work acceptance/start and resolution submission | Same affected users |
| Direct resolution | Citizen, assigned officer, all active admins, linked citizens |
| Administrator verification/rejection | Same affected users; verification produces one closure notice, not two |

`complaintNotices` builds recipients; creation and `commitWork` store this intent in the same MongoDB write as the change. Comments at these call sites identify the triggers. After commit, `notifyCommittedComplaint` attempts immediate in-app delivery. A database interruption leaves intent for the three-second recovery worker. Unique `(userId,key)` indexes prevent duplicate notices and preserve read state after retry. External provider failures cannot roll back a complaint or an in-app notice.

The connected [citizen–officer workflow](CITIZEN_OFFICER_WORKFLOW.md) adds committed department alerts, complaint context, private resolution excerpts and recent personal notification panels on both dashboards. Opening an update saves that one read state before navigating; failures remain visible for retry. Older notifications remain supported.

The notification center, bell and relevant dashboards poll every three seconds while visible, and refresh on focus. A same-origin BroadcastChannel sends invalidation signals after mutations; each tab fetches its own role-authorized data. No complaint data or session tokens are broadcast. Network failures have retry/refresh controls; polling intervals are targets, not outage guarantees.

Workflow commands use an atomic version/status/assignment check. Competing reassignment and resolution have one winner. Evidence uses generated private filenames, existing upload validation, authenticated streaming and cleanup of losing retries. Notes and selected proof survive a lost response in the resolution form.

## Optional email, SMS and WhatsApp

External channels are **off by default**. No external messages were sent during development. Configure an authenticated HTTPS gateway for each desired channel using `.env.example` or `.env.production.example`:

```text
NOTIFICATION_EMAIL_WEBHOOK_URL=https://your-gateway.example/notifications/email
NOTIFICATION_EMAIL_TOKEN=<private random token, at least 24 characters>
```

Use `NOTIFICATION_SMS_*` and `NOTIFICATION_WHATSAPP_*` for the other channels. Restart the API after changing settings. URLs cannot contain credentials, query strings or fragments; redirects are rejected. `FRONTEND_ORIGIN` supplies the absolute application link.

Recipients also need a verified, opted-in contact in the private `User.notificationChannels` structure:

```text
notificationChannels.email = { enabled: true, address: verifiedEmail, verifiedAt: verificationTime }
notificationChannels.sms = { enabled: true, address: verifiedE164Phone, verifiedAt: verificationTime }
notificationChannels.whatsapp = { enabled: true, address: verifiedE164Phone, verifiedAt: verificationTime }
```

Provision these through a trusted service **after actual contact verification and consent**. Login email alone is not treated as verified. Contact verification/opt-in UI and OTP delivery are not implemented; public registration cannot set these fields. Enabling a channel affects new notifications, not previously acknowledged notices. Disabling/changing a verified contact cancels pending messages to that contact.

The gateway receives POST JSON `{idempotencyKey, channel, destination, title, message, url, type}` with `Authorization: Bearer ...` and `Idempotency-Key`. It must validate the token, deduplicate the key, and enqueue delivery with its provider. A 2xx response acknowledges acceptance. `SENT` means gateway acknowledgment, not carrier delivery or that a person read the message. Provider templates, credentials, delivery callbacks and provider-side consent requirements belong to that integration. Alternatively register a provider adapter with `registerNotificationChannel`; custom adapters must honor the AbortSignal and deduplicate keys.

`notification_deliveries` stores unique `(notificationId,channel)` jobs with state, attempt count, lease and sanitized error. A separate worker claims jobs atomically, allows a five-second gateway call, recovers expired thirty-second leases, and retries up to six attempts with exponential backoff starting at thirty seconds. Delivery is at least once; gateway deduplication is required if acknowledgment is lost. Admins can inspect failed jobs and explicitly retry after checking provider receipts. Provider response bodies/tokens are not stored in errors or returned by APIs.

The default production Compose network denies API internet egress. To enable gateway access, include the supplied optional override in **all** Compose commands:

```sh
docker compose --env-file .env.production -f compose.production.yml -f compose.notifications.yml up -d --build
```

The override grants web outbound network access without publishing an API port. Restrict gateway destinations using host/network policy where needed. Docker deployment and live providers have not been exercised on this machine.

## Validation and operating limits

`backend/tests/resolution.test.ts` covers role/ownership checks, immediate notifications, concurrent retries, private proof, linked status, persistence, competing assignments, verified closure, all three gateway adapters, lease recovery, retry exhaustion and opt-out. `tests/e2e/resolution.spec.ts` exercises all three real dashboards and a lost resolution response; the earlier verification tests remain applicable.

This flow is implemented locally, with durable delivery and concurrency checks. Public rollout still requires the hosting, backups, monitoring, contact verification and upload hardening described in [DEPLOYMENT.md](DEPLOYMENT.md). The existing single-API-process constraints, bounded embedded history and authentication rate limiter remain; passing tests does not certify a production deployment.

Staff login, account creation and department/city intake are documented in [STAFF_WORKSPACES.md](STAFF_WORKSPACES.md).
