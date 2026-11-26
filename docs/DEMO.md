# SHINRAI demonstration walkthrough

Start `npm.cmd run dev` and open http://localhost:5173. Admins use `/admin/login`; citizens and officers use `/login`. Enter credentials normally; public demo-role buttons have been removed. Use a browser with WebM playback support for the bundled sample. Allow location only when you want GPS; manual coordinates work without permission.

## Optional opening: the SHINRAI film

Open the front page `/`. The video plays directly above the community feed and repeats automatically. The 1080p film follows a report through community discussion and resolution. It loops muted; use the speaker control for the original score. Playback pauses offscreen, and reduced-motion preferences keep it still until Play is chosen. The illustrated report and repair are brand storytelling. See [BRAND_FILM.md](BRAND_FILM.md).

## Start with the public community

Open the Home feed at `/community` on a phone-sized browser. Browse without signing in, use search/category/status filters, open a photo, and share a report link. All original reports, names, issue locations and uploads are public. The role workspaces keep internal work evidence and review notes protected.

Register two dedicated citizen accounts in separate browser profiles. As one citizen, use the teal + button to report an issue with a photo, category, location and hashtags. Watch the already-open Home feed update. As the second citizen, open the report, upvote it and follow the discussion. As an Officer or Admin, add an official reply; the author can reply beneath it. Show the follower's saved notification and the author's Profile tabs/bio/counts. Comments and status update through three-second polling.

See [COMMUNITY.md](COMMUNITY.md) for public routes and data boundaries. Continue in the existing role workspaces for assignment and field work.

## 1. Show the city overview

Sign in as Admin (`admin@shinrai.demo`, `Shinrai@123`). Load the demo dataset from Overview if needed. Open Issue map, select Demo dataset only, switch between markers and density, filter a category and select an issue. The 30 synthetic reports represent 27 independent issues and 3 links. Show live analytics and SLA monitoring. The figures are from local saved records, not measured public outcomes.

## 2. Follow a new citizen report

Sign in with a citizen account, or register a dedicated citizen. Submit a clear pothole description, landmark, coordinates and optional photo. Wait for saved analysis; inspect urgency factors, routed department and deadline. If there is an eligible nearby text match, inspect the safe preview and choose Add my report, or keep this demonstration report independent so it can be assigned.

On the Admin Overview, the report appears automatically in Unassigned / Pending, including while analysis runs. Assign it after routing completes and show the named officer on the citizen card and the officer task queue. Open Notifications to see receipt/analysis and assignment updates. Refresh the complaint to demonstrate persistence. Original reports and uploads are also available in the public feed. Internal field evidence, work/review notes and account contacts remain protected.

Before assigning it, open the responsible officer's dashboard. Its Notifications panel receives the routed department report with the citizen's name, category, location and actual submission time. Click **View complaint** to mark that update read and open the public report. After the admin assigns it, the assignment notification opens the officer's protected work page. Other departments receive no department alert.

## 3. Complete actual field work

As Admin, assign the independent analyzed report to its department's officer. The primary officer demo belongs to Roads & Infrastructure. As Officer, accept it, upload BEFORE evidence, start work, add notes, upload AFTER evidence and submit resolution notes. It is now awaiting verification, not closed.

As Admin, open Verification. Optionally reject once with a reason; the officer must supply fresh AFTER evidence and resubmit. Verify the final work. As Citizen, revisit the complaint and notification center; closure and linked-report effective status follow the saved review.

Show the citizen dashboard's closure notification, including the saved resolution excerpt. Open it to see the full notes, evidence, department and timestamps in the field-work record. Verified work distinguishes the completing officer from the verifying admin. Only that selected notification becomes read; another citizen cannot access its private case or inbox entry. See [CITIZEN_OFFICER_WORKFLOW.md](CITIZEN_OFFICER_WORKFLOW.md) for the integration and checks.

Demo credentials are shared and sign-out revokes other sessions for that account. Use dedicated citizen/officer accounts if presenting concurrently in multiple browser profiles.

### Alternative: direct resolution

For a separate assigned issue, open it as its Officer and use **Mark issue resolved** with optional notes and proof. The citizen, admin and officer dashboards update automatically, and the issue moves into Resolved / Closed. Show the citizen and admin resolution notifications. This path records officer closure without claiming administrator verification. A pending or rejected review must still use the review workflow. External channels remain off until configured; see [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md).

## 4. Demonstrate video review

As Admin open Video reviews, choose Use synthetic traffic demo and wait for its bundled file. Camera metadata identifies it as synthetic. Click Analyze video. The saved record shows actual processing state, analyzed frame count and motion candidates from the Python service. Click a timestamp and play the clip.

Explain that this is motion screening, not trained collision recognition. Add review notes, confirm the synthetic incident, then add alert notes and choose Send in-app alert. Show the saved receipt and notification. An active officer in Emergency / Traffic also receives the alert summary if one has been configured in Directory. Nothing contacts emergency services.

## 5. Show reliability and limits

Refresh the saved complaint/video/read notification. Show the workflow history and preserved evidence. Startup uses the existing database and files; loading the dataset again does not reset work. For an AI outage demonstration, explain saved-failure/retry behavior or use the automated tests; do not kill unrelated services.

Maps require internet for OpenStreetMap tiles. If unavailable, markers, coordinates and the list still work. The video sample is bundled locally. Avoid claiming accuracy percentages, genuine repair evidence, a trained accident model, emergency dispatch, government connectivity or a public deployment.

For a public host use [DEPLOYMENT.md](DEPLOYMENT.md); Docker configuration has not been exercised on this Windows machine.



## Staff accounts and personal reporting

As Admin, choose **Add officer** on Overview. Create an officer with a name, designation, department, email and initial password, or grant access to an existing citizen without changing their password. Sign in as that officer and switch between **Citizen workspace** and **Officer workspace** in the sidebar. In the officer dashboard, use **My department ? unassigned** for intake and **All public reports** to find reports from other departments. Assign through Admin Overview before doing field work. See [STAFF_WORKSPACES.md](STAFF_WORKSPACES.md).
