# SHINRAI public community

The app opens at **http://localhost:5173/community** (also the default `/` route). This is a mobile-first React web interface in the existing application. It uses the current React/Tailwind toolchain with a scoped CSS design system, not a separate React Native binary. The citizen, officer and administrator workspaces remain available through Profile and their existing URLs.

## Screens and interactions

| Screen | Connected behavior |
| --- | --- |
| Home | Every original report, newest first; location selector, literal search, status/category filters, large photos/video, public status, likes, comments, sharing and a report FAB |
| Grievances | All reports, with an additional My reports filter for signed-in users |
| Issue detail | Full public description/uploads, precise issue location, status timeline, assigned officer, follow control, upvotes and public discussion |
| Create report | Photo/video preview grid, category, landmark, GPS/map/manual coordinates, optional hashtags and description; successful save opens the public detail immediately |
| Discover | Actual report counts by category, linked to the filtered feed |
| Notifications | Personal persisted inbox, unread filter, per-notice/all-read controls and discussion links |
| Profile | Initials avatar, name, trusted role badge, editable own bio, actual Reports/Comments/Resolved counts, About/My reports/Comments tabs |

The five-tab bottom bar is fixed on phones. A sidebar replaces it on wide screens. Sheets use native dialogs with Escape, focus handling and a labelled close control. Loading skeletons, empty/error states, accessible refresh buttons and feed pull-to-refresh are included. Share uses the device share sheet when available, otherwise a public URL and copy control. Report photos open in a sheet; videos have playback controls. The comment composer follows visual viewport changes and hides the tab bar when the keyboard inset is detected.

The palette is defined in `frontend/src/community.css`: background `#F8FAFC`, white surfaces, primary `#0D9488`, primary dark `#0F766E`, high priority `#F97316`, success `#10B981`, warning `#FBBF24`, text `#0F172A`, secondary text `#64748B`, borders `#E2E8F0`. Cards use 18px corners, subtle shadows and pastel status chips. Reduced-motion preferences are respected.

## Public visibility and protected operations

**Every existing and new complaint is public through the community API**, including linked reports. Public data includes author name/role/profile link, title, description, hashtags, exact issue coordinates and landmark, original photos/video, effective status/priority, assigned officer name and generic milestones. Reports appear before AI analysis finishes. Category filters use the citizen selection until an inferred category becomes available.

Original uploads intentionally have public streaming URLs under `/api/community/reports/:id/media/:mediaId`. Uploads still live outside the static frontend; filenames are generated and bytes are served only after finding the requested original media entry. Internal BEFORE/AFTER evidence, direct-resolution proof, archived review files and CCTV originals are excluded from this route.

Private operational fields are never spread into public responses: account email/contacts, password/session data, internal actor IDs, file storage keys, request hashes, work notes, resolution notes, review reasons and notification outboxes are omitted. The existing `/api/complaints` and role APIs retain their owner/currently-assigned-officer/admin authorization. Access to a public discussion does not grant permission to assign, resolve or read an internal case record.

The older role map and duplicate preview still show limited summaries. Their reduced detail is no longer a guarantee that the underlying original report is private: the public community is now the intended place to read it. No destructive database migration or copying of old reports is involved.

## Community REST API

Paths below include `/api/community`. Public GET requests work without signing in; valid sessions personalize likes/follows. Expired cookies are cleared on public GET requests. Mutations still require a valid active account and existing same-origin checks.

| Method / path | Input and response |
| --- | --- |
| `GET /reports` | `page`, `search`, `area`, `category`, `status`, `author`, optional paired `latitude`/`longitude`; `{reports,total,page,pages}`, 12 reports per page |
| `GET /reports/:id` | SHN reference; `{report}` with explicit public fields, original media URLs, counts, following and timeline |
| `GET /reports/:id/media/:mediaId` | Original public image/video bytes, including byte-range playback |
| `GET /discover` | `{categories:[{name,count}],total}` from saved reports |
| `GET /reports/:id/comments?page=1` | `{comments,total,page,pages}`, 20 newest comments per page |
| `POST /reports/:id/comments` | Any signed-in role; `{clientRequestId: UUID, body: string, parentId: ObjectId or null}`; HTTP 200 `{comment}` for first save and replay |
| `POST /reports/:id/follow` | Any signed-in role; `{active:boolean}`; `{following:boolean}` |
| `POST /reports/:id/like` | Any signed-in role; `{active:boolean}`; `{liked,likes}` |
| `POST /comments/:id/like` | Any signed-in role; `{active:boolean}`; `{liked,likes}` |
| `GET /profiles/:id` | User ObjectId; `{profile:{id,name,role,bio,joinedAt,stats}}` |
| `GET /profiles/:id/comments?page=1` | Public comments by that user, with report links |
| `PATCH /profile` | Own profile only; `{bio:string}` (at most 240 characters) |

