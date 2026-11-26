# Phase 9: polished demonstration release

The nine-phase navigation is connected. Maps, notification state, video review, admin account provisioning and synthetic report labels are present in responsive desktop/mobile workspaces. Original reports and saved work are preserved.

## Presentation dataset

Load from admin Overview or `npm run seed:demo` with database/AI available and demo mode enabled. Thirty uniquely keyed synthetic reports cover Faridabad landmarks including NIT, Sector 15/16/21, Bata Chowk, Ballabhgarh and Surajkund. There are 27 independent issues and 3 curated linked reports. Their text is processed by the actual local classification/urgency service; work stages, history, dates and illustrated before/after evidence are synthetic presentation fixtures.

The dataset includes pending assignment, assigned, accepted, in-progress, verification-pending and verified examples, plus overdue cases. Assignment uses existing configured officers only. Illustration files are visibly marked DEMO BEFORE/AFTER and report pages show demo badges. Density/analytics count saved data, including these synthetic records. This dataset is not a training/evaluation dataset and supplies no accuracy evidence.

Unique seed keys and insert-only behavior make reload safe: it adds missing demo records without resetting existing reports, passwords, settings, read state or completed demo work. A partial load can be retried. Existing test and user reports remain alongside it; select Demo dataset only on the map for a clean presentation.

## Operational setup

Departments and initial SLA targets initialize even when demo accounts are disabled. `admin:create` bootstraps a dedicated non-demo administrator without promoting or overwriting existing accounts. Admin Directory creates field accounts with department assignments; an officer with open tasks cannot be deactivated or moved until work is completed/reassigned. Officer profile updates reject stale saves.

See [DEPLOYMENT.md](DEPLOYMENT.md) for HTTPS/container files, private volumes, bootstrap instructions and validation still required on a deployment host.

## Honest release scope

Ready for a local capstone demonstration of connected workflows. Public deployment was not performed. Docker is not installed here, so container build/HTTPS issuance remain unverified. AI remains the labelled text/motion fallback; it is not an evaluated accident detector. Notifications remain in-app only. The prototype uses one API process; multi-instance coordination, managed identity recovery, production observability and operational rollout require further work.
