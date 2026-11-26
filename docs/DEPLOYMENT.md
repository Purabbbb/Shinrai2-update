# Deployment preparation

The release runs locally. These Docker/HTTPS files are prepared for a single-host deployment; **Docker was unavailable on the development machine, so container builds and public HTTPS have not been validated here**. No website has been published.

## Files and services

`Dockerfile` builds the Node API and React assets; the API serves both. `ai-service/Dockerfile` runs FastAPI. `compose.production.yml` adds MongoDB and Caddy. Only Caddy exposes ports 80/443. API, AI and MongoDB communicate on a private Docker network. Persistent named volumes hold the database, uploads/internal evidence and TLS data. The API runs as an unprivileged user and trusts one reverse proxy; keep it behind Caddy.

The production service requires a strong JWT secret, MongoDB URI and an exact HTTPS frontend origin. Cookies are Secure/HttpOnly. Demo mode defaults to false. Default departments and SLA rules initialize independently from demo accounts.

## On the deployment host

Use a host with Docker Compose, sufficient persistent storage and a domain pointing at its public IP. Allow inbound TCP 80/443. Use a fresh production database instead of exposing your demonstration database.

1. Copy the source and copy `.env.production.example` to a private `.env.production` file.
2. Set `DOMAIN` to your real DNS name (no scheme/path). Set `JWT_SECRET` to at least 32 random characters; for example, generate 48 random bytes with your password manager or Node crypto. Keep `DEMO_MODE=false` for actual users.
3. Build and start:

```sh
docker compose --env-file .env.production -f compose.production.yml up -d --build
docker compose --env-file .env.production -f compose.production.yml ps
docker compose --env-file .env.production -f compose.production.yml logs --tail=100 web ai proxy
```

Caddy needs working DNS and public certificate-issuance connectivity. A hostname/certificate failure must be resolved before signing in.

## First administrator

Set `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in your host shell using private input or your secret manager. Password: 12-128 characters. Pass the environment values by name so the password is not copied into the command:

```sh
docker compose --env-file .env.production -f compose.production.yml exec -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD web node backend/dist/admin-create.js
```

The bootstrap creates one non-demo administrator and refuses an existing email. It never promotes an existing citizen. Clear the password variable afterward. Sign in through your HTTPS URL. In **Directory**, create an officer in each department that needs assignments. Include Emergency / Traffic if officers should receive reviewed video alert summaries. Public registration creates citizen accounts only.

For a local non-demo installation, set the same admin environment values and run `npm.cmd run admin:create` against your configured MongoDB. It also works without containers.

## Validate before inviting users

Verify HTTPS and `/api/health`, then register a dedicated citizen and complete a report, AI analysis, officer assignment, evidence upload, administrator verification and notification read. Verify original reports/uploads are publicly readable and another citizen cannot fetch internal work/review files or operational notes; see [COMMUNITY.md](COMMUNITY.md). Upload a short video, inspect its actual motion result, save a human review and verify the in-app alert. Restart services and confirm saved files, sessions and state remain available. Run the automated suites in a separate test environment; they use demo accounts and must not populate a live service.

Back up both MongoDB and the evidence volume together and practice restoring them. Keep the JWT secret stable across restarts. Do not run `docker compose down -v` against data you need; it removes the named volumes. Configure monitoring, log retention, storage limits and an operational support/recovery process before real public use.

## Remaining production work

The code targets one API process. Horizontal scaling needs shared coordination for structural duplicate changes, account/assignment races and rate limiting. Password recovery, contact verification UI, managed identity and external dispatch are not implemented. Optional email/SMS/WhatsApp gateway adapters are provided, but require an actual provider gateway and verified recipient consent; see [ASSIGNMENT_NOTIFICATIONS.md](ASSIGNMENT_NOTIFICATIONS.md). Include compose.notifications.yml to grant the API outbound gateway access. Live providers and that container configuration have not been validated here. Media signature checks are not antivirus or full server decoding. Adopt an appropriate upload retention/abuse policy and trusted media processing for public traffic.

The video service is a motion heuristic, not a validated accident model. It accepts browser-extracted frames and requires human review. Text analysis also remains a rules fallback. Neither synthetic reports nor passing workflow tests establish accuracy, safety or civic impact.

OpenStreetMap tiles are fetched by users' browsers and require internet; review the tile provider usage terms before a larger rollout. The application does not send user passwords or private evidence to a third-party inference provider.
