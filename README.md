# Eddie

Eddie is a React app with a FastAPI backend. Phases 1–5 add account storage, CV sorting, live JSearch results, Groq fit scoring, and on-tap Gemini application packs. Phase 6 deployment remains separate.

## Run locally

Prerequisites: Node.js and Python 3.10+.

1. Install the frontend dependencies:

   ```powershell
   npm install --legacy-peer-deps
   ```

   This accommodates the existing Vite/esbuild peer-version mismatch in the demo's package manifest.

2. Set up and start the backend from the `backend` folder:

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   Copy-Item .env.example .env
   ```

   Put a randomly generated value in `JWT_SECRET` in `backend\.env`. For example:

   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

   Leave `DATABASE_URL` empty for the local SQLite database.

   Phase 2 also needs `GEMINI_API_KEY` in `backend\.env`. Add your Gemini API key there, and leave `GEMINI_MODEL=gemini-2.5-flash` unless you deliberately want another model.

   Phase 3 needs `JSEARCH_API_KEY` in `backend\.env`. Use the RapidAPI key for JSearch, and leave `JSEARCH_API_HOST=jsearch.p.rapidapi.com`. Never put either key in the React app.

   Phase 4 needs `GROQ_API_KEY` in `backend\.env`. Leave `GROQ_MODEL=llama-3.1-8b-instant` unless you deliberately want another Groq model. Never put this key in the React app.

   Phase 5 uses the same `GEMINI_API_KEY` as Phase 2. It creates the application pack only after you tap the generate button.

   Start FastAPI:

   ```powershell
   python -m uvicorn app.main:app --reload
   ```

   The API docs are available at [http://localhost:8000/docs](http://localhost:8000/docs).

3. In a second terminal at the project root, start the React app:

   ```powershell
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000), create an account, and edit your Master Profile or Work Preferences. Changes save automatically to the backend.

   To point the browser app at a different backend, set the non-secret `VITE_API_BASE_URL` environment variable before starting Vite. CORS origins are configured through the backend's `CORS_ORIGINS` variable.

## Phase 1 API

- `POST /api/auth/register` and `POST /api/auth/login` return a bearer JWT.
- `GET /api/auth/me` returns the signed-in account.
- `GET` / `PUT /api/profile` load and save the Master Profile.
- `GET` / `PUT /api/preferences` load and save Work Preferences.
- `GET` / `PUT /api/workspace` load and atomically save both.

The backend hashes passwords and scopes profile/preferences to the authenticated user. Use environment variables for `JWT_SECRET`, `DATABASE_URL`, and `CORS_ORIGINS`; no model API keys are needed in this phase or in the React app.

For PostgreSQL, set `DATABASE_URL` to the Render database connection URL. The backend accepts both `postgres://` and `postgresql://` URLs.

## Phase 2 CV upload

- `POST /api/cv/parse` accepts an authenticated multipart PDF upload.
- The backend verifies the JWT, limits the file to 5 MB and 25 pages, extracts text with `pypdf`, and sends that text to Gemini through the single `model_calls.py` module.
- Gemini returns a structured profile proposal. The API preserves your account email, avatar, and existing personal stories/writing voice.
- The React review screen lets you edit the structured JSON before confirming. Nothing is saved until you confirm.

Friendly errors are returned when the key is missing, Gemini is rate-limited, the PDF is unreadable, or no text can be extracted.

## Phase 3 live job search

- `POST /api/jobs/search` uses the signed-in user's roles, location, and selected job sources.
- JSearch is called through RapidAPI for at most two wanted roles, and results are filtered to selected sources.
- The response is a short live-job shortlist; fit scoring and tailoring are not run yet.
- `searchLimit` is saved in Work Preferences and controls searches per hour or day.
- Successful searches are counted in `search_usage`; a limit error is returned without retries.

## Phase 4 fit scoring

- `POST /api/jobs/score` scores only persisted jobs whose `scored_at` is empty.
- Groq receives the Master Profile, Work Preferences, and each new job description through the single `model_calls.py` module.
- Groq returns a 0–100 score and one-line reason. The backend uses 70 as the pass threshold.
- Passing jobs appear in Applications; lower-scoring jobs appear in Second Look.
- `GET /api/jobs/feed` reloads the saved score split.
- Results are stored in `job_records`, so a job is never scored twice.
- Groq errors and rate limits are shown as friendly messages with no retry loop.

## Phase 5 application packs

- `POST /api/jobs/{job_id}/pack` generates a pack only when the user taps the generate button.
- Gemini receives the Master Profile, job description, and stored Groq fit notes.
- Gemini returns an overview, match/gap summary, what to expect, tailored CV, and optional cover letter.
- The backend creates CV and optional cover-letter PDFs with `reportlab`.
- `GET /api/jobs/{job_id}/pack` returns the saved pack; a second generate request does not call Gemini again.
- `PUT /api/jobs/{job_id}/pack` saves user edits and rebuilds the PDF files from that edited pack.
- `GET /api/jobs/{job_id}/cv.pdf` and `GET /api/jobs/{job_id}/cover-letter.pdf` download saved PDFs.
- The UI exposes the job link and saved PDFs; it does not send applications.

Run backend tests from the project root:

```powershell
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
.\backend\.venv\Scripts\python.exe -m pytest backend\tests
```
