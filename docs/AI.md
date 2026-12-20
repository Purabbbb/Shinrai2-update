# SHINRAI AI Triage, Safety & RAG Pipeline

## 1. Layered Pipeline Overview
Every incoming complaint, chat question, or Lost & Found post passes through a layered, fail-safe pipeline:

1. **Deterministic Safety / Crisis Layer (`ai-service/app/safety/`)**
   - Zero-network, zero-LLM detector running **first** on `POST /safety/check` and `POST /classify`.
   - Detects `SELF_HARM_SUICIDE`, `MEDICAL_EMERGENCY`, `FIRE_ELECTRICAL_HAZARD`, `VIOLENCE_THREAT`, and `HARASSMENT_IMMEDIATE` across **English, romanized Hinglish, Devanagari Hindi**, common typos, and spaced-out letters (`s u i c i d e`).
   - Suppresses known benign metaphors (`"my phone died"`, `"fire drill"`) and explicit negations (`"no fire in the lab"`), while erring toward flagging when ambiguous.
   - **Backend actions on `isEmergency=true`:**
     - **Complaints:** Overrides category to `Emergency / Crisis`, sets `isConfidential=true`, `urgencyLevel="CRITICAL"`, `escalationLevel=2`, `status="ESCALATED"`, skips mentor review and normal SLA queue, and immediately dispatches `EMERGENCY_CRISIS` notifications to designated authorities and admins.
     - **Chat (`/api/chat/ask`):** Skips RAG and `UnansweredQuestion`; returns a fixed crisis card with helpline numbers from environment configuration and offers (never requires) a confidential ticket.
     - **Frontend:** Renders a prominent non-dismissable `CrisisBanner` with `tel:` tap-to-call links.

2. **Data-Driven Multilingual Rules Engine (`ai-service/app/classifier/`)**
   - Patterns live in `lexicon.json` (English, Hinglish, Devanagari, typos) and weights in `rules.json`.
   - Generic terms (`result`, `display`, `stress`, `gate`, `security`) require supporting context.
   - Supports pre- and post-term negation (`not`, `no`, `nahi`, `nahin`, `mat`, `band`, `नहीं`, `मत`, `बंद`) while preserving Hinglish fault phrases (`"wifi nahi chal raha"`).
   - Emits `secondaryCategories` for multi-label overlap and elevates water-near-electrical reports with a safety signal.
   - Duplicate similarity (`ai-service/app/duplicate/engine.py`) includes Devanagari tokenization and cross-script synonyms.

3. **Optional Groq LLM Layer (`ai-service/app/llm/groq_client.py`)**
   - Disabled by default (`LLM_ENABLED=false`). When enabled, uses `httpx` against `https://api.groq.com/openai/v1/chat/completions` with `Authorization` header only.
   - **Resilience:** configurable timeout (`GROQ_TIMEOUT_SECONDS`, default `6`), exponential backoff retries on `429`/`5xx` (max 2), circuit breaker (opens for 60s after 5 consecutive failures), bounded concurrency semaphore, and normalized-text SHA-256 LRU cache.
   - **Privacy & Security:** redacts emails, phone numbers, and enrollment/employee IDs before sending; skips confidential tickets unless `ALLOW_LLM_FOR_CONFIDENTIAL=true`; wraps untrusted ticket text in `<ticket_text>` delimiters; validates strict `json_schema` output with `json_object` fallback.
   - **Safety-Floor Merge (`ai-service/app/urgency/engine.py`):**
     - When safety signals or safety categories are present: `max(rules_score, llm_score)` (LLM can raise, never lower below the safety floor).
     - Otherwise: `0.4 * rules_score + 0.6 * llm_score`.
     - If `suspectedEmergency` is true and the local safety detector disagreed, raises to `HIGH` for human review (never auto-`CRITICAL`).

4. **Time & Academic-Calendar Context (`ai-service/app/context/`)**
   - Evaluates `createdAt` in `Asia/Kolkata` against `calendar.json` (configurable via `ACADEMIC_CALENDAR_PATH`):
     - Hostel/mess water, power, or security issues during `22:00–06:00 IST`.
     - Exam/ERP/IT/AV/electrical issues during configured `examWeeks`.
     - Classroom AV/Wi-Fi/ERP/electrical/HVAC issues during `lectureHours` (`08:30–17:00`, Mon–Sat, non-holiday).

5. **Override Feedback Loop & Hotspots (`backend/src/models/aiOverride.ts`, `backend/src/services/aiFeedback.ts`)**
   - Records `AiOverride` (storing one-way `textHash`, never raw confidential text) when admins change priority or category.
   - `GET /api/admin/ai-feedback` reports agreement rate, most-overridden categories, and confusion pairs.
   - `GET /api/admin/hotspots` flags block + category 7-day spikes (`>= 3x` 30-day baseline).
   - `scripts/tune_rules.py` proposes unified diffs to `rules.json` from exported overrides without auto-applying.

---

## 2. Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_ENABLED` | `false` | Enable Groq LLM triage & RAG |
| `GROQ_API_KEY` | `""` | Groq API secret key |
| `GROQ_MODEL` | `""` | Groq model ID (e.g. `llama-3.3-70b-versatile`) |
| `GROQ_TIMEOUT_SECONDS` | `6` | HTTP timeout for Groq calls |
| `ALLOW_LLM_FOR_CONFIDENTIAL` | `false` | Allow sending confidential tickets to LLM |
| `LLM_PROVIDER` | `fallback` | RAG provider (`groq`, `gemini`, `openai`, `fallback`) |
| `ACADEMIC_CALENDAR_PATH` | `""` | Optional custom path to `calendar.json` |
| `CAMPUS_SECURITY_PHONE` | `""` | **Admin must verify** — 24x7 campus security phone |
| `CAMPUS_MEDICAL_PHONE` | `""` | **Admin must verify** — campus medical center phone |
| `COUNSELLING_PHONE` | `""` | **Admin must verify** — student counselling phone |
| `NATIONAL_EMERGENCY_NUMBER` | `""` | **Admin must verify** — national emergency number (e.g. `112`) |
| `MENTAL_HEALTH_HELPLINE` | `""` | **Admin must verify** — mental health helpline |
