# Manav Rachna University — Campus Help, Issue Resolution & Knowledge Portal

A university-exclusive campus helpdesk, issue-resolution workflow, Lost & Found board, Knowledge Base, and RAG-powered Campus Assistant built on React + Vite + TypeScript, Express + TypeScript + Mongoose + MongoDB, and Python FastAPI.

## Four Core Pillars
1. **Issue Reporting & Multi-Level Resolution**:
   - **Students**: `SUBMITTED` → `PENDING_MENTOR` → `FORWARDED` → `ACCEPTED` → `IN_PROGRESS` → `SOLVED` → `CLOSED` (with `RETURNED_TO_REPORTER`, `REJECTED`, `NOT_SOLVED`, `REOPENED`, and automatic/manual `ESCALATED` to Department Head and University Admin).
   - **Faculty**: Skips mentor review and routes directly to the department or Department Head based on per-issue-type routing rules.
   - **Confidential Issues**: Harassment/ragging, counselling, and academic grievance tickets are hidden from campus feeds and visible only to the reporter, designated authority, and Administration.
2. **Knowledge Base & Self-Service**:
   - Searchable Help Center, quick-fix checklists per issue type, live **"Did this solve your problem?"** suggestions while typing a ticket, document upload (`.txt`, `.md`, `.pdf`, `.docx`), and **"Suggest as FAQ"** from solved tickets.
3. **Lost & Found**:
   - Post LOST/FOUND items with campus block, photo, in-app-only contact, auto-matching, proof-based claim verification, Security Office deposit tracking, and a shortcut to the ID Card reissue request.
4. **RAG Campus Assistant**:
   - Grounded Q&A over published Knowledge Base articles, uploaded handbooks, quick-fix checklists, and department directory. Supports English and basic Hinglish, citations with last-updated dates, honest "I don't know" fallback, chat-to-ticket handoff, and unanswered-question tracking for admins.

## Configuration & Placeholders
University branding and allowed email domains live in:
- Backend: [universityConfig.ts](backend/src/universityConfig.ts) + environment variables
- Frontend: [universityConfig.ts](frontend/src/universityConfig.ts) + `VITE_*` environment variables

See [.env.example](.env.example) for all configurable keys.

## Local Development
1. Install dependencies:
   ```bash
   npm ci
   pip install -r ai-service/requirements.txt
   ```
2. Copy `.env.example` to `.env` and set `MONGODB_URI` (or use local MongoDB on port `27018`).
3. Start the AI service, backend, and frontend:
   ```bash
   uvicorn app.main:app --app-dir ai-service --port 8000
   npm run dev:backend
   npm run dev:frontend
   ```
4. Run checks & tests:
   ```bash
   npm run typecheck
   npm run build
   npm run test:ai
   node --experimental-strip-types --test backend/tests/campus.test.ts
   ```

## AI Safety, Groq Triage & Evaluation
See [docs/AI.md](docs/AI.md) for the emergency/crisis detector, multilingual classification rules, Groq LLM integration, academic-calendar urgency context, and override feedback loop.

```bash
# Run AI unit tests & 150+ case safety/accuracy evaluation (enforces 100% emergency recall)
PYTHONPATH=ai-service python -m unittest discover -s ai-service/tests
python ai-service/tests/eval.py

# Run campus & safety/feedback backend tests
node --experimental-strip-types --test backend/tests/campus.test.ts backend/tests/safety_and_feedback.test.ts
```
