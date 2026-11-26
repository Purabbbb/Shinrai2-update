# MongoDB schemas

All original reports are now public through an explicit community projection; operational records remain role-protected. In older schema descriptions below, an API response is not necessarily an anonymous response. See [COMMUNITY.md](COMMUNITY.md) for the exact public fields.

## Implemented collections

| Collection | Fields and relationships |
| --- | --- |
| `users` | Name, optional bio (max 240 characters), unique normalized email, passwordHash, CITIZEN/OFFICER/ADMIN role, isDemo, active, sessionVersion, timestamps. Hash/session version excluded from public responses. |
| `departments` | Unique name/code, categories, timestamps. Active routing configuration. |
| `officers` | Unique userId, departmentId, designation, active, timestamps. |
| `sla_rules` | Unique HIGH/MEDIUM/LOW priority, hours, version, updatedBy, timestamps. Initial 4/24/72 hours; officer deadlines and breach counts are live; automatic in-app escalation is connected. |
| `complaints` | Citizen-owned reports, GeoJSON location, evidence, analysis, assignment, field-work record, embedded history, and timestamps. |
| `counters` | String `_id: complaints`, numeric `value`. Atomic increment allocates IDs beginning SHN-1001; gaps are permitted after failed/concurrent retries. |

The idempotent demo seed provides 10 citizens, 5 officers, 1 administrator, 8 departments, and 3 SLA rules. It preserves existing accounts, passwords, configuration, and complaints. The separate showcase loader adds 30 labelled synthetic complaints only when explicitly requested.

## Current complaint fields

| Field | Stored value / validation |
| --- | --- |
| `_id`, `complaintId` | ObjectId and unique human-readable SHN ID |
| `citizenId` | Required user reference derived from authenticated session |
| `clientRequestId`, `requestHash` | UUID submission reference and SHA-256 normalized input/media hash; excluded from public response |
| `title`, `description` | Trimmed strings; 5-120 and 20-5000 characters at API boundary |
| `hashtags` | Optional array, up to eight 1-32 character tags; defaults empty on reads of legacy records |
| `reportedCategory` | Preserves the original citizen selection, separately from inferred category |
| `analysisState`, `analysisStage`, `analysisError` | PENDING/RUNNING/COMPLETE/FAILED with actual processing stage and safe failure message |
| `analysisToken`, `analysisLeaseUntil`, `analysisAttempts`, `analyzedAt` | Internal fenced job lease, attempts and successful completion time; token omitted from responses |
| `category` | Optional/null, or Pothole, Damaged Road, Garbage, Water Leakage, Broken Streetlight, Drainage, Traffic Obstruction, Accident, Other |
| `status` | SUBMITTED at creation, AI_ANALYZED after processing, then validated field-work transitions through direct resolution or VERIFICATION_PENDING and administrator verification to RESOLVED; never accepted as arbitrary client input |
| `location` | `{label, point: {type: 'Point', coordinates: [longitude, latitude]}, source: GPS/MAP/MANUAL, accuracyMeters}`; numeric coordinates required; GPS accuracy nullable |
| `media[]` | `_id`, image/video kind, generated storageKey, sanitized originalName, validated mimeType, size, createdAt. Operational responses use authenticated media URLs. Community responses expose a public original-media URL; neither exposes the storage key. |
| `events[]` | `_id`, type, message, actorId, createdAt. Initial SUBMITTED event saved atomically with complaint. Actor ID omitted from public history. |
| `aiAnalysis`, `urgencyScore`, `urgencyLevel` | Persisted rule method/version, classification, confidence, matched terms, warnings, urgency factors/thresholds, nearby counts, eligible candidate IDs/distances/similarities, and score/priority |
| `departmentId`, `departmentName` | Configured category department and name snapshot |
| `officerId`, `officerName`, `assignedAt` | Assigned Officer reference, name snapshot and assignment timestamp |
| `resolutionNotes`, `resolutionMethod`, `resolvedBy`, `resolvedByName` | Closure notes (optional on direct resolution), DIRECT_OFFICER/DIRECT_ADMIN/VERIFIED provenance and actor snapshot. Authorized operational responses omit actor ID; community responses omit these internal closure notes/actor fields entirely. `assignedOfficerId` is an API alias of stored `officerId`; linked reports expose safe effective `assignment`. |
| `workVersion` | Monotonically increasing integer for conditional work writes; missing legacy values treated as zero |
| `workRequests[]` | Private UUID/hash receipts for idempotent field commands; excluded from responses, capped at 200 |
| `workEvidence[]` | One current BEFORE and AFTER image: ID, stage, generated storageKey, name, MIME, size, uploadedBy, createdAt; authorized operational response uses protected URL; community responses omit this array |
| `resolution` | Nullable notes, submittedAt and submittedBy; author ID omitted from response. Submission requires both photos and leaves status VERIFICATION_PENDING |
| `parentComplaintId` | Nullable older root complaint, set only through owner-confirmed association. The legacy stored duplicateCount is unused; public counts are derived from committed parent links. |
| `citizenActionRequired` | False initially; dashboard pending count queries actual value |
| `slaDeadline`, `resolvedAt` | Deadline from submission time plus priority-rule hours; null if routing/SLA rule unavailable. resolvedAt is set by direct officer/admin resolution or administrator verification. |
| `createdAt`, `updatedAt` | Server timestamps |

