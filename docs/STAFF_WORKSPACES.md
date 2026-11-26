# Staff accounts and live complaint queues

## Sign in

The public site has **Sign in** for citizens/officers and **Admin login** at `/admin/login`. Staff credentials are entered normally. The old public role buttons and credential disclosure have been removed; `/api/auth/demo` returns only whether demo mode is enabled. Public registration still creates citizens only.

The existing local administrator is `admin@shinrai.demo`, password `Shinrai@123`, when demo mode is enabled. Its stored credentials have not been replaced. For deployment, keep demo mode off and provision your one or two real administrators privately with `admin:create`, as described in [DEPLOYMENT.md](DEPLOYMENT.md). No public form creates administrators.

## Add an officer

1. Sign in as Admin and select **Add officer** on Overview or in the sidebar.
2. Choose **New officer account**, then enter name, email, initial password (12–128 characters), role/designation and department. This always grants Officer access; designation is a job title, not permission to create an admin.
3. Alternatively choose **Existing citizen**, enter their email and choose a designation/department. Their name, password, user ID, existing reports and notifications are retained. Existing sessions are revoked, so they sign in again with their current password.
4. The officer signs in through `/login`. The sidebar provides **Citizen workspace** and **Officer workspace** under the same account. Switching workspace does not sign out or create a second identity.

The Directory polls for saved changes. Officer access can be deactivated after open tasks are reassigned or completed; their personal citizen access remains available. Account-wide disablement still blocks every workspace.

## Find and assign a real report

Admin Overview shows the live **Complaint workflow**, including reports before analysis finishes. Search the complaint reference to find it. After routing, select an active officer in its department and assign it. If none is available, **Add an officer for this department** opens the creation form with the department selected.

The Officer dashboard now puts work ahead of notification history:

- **My department · unassigned** shows saved independent reports routed to the officer's department, including reports submitted before the officer account existed. Officers can use **Take case** on an unassigned report; a versioned server-side write ensures only one simultaneous claimant wins, then moves the case into My assignments and sends assignment notifications.
- **All public reports** allows an officer to find any public report by reference, title or location. It opens the existing public detail page without granting private case or resolution permissions.
- **My assignments** lists work actually assigned to that officer. Only these records open the protected field-work screen.
- **Notifications** remains available below the queues and from the bell/inbox.

A streetlight routed to Electricity does not become a Roads officer's assignment. It is visible through All public reports; an admin must assign it to an Electricity officer. This is different from a missing report or a static dashboard. All three workspaces continue polling saved state every three seconds while visible.

## Access contract

`User.role`, the existing Officer profile and complaint `citizenId`/`officerId` remain authoritative. No client-side workspace choice changes server privileges.

| Endpoint/action | Citizen | Officer | Admin |
| --- | --- | --- | --- |
| Create report / personal summary | Own | Own | No personal reporting |
| General complaint list | Own | Own personal reports | All |
| Protected complaint detail / evidence | Own | Own or actively assigned | All |
| `/api/officer/tasks/:id` | Denied | Actively assigned only | Use admin case routes |
| `/api/officer/intake` | Denied | Active profile; public projection only | Use admin queues |
| Create or grant officer access | Denied | Denied | Allowed |
| Assign officers | Denied | Denied | Allowed |
| Work commands / direct resolution | Denied | Actively assigned only | Existing admin resolution/review rules |

Personal ownership does **not** permit an officer to resolve a report assigned to someone else. Internal notes and proof remain private. Complaint creation/analysis/notifications reuse the existing durable workflow; the new intake list is independent of notification history.

## Validation

- Production source build completed.
- All 72 backend tests passed. New coverage includes credential non-disclosure, administrator sign-in checks, new officer personal reporting, preserved citizen credentials on access grant, old-session revocation, field mutation boundaries, intake for older reports and public projection privacy.
- Browser validation: all 22 Playwright end-to-end tests passed, including the live citizen → admin assignment → officer resolution flow.

See [CITIZEN_OFFICER_WORKFLOW.md](CITIZEN_OFFICER_WORKFLOW.md) for notification durability and [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md) for resolution transitions and external delivery configuration.
