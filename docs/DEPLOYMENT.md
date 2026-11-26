# Deployment Guide (Render + MongoDB Atlas)

This project deploys cleanly to Render using [render.yaml](../render.yaml) with 3 services:
1. `shinrai-api` (Docker web service — Express API + static frontend fallback)
2. `shinrai-ai` (Docker private service — FastAPI classifier, similarity, and RAG service)
3. `shinrai-frontend` (Static site — Vite React build)

## 1. MongoDB Atlas Setup (Including Optional Vector Search Index)
1. Create a MongoDB Atlas cluster and copy the connection string into `MONGODB_URI`.
2. (Optional, for semantic vector search in the RAG chatbot) In Atlas Search → **Create Search Index** → **JSON Editor** on the `knowledge_chunks` collection, name it `knowledge_vector_index`:
   ```json
   {
     "fields": [
       { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
       { "type": "filter", "path": "audience" }
     ]
   }
   ```
   *(Use `1536` dimensions if using OpenAI `text-embedding-3-small`, or `768` for Gemini `text-embedding-004`.)*
3. Set `VECTOR_SEARCH_ENABLED=true` on `shinrai-api` once the index is active. If disabled or unconfigured, the app automatically falls back to keyword/BM25-style retrieval.

## 2. Environment Variables on Render
Set these on `shinrai-api`:
- `MONGODB_URI`: Atlas connection string
- `JWT_SECRET`: Auto-generated or 32+ random characters
- `FRONTEND_ORIGIN`: Exact HTTPS URL of `shinrai-frontend` (e.g., `https://mru-helpdesk.onrender.com`)
- `ALLOWED_EMAIL_DOMAINS`: Comma-separated university domains (e.g., `manavratna.edu.in,mru.edu.in`)
- `UNIVERSITY_NAME`, `UNIVERSITY_SHORT_NAME`, `UNIVERSITY_LOGO_PATH`
- `REQUIRE_EMAIL_VERIFICATION`: `true` in production (requires `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM`)
- Persistent disk mounted at `/app/uploads` (`UPLOAD_DIR=/app/uploads`)

Set these on `shinrai-ai`:
- `LLM_PROVIDER`: `gemini` or `openai` (or `fallback` for zero-cost extractive answers)
- `LLM_API_KEY`: Your provider API key
- `LLM_MODEL`: e.g. `gemini-2.0-flash` or `gpt-4o-mini`
- `EMBEDDING_MODEL`: e.g. `text-embedding-004` or `text-embedding-3-small`

Set these on `shinrai-frontend`:
- `VITE_API_ORIGIN`: Exact HTTPS URL of `shinrai-api`
- `VITE_UNIVERSITY_NAME`, `VITE_UNIVERSITY_SHORT_NAME`, `VITE_ALLOWED_EMAIL_DOMAINS`

## 3. Migrating an Existing Civic Database
If your MongoDB instance still holds old `SHINRAI` civic records (`CITIZEN`/`OFFICER`, `citizenId`), run a dry run first:
```bash
node backend/dist/migrate-civic-to-university.js
```
Then apply when ready:
```bash
node backend/dist/migrate-civic-to-university.js --apply
```
Or, for a clean university launch on a fresh database, run `npm run seed` (with `DEMO_MODE=true` only in staging/demo).