Indexes: unique complaintId, unique `(citizenId, clientRequestId)`, `(citizenId, createdAt)`, `(status, createdAt)`, `location.point` 2dsphere, `(analysisState, analysisLeaseUntil, createdAt)` for durable work, and `(parentComplaintId, citizenId)` for group counts, and `(officerId, status, slaDeadline)` for field work. Concurrent submissions with the same request reference resolve through the unique index and return the same complaint; unused media from the losing request is removed.

Evidence bytes persist separately in `uploads/` or `UPLOAD_DIR`. Validation precedes disk writes; failed database writes remove newly created files. MongoDB and filesystem writes are not a distributed transaction, so a hard process/power failure between them could leave an unreferenced file. Back up both MongoDB and evidence storage.

## Complaint lifecycle

```text
SUBMITTED -> AI_ANALYZED -> ASSIGNED -> OFFICER_ACCEPTED
-> IN_PROGRESS -> RESOLUTION_SUBMITTED -> VERIFICATION_PENDING -> RESOLVED
```

The worker implements the initial transition to AI_ANALYZED. Department routing records DEPARTMENT_ROUTED without pretending an officer is assigned. Duplicate confirmation adds REPORT_ASSOCIATED without resolving the complaint. Phase 5 adds assignment, acceptance, work notes and before/after evidence. Resolution submission records both submission and verification-pending milestones atomically. Deadline breaches are computed at read time. Notifications and video-review incidents are implemented in Phases 7-8; administrator verification closes the formal review path. Direct resolution is also available for eligible open work; see ASSIGNMENT_NOTIFICATIONS.md.

Submission events are embedded now. A separate append-only event collection may be introduced when history/workflow grows; it is not an implemented Phase 2 collection. The assignment/status/deadline index supports the Phase 5 task queue.

## Group and history consistency

One citizen can submit multiple reports, but distinct support counts use unique citizen IDs across the root and its children. Report count includes the root and each committed associated report. Normal GET/list/summary responses calculate these values; stale stored legacy counters are not trusted. There is no separate mutable upvote total.

A parent link and REPORT_ASSOCIATED history event are written atomically to the child, and replays of the same link return it unchanged. Root histories remain local to that report. Full complaint and evidence access requires the citizen owner, currently assigned active officer, or admin; cross-account duplicate matching still uses a safe summary.

Existing Phase 2 records lack a stored job marker. They are not bulk-rewritten on startup; an owner/admin can explicitly queue analysis, which also preserves the legacy category choice. New records include PENDING and are processed automatically.

## Phase 6 records and effective status

`resolutionReviews[]` embeds VERIFIED/REJECTED decisions, notes, reviewer ID/name, reviewedAt, the officer submission snapshot and references to its exact BEFORE/AFTER images. Public responses omit actor IDs and storage keys. Rejection keeps the prior files but removes the current AFTER evidence, clears resolution, and returns work to IN_PROGRESS. Review snapshots survive later photo replacement.

