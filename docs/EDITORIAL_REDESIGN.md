# SHINRAI editorial UI

This is a presentation update to the existing React application. The cream, olive and terracotta system takes its spacing, typography and ruled compositions from the supplied editorial reference. No reference branding, café copy or photography has been copied.

## Audit before implementation

The application uses React 18, TypeScript, Vite and Tailwind, with eight feature style sheets. React Router, the authentication provider, cookie-based API client, resource polling and cross-tab update events connect the screens to Express, MongoDB and the Python analysis service. Existing React forms own their validation, drafts, uploads, submission references and error recovery. These remain in place.

The following page families were inventoried before the styling changes:

| Area | Existing screens |
| --- | --- |
| Public | Community home, grievances, discover, issue detail/discussion, report creation, profile/about/reports/comments, notifications |
| Entry and information | Sign in, registration, about/landing, project roadmap, missing-page and access states |
| Citizen | Overview, report form, complaints/search, complaint detail, analysis/duplicates, account, map, notifications |
| Officer | Overview/assignments, work detail, evidence and resolution forms, account, map, notifications |
| Admin | Overview/analytics, assignment desk, complaint queue/detail, verification, SLA editor, directory/team management, video review list/detail, account, map, notifications |

Shared components include navigation, alerts/toasts, report cards, status badges, public discussion, photo/video viewers, upload tiles, map controls, charts, workflow boards and dialogs. Existing breakpoints and reduced-motion handling were reviewed. Available imagery consisted of user uploads, a conceptual SVG city illustration, the original brand film and a labeled synthetic traffic sample.

The backend routes, schemas, authentication, permissions, client API services, hooks, type contracts and existing tests are unchanged. `App.tsx` retains every route. The only page markup change moves the existing home film and location controls above the feed columns; its filters, forms and API calls are unchanged. The chart and map component edits change colors only.

## Theme and maintenance

- `frontend/src/theme.css` owns the palette, typography stacks, rules, surface and control radii.
- Existing feature style sheets now reference the shared palette instead of their previous dark/purple or teal colors.
- `frontend/src/editorial.css` composes the public masthead, split film introduction, community feed, discussion, profile, forms, role workspaces and responsive layouts.
- Operational tables retain local horizontal scrolling; the page itself must fit the viewport.
- Status meaning remains in text, icons and labels. Color is supplementary. Uploaded evidence is not recolored or replaced.
- Map tiles retain their original appearance for legibility. Marker and chart colors use the shared theme.
- The film is still a real 15-second, 1080p, 60fps MP4 with original stereo audio. Its rendering source now uses the editorial palette and gentler easing. Autoplay, mute, seek, fullscreen, visibility handling and looping are unchanged. Reduced motion and data-saving preferences still pause automatic playback.

The requested font stacks are Cormorant Garamond and Inter. Their download could not execute because automatic approval review returned a service availability error (HTTP 404). The app currently uses installed fallback fonts: Baskerville Old Face/Georgia for display and Segoe UI for text. Fonts are not loaded from an external CDN, and no CSP change was made. Once licensed font assets are available, add local `@font-face` definitions in `theme.css`; the design already references the two centralized font variables. The film must then be rendered again with those fonts loaded in the renderer.

## Verification

The redesign is checked with the existing browser workflow suite and a read-only responsive route review. `.tools/editorial-baseline.json` records source hashes from before the redesign, allowing the protected implementation to be compared without relying on visual inspection. Local review scripts and screenshots live under `.tools/` and are not part of the shipped UI.

Completed checks on 26 September 2026:

- Frontend TypeScript validation and production build passed.
- All 21 existing end-to-end tests passed against the running API and database, covering authentication, reporting/media, duplicate analysis, assignment, field evidence, verification, direct resolution, all three dashboards, discussion/replies/reactions, notifications, maps, directory, video review, and the four film scenarios.
- A read-only review inspected 97 views across 41 distinct paths at 1440px desktop, 390px phone and selected 820px tablet widths. No page-level overflow, application alerts or JavaScript errors were observed. Two urgency-related text contrast cases were identified and corrected.
- A final 19-view review of the corrected labels, roadmap, home, entry pages and citizen cards found no overflow, text-contrast findings, alerts or JavaScript errors in the inspected views. This automated color check evaluates visible text against composed solid backgrounds; it does not certify all image overlays or replace a full accessibility audit.
- Hash comparison confirmed that all 72 inventoried protected source/test files remained unchanged, including backend/AI implementation, route definitions, API clients, auth/resource hooks and data types.
- The recolored MP4 retains 900 frames, 1920 × 1080 resolution, 15 seconds, 60fps and original AAC stereo. Its playback controls and continuous loop passed the existing browser tests.

Review results: `.tools/editorial-route-review.json`, `.tools/editorial-final-review.json`. Screenshots: `.tools/screenshots/editorial/routes/`. Browser verification used local Chrome; physical mobile devices were not exercised.

Run `npm.cmd run build --workspace frontend` to rebuild the frontend. The existing local preview reads the new build at http://localhost:5173. Use `npm.cmd run dev` when the full local stack is stopped. No database reset, migration or seed is needed for the design update.
