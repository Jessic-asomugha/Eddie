# Eddie

Eddie is a React app with a FastAPI backend. Phases 1–5 add account storage, CV sorting, live JSearch results, Groq fit scoring, and on-tap Gemini application packs. Phase 6 covers deployment to Render; see the last section.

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

   Phase 2 also needs `GEMINI_API_KEY` in `backend\.env`. Add your Gemini API key there, and the default model is `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` only if you want another model your key can use (Google retired `gemini-2.5-flash` for new keys).

   Phase 3 needs `JSEARCH_API_KEY` in `backend\.env`: the API key from your OpenWeb Ninja account (app.openwebninja.com), not a RapidAPI key. The backend calls `https://api.openwebninja.com/jsearch/search-v2` with it in the `x-api-key` header; set `JSEARCH_BASE_URL` only to point at a different JSearch host. Never put either key in the React app.

   Phase 4 needs `GROQ_API_KEY` in `backend\.env`. The default Groq model is `openai/gpt-oss-20b` (Groq retired `llama-3.1-8b-instant` on 16 August 2026); set `GROQ_MODEL` only to use another current model. Never put this key in the React app.

   Phase 5 uses the same `GEMINI_API_KEY` as Phase 2. It creates the application pack only after you tap the generate button.

   Start FastAPI:

   ```powershell
   python -m uvicorn app.main:app --reload
   ```

   On startup the backend runs its database migrations (`alembic upgrade head`), so an existing `eddie.db` is upgraded in place. To add a schema change later, edit `app/models.py` and run `alembic revision --autogenerate -m "describe the change"` from the `backend` folder.

   The API docs are available at [http://localhost:8000/docs](http://localhost:8000/docs).

3. In a second terminal at the project root, start the React app:

   ```powershell
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000), create an account, and edit your Master Profile or Work Preferences. Changes save automatically to the backend.

   To point the browser app at a different backend, set the non-secret `VITE_API_BASE_URL` environment variable before starting Vite. CORS origins are configured through the backend's `CORS_ORIGINS` variable.

## Logs

The backend logs to the terminal (and to Render's log view once deployed). At startup it lists which settings are present or missing, by name only. Every failed request is logged with its route, user id and status; every call to Gemini, Groq or JSearch is logged with its result, and when a provider refuses a call the log shows the provider's own error message. Unexpected errors are logged with a full traceback and the app shows a short generic message. API keys, the JWT secret, passwords, tokens and CV or profile text are never logged. Set `LOG_LEVEL=DEBUG` for more detail.

In the browser, failed API calls are printed to the developer console with the method, path, status and the backend's message.

## Phase 1 API

- `POST /api/auth/register` and `POST /api/auth/login` return a bearer JWT.
- `GET /api/auth/me` returns the signed-in account.
- `GET` / `PUT /api/profile` load and save the Master Profile.
- `GET` / `PUT /api/preferences` load and save Work Preferences.
- `GET` / `PUT /api/workspace` load and atomically save both.
- Login and register are throttled per IP (30 requests per 10 minutes), and an email is locked for 15 minutes after 5 failed logins. The counters live in memory, which suits a single Render instance.

The backend hashes passwords and scopes profile/preferences to the authenticated user. Use environment variables for `JWT_SECRET`, `DATABASE_URL`, and `CORS_ORIGINS`; no model API keys are needed in this phase or in the React app.

For PostgreSQL, set `DATABASE_URL` to the Render database connection URL. The backend accepts both `postgres://` and `postgresql://` URLs.

## Phase 2 CV upload

- `POST /api/cv/parse` accepts an authenticated multipart PDF upload.
- The backend verifies the JWT, limits the file to 5 MB and 25 pages, extracts text with `pypdf`, and sends that text to Gemini through the single `model_calls.py` module.
- Gemini returns a structured profile proposal, merged field by field: a field only changes when the CV has a value for it, roles, education, skills, projects and links are added to what you already have, and “Where you’re headed”, personal stories and writing voice are never touched. The review notes list exactly what changed.
- The upload route runs in a worker thread, so a slow Gemini call does not block other requests.
- The React review screen lets you edit the structured JSON before confirming. Nothing is saved until you confirm.

Friendly errors are returned when the key is missing, Gemini is rate-limited, the PDF is unreadable, or no text can be extracted.

## Phase 3 live job search

- `POST /api/jobs/search` uses the signed-in user's roles, location, and selected job sources.
- Every wanted role is searched, once for jobs in the user's country and once for remote jobs (only one of the two when the work mode is remote or on-site only). On-site searches, and searches with a radius, use the user's city instead of the country. Vague one-word roles become job titles, such as "web" to "web developer"; the list is `ROLE_TITLES` in `job_search.py`.
- Each outbound request counts as one search against `searchLimit`, including failed ones. When the limit cannot cover every search, local searches run before remote ones and the response says how many ran.
- A job counts as a repeat when its title matches and so does its company or its link, because JSearch gives the same listing a new id on each search.
- Search filters are saved in Work Preferences (`searchFilters`) and sent to JSearch's `search-v2` as request parameters: `work_from_home` (remote only), `employment_types`, `date_posted`, `country`, `radius`, `job_requirements` and `exclude_job_publishers`. The text query only carries the role and place. JSearch has no on-site filter, so "On-site only" removes remote listings after the search. Preferences saved before filters existed load with the defaults (any work mode, posted in the last month, country from the profile location).
- Preferred sources no longer hide jobs. When a job is listed on one of them, Eddie uses that site's apply link and lists the job first.
- The search response already includes each job's full description, which is stored for scoring and packs; list views get a short summary. Jobs saved before that change have only a short snippet: when you build a pack for one, Eddie fetches its full description once from JSearch's `job-details` endpoint (counted as one search) and stores it.
- The response reports how many jobs are new (`newCount`) and any notice about partial results or filtering.

## Phase 4 fit scoring

- `POST /api/jobs/score` scores up to 10 persisted jobs whose `scored_at` is empty and returns `remainingToScore`. The app shows a “Score next batch” button when more are waiting.
- If Groq hits a rate limit partway, the jobs already scored are kept and the response carries a friendly notice instead of failing.
- Groq receives the Master Profile (without avatar or email), Work Preferences, and the job description (capped at 6,000 characters) through the single `model_calls.py` module.
- Groq returns a 0–100 score and one-line reason. Scores of 40 and above go to Applications; set `FIT_SCORE_PASS_THRESHOLD` to move the cut-off. The scale is generous: 75–100 strong, 55–74 good with minor gaps, 40–54 worth a look, below 40 weak.
- A Re-score button on the Applications screen clears the scores of jobs without a pack and scores them again in batches; jobs with a pack keep their score.
- Passing jobs appear in Applications; lower-scoring jobs in the user's field appear in Second Look. Groq also says whether a job is in the user's field; low-scoring jobs outside it are kept in the database but hidden, and counted in `unrelatedCount`.
- `GET /api/jobs/feed` reloads the saved score split.
- Results are stored in `job_records`, so a job is never scored twice.
- Groq errors and rate limits are shown as friendly messages with no retry loop.

## Phase 5 application packs

- `POST /api/jobs/{job_id}/pack` generates a pack. After a search is scored, the app asks for packs for the three best new matches, stopping at the application limit or the first error; other packs are generated when the user taps. Any scored job can be tailored, including Second Look jobs, which then move into Applications.
- Each generated or regenerated pack counts against `applicationLimit` (packs per hour or day).
- Gemini receives the Master Profile, the job description (capped at 15,000 characters), and stored Groq fit notes.
- After generation the pack is checked against the profile: skills, CV entries and bullets with numbers or links that are not in the profile are removed, and invented numbers or links in the summary or cover letter are flagged. The findings are shown with the pack as review notes.
- Sending `{"includeCoverLetter": true}` for a pack without a letter writes only the letter. Sending `{"regenerate": true}` rebuilds the pack from the current profile.
- A double tap returns the pack that was saved first instead of an error.
- Gemini returns an overview, match/gap summary, what to expect, tailored CV, and optional cover letter.
- When the job description gives an address to apply to, the pack also has an email (address, subject, message). The address is read from the description by code, never written by Gemini.
- The backend creates CV and optional cover-letter PDFs with `reportlab`.
- `GET /api/jobs/{job_id}/pack` returns the saved pack; a second generate request does not call Gemini again unless it asks for a missing cover letter or a regeneration.
- PDFs use the bundled DejaVu Sans font, which covers Latin, Greek, Cyrillic, Arabic and Hebrew. Chinese, Japanese and Korean would need an additional font.
- `PUT /api/jobs/{job_id}/pack` saves user edits and rebuilds the PDF files from that edited pack.
- `GET /api/jobs/{job_id}/cv.pdf` and `GET /api/jobs/{job_id}/cover-letter.pdf` download saved PDFs.
- The UI exposes the job link and saved PDFs; it does not send applications.

## Version 2, phase 1: Portfolio

- The Portfolio screen prepares `context.md`, a brief that any builder (an AI tool or a person) can use to make the user's personal site. Eddie does not build the site.
- `GET /api/portfolio` returns the saved answers and file, `PUT /api/portfolio/answers` saves the answers, and `POST /api/portfolio/context` makes the file with one Gemini call. The saved file is returned without a new call unless the request sends `{"regenerate": true}`.
- Gemini writes the purpose, design direction, page plan and about text. Skills, work, education and featured projects are copied from the profile by `portfolio.py`.
- Name, email, phone, address, photo and personal links are placeholders such as `[FULL_NAME]`. They are removed from the profile before it goes to Gemini and checked again in the finished file. Links to featured projects are kept.

## Version 2, phase 2: Presence Check

- The Presence Check screen reviews the public profiles linked in the Master Profile and says how well each tells the profile's story, with an ordered list of fixes. Nothing is checked until the user taps Check, and each tap is one Gemini call.
- GitHub is read from the public GitHub API: profile, public repositories, languages, recent activity, and whether the six most recently updated repositories have a README. Without `GITHUB_TOKEN` GitHub allows about 60 requests an hour, roughly six checks.
- Other links are fetched by `safe_fetch.py`: http and https on ports 80 and 443 only, every address checked to be public before connecting (also after redirects, and the connection goes to the checked address), 8 seconds per step and 15 in all, 1.5 MB at most, no cookies, and a friendly message for pages that need a login or block automated visits.
- LinkedIn, Instagram, Facebook, X, TikTok and Threads are not fetched. The user pastes a bio and a few posts, and only that text is reviewed. Any other profile can be pasted under a label of the user's choice.
- Each problem in a review comes with any quick fix filled in during the same call (for example topics for a repository). Problems that need real writing, such as a bio or a repository description, get a Fix link: tapping it makes one Gemini call that writes the text from the Master Profile and what Eddie saw, and saves it with the review. Try again rewrites it. Numbers or links in a fix that Eddie did not see are flagged.
- What Eddie looked at is worked out by code and saved with each review, so the review can be checked against it. Numbers or links in the review that Eddie did not see are flagged.
- `GET /api/presence` lists the sources with their saved reviews; `POST /api/presence/check` with `{"key": ...}` checks one (paste sources also send `text`; a new one sends `"key": "paste:new"` and a `label`).

## Version 2, phase 3: Digital Journey

- The Digital Journey screen shows the user's trail in three parts. Where you've been comes from the Master Profile plus a GitHub snapshot that is only refreshed when the user taps Refresh. What you've done about it shows the user's own notes (date, text, optional tag; edit and delete) and Eddie's records: searches run, application packs prepared, Presence Checks and the portfolio brief. Where you're headed shows the Direction section of the profile.
- Suggest next steps makes one Gemini call that compares the recorded trail with the direction and proposes three to five steps, each naming what it builds on. The roadmap is saved and only rebuilt on Regenerate. Numbers or links in it that are not in the trail are flagged.
- Check-ins: end of day (6 pm), end of week (Friday 6 pm), every two weeks, or off. When the app is opened after that point it shows a small prompt with a quick note box, Later (asks again in 3 hours) and Skip. Times use the browser's time zone. There are no push notifications, emails or background jobs.
- Marking a job as applied is only kept in the browser for now, so it is not part of the trail yet.

Run backend tests from the project root:

```powershell
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
.\backend\.venv\Scripts\python.exe -m pytest backend\tests
```

Run the front-end tests (profile editing and API error handling) and the type check:

```powershell
npm test
npm run lint
```

## Phase 6 deploy to Render

`render.yaml` describes the backend, a Postgres database and the static front end. In the Render dashboard choose **New → Blueprint** and point it at this repository, then fill in the values marked as secret:

- `GEMINI_API_KEY`, `GROQ_API_KEY`, `JSEARCH_API_KEY` on `eddie-api`.
- `CORS_ORIGINS` on `eddie-api`: the front end URL, for example `https://eddie-web.onrender.com`.
- `VITE_API_BASE_URL` on `eddie-web`: the backend URL, for example `https://eddie-api.onrender.com`. It is not secret.

`DATABASE_URL` comes from the database and `JWT_SECRET` is generated by Render. The backend rewrites `postgres://` URLs for psycopg and runs migrations on startup. Render's free Postgres expires after 30 days, so move to a paid plan before real users rely on it.

After deploying, run the whole flow on the live URLs: register, upload a CV, review and save, set preferences, search, score, build a pack, download both PDFs. Keep the free-tier limits of Gemini, Groq and JSearch in mind while testing.