`priorityOverride`, `departmentOverride` and `escalation` store reason, actor ID/name and time; overrides also store their level/department reference. Reanalysis preserves overrides. Admin commands use the existing work version/hash receipts. `sla_rules.version` defaults to zero; conditional updates increment it and record updatedBy. Existing complaint deadlines are not rewritten when a rule changes.

Admin queue indexes add `(parentComplaintId, departmentId, status, createdAt)` and `(status, slaDeadline)`. Aggregated operational metrics count root issues only. Citizen lists/counts and admin linked-report filters read through the root for effective status, resolvedAt, deadline, priority and department; raw child status/history are retained. This avoids multi-document closure copies. A duplicate-link response does not copy root media, citizen identity or field notes. Separately, the community API makes original reports/media and names public; field notes remain protected.

Lifecycle review branch: `VERIFICATION_PENDING -> IN_PROGRESS` on rejection, followed by fresh evidence/resubmission; `VERIFICATION_PENDING -> RESOLVED` on verification. Verification writes resolvedAt; direct resolution from assigned/accepted/in-progress work also writes it.

## Phase 7-9 additions

- `notifications`: userId, unique delivery key, type/title/message, authorized destination path, createdAt/readAt. Unique `(userId,key)` prevents duplicate deliveries; `(userId,readAt,createdAt)` supports the inbox. Users can access only their own records.
- `complaints.notificationOutbox[]`: immutable recipient/path lists, key, notice content and delivery acknowledgment. Saved alongside lifecycle changes, omitted from public responses. `slaBreachedAt` and `slaNotifiedDeadline` fence one automatic breach per saved deadline. `demoKey` is uniquely indexed and sparse; public records derive `isDemo` from its presence.
- `accident_incidents`: uploader, unique `(createdBy,clientRequestId)`, private request hash, camera/location/recorded time, private original video metadata, bounded grayscale frames, durable state/lease/token, result, final review, alert timestamp/notes/name, versioned command receipts and notification outbox. Private fields and storage keys never appear in normal responses. Uploaded frames are retained for failure/retry.

Default routing configuration initializes without demo users. Its insert-only writes preserve edited department/SLA values and audit timestamps. Demo officer seeding likewise preserves existing profiles and timestamps. Administrator-created officers have non-demo user accounts, hashed passwords and a department profile. Changes require the current profile timestamp and reject deactivation/department changes while tasks remain open.

Synthetic showcase data is 30 reports with `phase9-showcase:` keys, 27 roots and 3 curated links. Workflow history, timing and illustration evidence are synthetic. Other reports are neither deleted nor reset. See PHASE9.md.

External channel contacts are private User.notificationChannels entries with enabled/address/verifiedAt. The notification_deliveries collection stores notificationId, userId, channel, private destination, state, attempts, nextAttemptAt, leaseUntil, private token, sanitized lastError and sentAt. Unique (notificationId,channel) prevents duplicate jobs; queue-state/time indexes support retries. See ASSIGNMENT_NOTIFICATIONS.md for consent and gateway semantics.


## Public community collections

| Collection | Stored fields and indexes |
| --- | --- |
| `community_comments` | complaintId, userId, parentId, depth (0-4 at API), body, clientRequestId, private requestHash, private notificationOutbox, timestamps. Unique `(userId,clientRequestId)`; report/date, user/date, parent and pending-notification indexes. |
| `community_reactions` | userId, targetId, targetType REPORT/COMMENT, active, timestamps. Unique `(userId,targetType,targetId)`; target/type/active index. Counts derive from active rows. |
| `community_follows` | userId, complaintId, active, timestamps. Unique `(userId,complaintId)`; complaint/active index. |

Likes are independent of duplicate association/support counts. Comment and notification intent commit together; startup initializes these collections and includes comments in notification recovery. No destructive migration is required. Public visibility is implemented by the community API for existing and new original reports, not by copying records or setting per-report visibility flags.
