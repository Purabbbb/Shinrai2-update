# Phase 6: verification, operations and SLA monitoring

> The formal verification workflow below is preserved. The current release also supports direct resolution of eligible assigned work, immediate lifecycle notifications and live dashboard sections. See [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md) for the extended flow.

This release connects the administrator to the existing citizen and officer workflow. Run `npm.cmd run dev`, open http://localhost:5173, and sign in as Admin (`admin@shinrai.demo`, `Shinrai@123`). The launcher starts MongoDB, FastAPI, Express and the frontend; no separate backend terminal is needed.

## Screens

| Route | Working behavior |
| --- | --- |
| `/admin/dashboard`, `/admin/analytics` | Actual total/open/resolved/high-priority counts, average resolution hours and SLA compliance; daily submission/closure chart; category, department, priority and status breakdowns |
| `/admin/complaints` | Database queue with search, category, priority, status, department, IST date, SLA, escalation and independent/linked report filters; newest, oldest, priority and SLA sorting; 15 records per page |
| `/admin/complaints/SHN-…` | Citizen details, original evidence, text analysis and urgency explanations, linked reports, map, assignment, priority/department overrides, escalation marker, work evidence, verification and full history |
| `/admin/verification` | Independent issues awaiting administrator review |
| `/admin/sla` | Open breaches, due within 24 hours, missing deadlines and version-checked priority target editing |
| `/admin/assignments`, `/admin/directory` | Existing assignment desk and account/department directory; old assignment detail links open the new review screen |

Dashboard, queue, complaint, citizen and officer resources refresh every 3 seconds while visible and refresh on window focus. Failed requests display an error; they do not manufacture zero counts. Admin and officer review forms retain entries on failed commands. Polling and cross-tab invalidation refresh these views; the notification center uses the same three-second polling target.

## Demonstrate the complete loop

1. As Citizen, submit a pothole report and wait for analysis to complete. Note its SHN ID.
2. As Admin, open Complaint queue, search the ID and open the record. Assign Vikram Singh from Roads & Infrastructure. Department changes are allowed only before acceptance and clear an unaccepted assignment.
3. As Officer, open My assignments, accept, save a before photo, start work, add notes, save an after photo and submit resolution notes (at least 20 characters).
4. As Admin, open Verification and the report. Inspect the photos and notes, then enter review notes (at least 10 characters). Choose **Return for rework** to demonstrate rejection.
5. As Officer, see the administrator's reason. The complaint is **IN_PROGRESS**, its old submission/photos remain in Verification history, and a fresh after photo is required. A before photo can also be replaced during rework. Submit the corrected resolution.
6. As Admin, review the corrected evidence, enter verification notes and choose **Verify resolution**. The complaint becomes **RESOLVED**, with a server timestamp and an audit trail.
7. As Citizen, see the verified status, review history and updated resolved/open counts. If another report was linked before closure, its status follows the parent issue without exposing the parent's private evidence or identity.
8. Open the admin dashboard to see the verified closure and calculated metrics. Open SLA monitoring, save a priority target and reload to show persistence. A rule change affects future analysis and explicit priority updates; existing deadlines stay unchanged.

Use genuine before/after photographs for a presentation. Automated tests use tiny image format fixtures only. Officers cannot verify their own resolutions. The direct resolution action is available for eligible open assignments. Pending or rejected review work must complete the verification workflow.

## Administrator API

All routes require an active ADMIN session. Existing media access remains owner/currently assigned active officer/admin only.

| Method | Endpoint | Payload / response |
| --- | --- | --- |
| GET | `/api/admin/complaints` | Filters above; `search`, `category`, `priority`, `status` (lifecycle state or `OPEN`), `department` (ObjectId or `unassigned`), `from`, `to` (YYYY-MM-DD, IST inclusive dates), `sla=breached\|due_soon\|missing`, `scope=issues\|all\|linked`, `sort=newest\|oldest\|priority\|sla`, `escalated=true\|false`, `page` |
| GET | `/api/admin/complaints/:id` | Complaint, citizen name/email and first 25 associated report summaries plus total |
| GET | `/api/admin/config` | Departments, available officers with open workload counts, SLA rule versions |
| GET | `/api/analytics/overview?days=30` | Root-issue metrics, four breakdowns, zero-filled daily trend; days 7–90 |
| POST | `/api/complaints/:id/review` | `{requestId, expectedVersion, decision: "VERIFY" or "REJECT", notes}` |
| POST | `/api/complaints/:id/admin-update` | `{requestId, expectedVersion, action: "PRIORITY", priority, reason}`, or `action: "DEPARTMENT", departmentId, reason`, or `action: "ESCALATE", reason` |
| POST | `/api/admin/sla-rules` | `{priority, hours, expectedVersion}`; integer hours 1–720 |

Complaint command UUIDs and normalized hashes use the existing atomic work version checks. The same saved command can be replayed after a lost response without duplicate reviews or events. A stale or modified command returns 409. Competing verify/reject operations have one winner. Review limit: 20 per complaint; field/admin command receipt limit: 200. Schema validation rejects unknown fields.

Verification requires a pending resolution and saved before/after files with matching sizes. Rejection snapshots the submission and both images, clears the current after image and resolution, and returns to IN_PROGRESS. Archived files stay protected and are not deleted during later replacements. Review/history/status/version/receipt commit in one complaint document. Evidence authenticity is a human decision; the prototype does not prove a repair from images.

Manual priority overrides preserve the original AI score and recalculate the deadline from the original submission time. Priority and department overrides survive explicit reanalysis. Escalation records a reason, actor and timestamp; it does not send a notification.

## Metric definitions

- Operational totals and breakdowns include **independent root issues**, across all time. Linked citizen reports are excluded to avoid counting the same issue twice.
- Open means every status except RESOLVED. High priority counts **open** HIGH issues. Status/priority breakdowns include all statuses.
- Average resolution hours run from citizen submission to direct or verified closure, using valid resolved timestamps only. The sample count is displayed.
- SLA compliance = resolved issues verified on/before their deadline divided by resolved issues with valid timestamps and a deadline. Missing deadlines are excluded. No eligible records produces a dash, not a made-up percentage.
- Open breaches have a deadline earlier than now; due soon means now through the next 24 hours. Closed issues are excluded from these operational counts, even when closed late.
- Only the activity chart uses the selected 7/30/90-day window. It counts independent submissions and verified closures per India Standard Time calendar day.
- Citizen totals count their **reports**, including linked reports, using the parent's effective status. Raw child status and local history are preserved; public `reportStatus` exposes that local status separately.

## Charts and subsequent phases

Recharts was requested in the original brief. Its dependency download was blocked; automatic approval review failed with HTTP 404 before installation could execute. This release therefore uses replaceable local React/SVG charts: focus/hover daily counts, an exact data table, and clickable breakdown bars. No chart library is claimed to be installed. Charts require no external service.

The subsequent release implements [Phase 7 maps/notifications](PHASE7.md), [Phase 8 video review](PHASE8.md) and [Phase 9 presentation/deployment preparation](PHASE9.md). This is a connected local capstone prototype, not a completed production deployment. English text-rule classification, weighted-token duplicate matching and the existing OSM picker limitations still apply.
