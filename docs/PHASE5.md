# Phase 5: assignments and field work

> The formal verification workflow below is preserved. The current release also supports direct resolution of eligible assigned work, immediate lifecycle notifications and live dashboard sections. See [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md) for the extended flow.

Phase 5 connects an analyzed citizen report to an administrator-selected officer, field work, and a resolution submitted for verification. The existing text-rule and similarity fallback remains unchanged. Administrator verification and closure are now available in [Phase 6](PHASE6.md).

## Run and demonstrate

Run `npm.cmd run dev` from the project folder and open http://localhost:5173. This starts persistent MongoDB, FastAPI, Express and the frontend. Existing reports and uploads are retained.

All demo accounts use `Shinrai@123`:

1. **Citizen** (`citizen@shinrai.demo`): submit a pothole report with a location. Wait for analysis to finish and route it to Roads & Infrastructure. Keep its SHN reference.
2. **Admin** (`admin@shinrai.demo`): open **Assignment desk**, search that reference, select **Vikram Singh**, and click **Assign officer**. Available officers belong to the routed department; their open-task counts come from MongoDB. Before acceptance, an admin can select another eligible officer in **Unaccepted assignments**.
3. **Officer** (`officer@shinrai.demo`): open **My assignments**, find the report, and open the task. Click **Accept assignment**.
4. Upload a **before photo** and click **Save before photo**, then **Start work**. Before evidence cannot be replaced after work starts.
5. Add a work note, upload and save an **after photo**, and enter resolution notes of at least 20 characters. Click **Submit resolution**.
6. The task becomes **Verification Pending**. Both submission and verification-pending history events are recorded together. It remains open; the Completed card counts RESOLVED complaints from direct or verified closure.
7. Return to the citizen's saved complaint to inspect the assigned officer, work notes, photos, timestamps, status and timeline. The admin can inspect the same record through `/admin/assignments/SHN-...`. Continue to [Phase 6](PHASE6.md) to verify or return the resolution.

Use the refresh control when another role updates a record. Task queues support literal search, status/priority filters, sorting and pagination. SLA countdowns update every 30 seconds from the saved deadline; a breach is displayed without pretending an escalation notification has been sent.

The seed has five officers in the first five departments. Departments without a configured active officer show an explicit unavailable message and remain unassigned. Officer provisioning and broader admin controls are not part of this release. No new complaints are automatically seeded.

## API

| Method | Endpoint | Access / payload |
| --- | --- | --- |
| GET | `/api/admin/assignments` | Admin. `view=waiting\|assigned`, `search`, `priority`, `page`; includes active officer choices and workloads. |
| GET | `/api/officer/summary` | Active officer. Own department plus assigned, in-progress, completed, awaiting-verification and breached counts. |
| GET | `/api/officer/tasks` | Active officer. Own tasks; `status`, `priority`, `sort=priority\|deadline\|newest`, `search`, `page`. |
| GET | `/api/complaints/:id` | Citizen owner, assigned active officer, or admin. |
| GET | `/api/complaints/:id/media/:mediaId` | Same access; citizen and field-work evidence use this private stream. |
| POST | `/api/complaints/:id/assign` | Admin. `{requestId, expectedVersion, officerId}`. |
| POST | `/api/complaints/:id/work` | Assigned active officer. `{requestId, expectedVersion, action, notes?}`. Actions: ACCEPT, START, NOTE, SUBMIT_RESOLUTION. |
| POST | `/api/complaints/:id/work-evidence` | Assigned active officer. Multipart `requestId`, `expectedVersion`, `stage=BEFORE\|AFTER`, one `image`. |

Request IDs are UUIDs and `expectedVersion` is the complaint's current `workVersion`. POST actions validate permissions and lifecycle independently of the browser. Work notes accept 5–2,000 characters; resolution notes accept 20–3,000. Field photos accept JPEG, PNG and WebP, at most 5 MB, with the existing bounded content/signature validation. The prototype stores one current photo per stage, up to 50 work notes and 200 total work commands per complaint.

## Consistency and access

Assignment requires completed analysis, a root report, an eligible lifecycle state and an active officer/user in the routed department. Reassignment ends on acceptance. A conditional write checks the status, officer, department, analysis timestamp and work version, so an acceptance/reassignment race has only one winner. Assignment also cannot overwrite an analysis refresh or an association that has already changed the report.

Every work command stores a private request ID/hash receipt with its data and history in one MongoDB update. Repeating an identical request returns the current complaint; reusing an ID for different content is rejected. Stale versions return a refresh message. Browser retries retain the same request ID after a lost response, including resolution submissions.

Images are stored before the conditional database write. Failed or losing writes remove their newly uploaded files; successful replacement removes the previously referenced image. The usual filesystem/database crash window remains: a hard process failure can leave an unreferenced file. There is no image-recognition or authenticity guarantee; the formal Phase 6 workflow requires human review.

Unassigned officers and unrelated citizens receive 404 for a private complaint or evidence URL. Disabling an officer profile removes its task access. Changing the assignee removes the previous officer's access. Work receipts, storage paths and actor IDs are not returned in complaint JSON. Linked duplicate reports keep their own private details and show the root's current status through the existing safe group summary; field officers do not gain access to other citizens' associated-report evidence.

## Verification

Backend integration coverage uses isolated real MongoDB databases and covers role/department restrictions, assignment retries, stale edits, acceptance versus reassignment, ordered work transitions, required notes/photos, unauthorized final closure, private media access, image retry/replacement cleanup, saved work across API/Mongo reconnect, queue filters and counts. The browser workflow uses the real running services, with controlled request failures to exercise upload retry and a lost resolution response.

See [VERIFICATION.md](VERIFICATION.md) for final results and [DATABASE.md](DATABASE.md) for fields.
