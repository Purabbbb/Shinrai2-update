# Changelog

## Unreleased — Safe Multilingual AI Triage, Crisis Detection & Groq Integration
- **Phase 1 (Emergency & Crisis Detector):** Added deterministic multilingual safety engine (`ai-service/app/safety/`) for English, Hinglish, and Devanagari (`SELF_HARM_SUICIDE`, `MEDICAL_EMERGENCY`, `FIRE_ELECTRICAL_HAZARD`, `VIOLENCE_THREAT`, `HARASSMENT_IMMEDIATE`) with `POST /safety/check`, immediate `CRITICAL` escalation, `EMERGENCY_CRISIS` notifications, crisis-first chat response, and non-dismissable `CrisisBanner` UI.
- **Phase 2 (Groq Client & LLM Merge):** Added resilient `httpx` Groq client (`ai-service/app/llm/groq_client.py`) with PII redaction, confidential-ticket skip, circuit breaker, LRU cache, structured `json_schema` output with `json_object` fallback, safety-floor urgency merge, Groq RAG provider, bounded chat history, and `x-goog-api-key` header fix for Gemini.
- **Phase 3 (Multilingual Rules & Similarity):** Extracted classifier patterns into `ai-service/app/classifier/lexicon.json`, added context guards for generic words, pre/post negation scoping, multi-label `secondaryCategories`, water+electrical safety escalation, and Devanagari duplicate tokenization.
- **Phase 4 (Academic Calendar Context):** Added `Asia/Kolkata` hostel night window, exam week, and lecture hours urgency factors via `ai-service/app/context/`.
- **Phase 5 (Feedback Loop & Hotspots):** Added `AiOverride` model, `GET /api/admin/ai-feedback`, `GET /api/admin/hotspots`, Admin Analytics cards, and `scripts/tune_rules.py` diff proposer.
- **Tests & CI:** Added `ai-service/tests/eval.jsonl` (156 cases), `ai-service/tests/eval.py` (100% emergency recall gate), mocked Groq unit tests, backend emergency/feedback integration tests, GitHub Actions CI workflow, and `docs/AI.md`.