Status filters are `OPEN`, `PENDING`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`. Public status uses the existing stored enum; `StatusChip` translates it for display. Status/assignment/priority/closure read through linked roots so the feed agrees with role dashboards. Search matches literal title, description, SHN reference, hashtags and landmark; area matches the landmark. Paired coordinates select reports within 5 km. Filter inputs are validated, not passed to MongoDB as arbitrary query objects.

Creation remains `POST /api/complaints`, available to citizens and officers reporting personally, using its existing authenticated JSON/multipart contract. The optional `hashtags` array accepts up to eight tags, each 1-32 letters, digits or underscores. Multipart encodes it as JSON. Limits remain three JPEG/PNG/WebP photos of up to 5 MB each and one MP4/WebM video of up to 20 MB. Existing requests without hashtags remain compatible with their retry hashes.

## Discussion, reactions and notifications

Comments are plain text (1-2,000 characters). Author identity and role badges come from the authenticated account and saved users, never a client-supplied role. Officer/admin comments receive the Official reply treatment. Replies must reference a comment on the same report; at most four reply levels are allowed. Loaded parents render nested; a reply whose parent is on another page shows a safe parent preview.

Comment UUIDs are unique per author and bound to report/body/parent with a request hash. A lost-response retry returns the saved comment; altered reuse returns 409. The composer retains text/reply target on failure. Reaction and follow writes set a desired boolean state instead of toggling on the server. Unique indexes and derived reaction counts prevent retry double-counting. Community likes are separate from the original duplicate-association API.

**On comment commit**, the report creator, active followers and parent-comment author receive a `COMMUNITY_COMMENT` notice, excluding the author and duplicate recipients. Comment and recipient intent save atomically in the same document. Immediate delivery uses the existing notification helper; the three-second worker recovers pending intent after failure/restart. Unique delivery keys preserve one notice per recipient and do not reset read state. The linked destination opens the public report with a comment anchor. If that older comment has moved beyond the newest 20 comments, use discussion pagination to reach it. External delivery uses the existing optional, disabled-by-default gateway adapters and verified consent rules in [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md).

Feed/detail/discussions/profile/inbox use existing three-second visible-page polling and refresh on focus. Mutations trigger existing cross-tab invalidation without broadcasting complaint contents or tokens. New comments and assignments appear without a manual reload; polling is near real-time and depends on service/network availability.

## Implementation map

- `frontend/src/components/community/ReportCard.tsx`: feed/detail card and media grid.
- `frontend/src/components/community/CommentThread.tsx`: nested comments, trusted badges, official style and comment reactions.
- `frontend/src/components/community/CommentInput.tsx`: retry-safe composer and keyboard inset handling.
- `frontend/src/components/community/Common.tsx`: StatusChip, Avatar, RoleBadge, ShareButton, LikeButton, Sheet and loading/error controls.
- `frontend/src/pages/community/`: feed, detail, create, discover, profile and inbox.
- `frontend/src/layouts/CommunityLayout.tsx`: responsive navigation and public shell.
- `backend/src/routes/community.ts`: public reads and authenticated community commands.
- `backend/src/services/community.ts`: explicit public projections and derived counts.
- `backend/src/models/community.ts`: comments, reactions and follows, with uniqueness/recovery indexes.

Run with `npm.cmd run dev`; restart the compiled launcher after source edits. Use a separate citizen account in each browser profile for simultaneous demonstrations. Registering as a citizen cannot grant an official role.

Validation is recorded in [VERIFICATION_COMMUNITY.md](VERIFICATION_COMMUNITY.md). This release does not add a native APK, custom avatar uploads, comment moderation/edit/delete tools or production hosting. Physical-device keyboard behavior and native sharing should receive a device check before distribution. See [DEPLOYMENT.md](DEPLOYMENT.md) for the existing deployment boundaries.
