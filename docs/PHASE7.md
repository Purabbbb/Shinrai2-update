# Phase 7: maps, notifications and escalation

Current community extension: [COMMUNITY.md](COMMUNITY.md) and [VERIFICATION_COMMUNITY.md](VERIFICATION_COMMUNITY.md). Earlier privacy descriptions below refer to operational APIs; original reports and uploads are now public through the community API.

Every role has **Issue map** and **Notifications** in its workspace navigation. The header bell shows the actual unread count.

## Map

`GET /api/map/issues` is authenticated. Filters: category, priority, status (including OPEN), departmentId, from/to calendar dates in IST, and demo=true/false. The response includes independent root issues, shown/total/truncated and recurring zones. Maximum displayed sample: 500, newest first.

Markers cluster at wider zoom levels; selecting a cluster zooms in. Selecting a list row centers its marker. The density toggle weights visible marker clusters; recurring areas separately group the displayed sample into 0.01-degree cells. Dates and empty/error states are explicit.

Owners, admins and currently assigned active officers see authorized coordinates and a detail link. Everyone else receives rounded coordinates and generic category/department/status information. No other citizen's identity, title, description, media, exact landmark or private detail link is returned. Rounding is approximate location protection, not a guarantee of anonymity.

The existing React/OpenStreetMap implementation supports keyboard panning, dragging, zoom, attribution, GPS and manual coordinate entry. Tile outages do not erase the data list. No Leaflet package is installed.

## Notifications

- `GET /api/notifications?page=1&unread=true`: own notices only, page size 20, unread total.
- `PATCH /api/notifications/:id/read`: own notice, idempotent first read timestamp.
- `POST /api/notifications/read-all`: `{before: ISO timestamp}` marks own notices through the displayed cutoff.

Submission, completed analysis, assignment, acceptance, work start, resolution submission, verification/rework, admin changes and SLA breaches generate appropriate recipient notices. Linked citizens receive closure/rework/deadline updates pointing to their own report. Video candidates and confirmed alerts use the same delivery worker.

The complaint/incident stores notification intent in the same atomic write as its state transition. A worker retries delivery every three seconds, using a unique `(userId, key)` index. A crash between delivery and acknowledgment does not duplicate notices or reset read state. Complaint mutations also attempt immediate in-app delivery after commit. The browser refreshes notices and relevant dashboards every three seconds while visible, and on focus or cross-tab invalidation. These intervals are polling targets, not delivery guarantees during an outage.

## SLA escalation

Open independent issues with a saved deadline before now receive `SLA_BREACHED`, an automatic escalation marker and recipient notices. A conditional write prevents repeat events for the same deadline. Resolved/linked reports are excluded. Manual escalation reasons are retained. Changing a complaint's deadline can create a later breach event; editing a global rule does not retroactively rewrite saved deadlines.

This remains a single-API-process prototype. Optional email/SMS/WhatsApp gateway adapters and a durable retry queue are now implemented; they remain disabled until a gateway and verified recipient consent are configured. No external agency is contacted. See [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md).
