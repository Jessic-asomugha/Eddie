# Eddie: Project Brief

Eddie is a personal job-seeking agent. He reads the user's master profile and work preferences, searches for fitting jobs, scores them, and builds an application pack (overview, fit and gaps, what to expect, tailored CV as PDF, cover letter as PDF on request) for jobs the user picks. He never sends applications in version one.

Stack: React front end (Vite, TypeScript) in `src/`, FastAPI backend in `backend/app/`, SQLite locally and Postgres on Render, Groq for fit scoring, Gemini for CV sorting and application packs, JSearch for job search.

Do items 19 to 22 first, then the rest of the problems in order, then the front end section. Work through the review below against the whole codebase, not only the items listed. Run the tests from the project root (`python -m pytest backend/tests`) after each group of fixes and keep them passing. Add tests for each fix.

## Rules that must hold

- Tailoring is based on the master profile and the job. Skills, projects, work experience and education are picked and ordered by relevance to the job. The summary is written fresh from the whole profile's context. Never invents employers, job titles, dates, tools, skills, links, results or metrics, and never exaggerates.
- After a search is scored, Eddie prepares packs (CV, cover letter, and an email when the job takes one) for the three best new matches, within the application limit. Other packs are generated when the user taps. Eddie never sends applications. Fit scoring only runs on jobs not yet scored.
- Both models are called only through `model_calls.py`. Secrets live only in backend environment variables: `GROQ_API_KEY`, `GEMINI_API_KEY`, `JSEARCH_API_KEY`, `DATABASE_URL`, `JWT_SECRET`. Never in React code, never committed.
- Free tiers are tight. On a rate limit or error, return a clear friendly message. No retry loops.
- Do not commit `.env` or any `.db` file.
- No stereotypical AI code comments, such as banner headings wrapped in rows of dashes.

## Backend phases and current status

1. **Storage and login.** Done. Users, master profile (four themes), work preferences, JWT auth, save and load endpoints.
2. **CV upload.** Built, has bugs (items 1, 2 and 21 below). Currently failing live with a 502 from Gemini. PDF text extraction with pypdf, Gemini sorts it into profile sections, the user reviews the proposal before saving.
3. **Job search.** Built, has issues (items 6, 7, 8, 9, 20). Currently failing live with a 503 because the user's key is from OpenWeb Ninja, not RapidAPI. JSearch, filtered by the user's preferred sources, capped by a stored per-hour or per-day search limit.
4. **Fit scoring.** Built, has issues (item 4). Not yet verified live. Groq scores each unscored job; 70 or above goes to Applications, below goes to Second Look with a one-line reason.
5. **Application pack on tap.** Built, has issues (items 3, 5, 10, 11, 12, 19). Gemini builds the pack, reportlab builds the PDFs, the pack is saved and not regenerated.
6. **Deploy and polish.** Not started. See the last section.

Current state: tested by the user in the live app. Account and login work. The profile editing screen needs the front end changes in the "Front end: master profile editing" section. 12 backend tests pass. The latest commit is on GitHub. The front end calls the backend for auth, profile, preferences, search and scoring; whether it calls the Phase 5 pack endpoints and the PDF downloads has not been reviewed, so check that first.

## Problems and suggested fixes

Ordered by priority.

### High: can break data or the server

**1. CV upload freezes the whole server.**
`parse_cv` in `main.py` is `async def`, but it calls blocking code inside (`extract_pdf_text`, and the Gemini call in `extract_cv_profile`). While Gemini thinks, every other request waits.
Fix direction: make the route a plain `def` so FastAPI runs it in a threadpool, keeping the async file read by reading the bytes another way, or run the blocking work in a threadpool explicitly.

**2. CV upload can wipe "Where you're headed" and the user's links.**
`merge_cv_extraction` replaces `direction` (learning, aspirations), `onlinePresence` (GitHub, portfolio, other links) and `headline`/`location` with whatever Gemini found. A CV rarely contains direction, so accepting the proposal erases it. The note shown to the user also claims only stories and voice are kept, which is untrue.
Fix direction: merge field by field. Only overwrite a field when the extraction has a non-empty value, never touch `direction`, keep existing links unless the CV has a link for the same slot, and make the notes list what was actually changed.

**3. Job descriptions are cut to 800 characters.**
`_to_job_result` in `job_search.py` slices the description to 800 characters before it is stored. Fit scoring and the whole application pack (overview, what to expect, skill gaps, tailoring) are built from that snippet.
Fix direction: store the full description (a separate `description` field on the stored job data), keep a short summary for list views, and send the full text, with a sensible length cap, to Groq and Gemini. Existing stored jobs only have the snippet, so handle that case.

**4. Scoring has no cap per call.**
`score_jobs` loops over every unscored job in one request, one Groq call after another with a 20 second timeout each. On Groq's free tier a rate limit hits partway, the request fails, and the user sees only an error even though earlier jobs were saved.
Fix direction: score a bounded batch per call (around 10), return how many remain, and make the front end able to continue. A rate limit partway should return what was scored plus a friendly message.

### Medium: wrong behavior in Phase 5

**5. Second Look jobs cannot be tailored.**
`_get_owned_job_record` requires `record.passes`, so `POST /api/jobs/{id}/pack` returns 404 for Second Look jobs. The design says a user can pick a Second Look job and have Eddie tailor it on demand.
Fix direction: allow any scored job owned by the user. Keep the "not scored yet" check.

**6. One search can cost two JSearch requests.**
`search_jsearch_jobs` searches the first two wanted roles separately but the search counter increases by one, so the JSearch free quota drains faster than the user's cap shows. A failure on the second role also wastes the first call and is not counted.
Fix direction: count one usage per outbound JSearch request, or search one combined query, and record usage even on a partial failure.

**7. Preferred-source filtering may return too few jobs.**
Jobs are kept only when the publisher name matches a preferred source by substring. JSearch mostly returns aggregated listings, so sources like Jobberman or FlexJobs may match almost nothing, and the query text also adds "from <sources>", which is not a real filter. The substring match is also loose in both directions.
Fix direction: test with real JSearch responses, then decide between a looser match, a fallback that keeps unmatched jobs flagged with their source, or using the apply link's domain. Tell the user in the response when sources removed most results.

**8. Country lookup matches inside other words.**
`_country_code` uses `name in lowered`, so "uk" matches "Ukraine" and "usa" matches "Busan".
Fix direction: match whole words or exact tokens.

**9. Search response mixes new and already-scored jobs.**
`search_jobs` returns every result found, including ones already stored and scored, as if they were new. The front end banner then reports misleading counts.
Fix direction: return which jobs are new, or report counts from stored state.

**10. A cover letter cannot be added after the first pack.**
`generate_application_pack` returns the existing pack whenever one exists and ignores `includeCoverLetter`. A pack made without a cover letter can never get one.
Fix direction: when a letter is requested and missing, generate only the letter (cheaper than a full regeneration) and rebuild its PDF. Also handle Gemini returning an empty `coverLetter` while `include_cover_letter` is true, which currently leaves a `coverLetterPdfUrl` that returns 404.

**11. Double tap spends two Gemini calls and can return a 500.**
Two quick requests both pass the "no pack yet" check. The second insert then violates the unique constraint (`uq_user_application_pack`) and is not caught.
Fix direction: catch `IntegrityError` and return the existing pack, and have the front end disable the button while a request runs.

**12. "Never invent" is enforced only by the prompt.**
Nothing checks the model's output against the profile.
Fix direction: add cheap checks after generation on the facts that must not be invented: every entry in `skillsOrder` exists in the profile skills, and every CV item's employer, institution, job title, project name and date comes from the profile. Drop or flag anything that does not. Do not require the summary or cover letter to match profile text word for word (see item 19). Add a way for the user to regenerate a pack after fixing their profile, since packs are never regenerated today.

### Low

**13. Application limit is saved but unused.** `applicationLimit` exists in preferences and nothing reads it. It should limit how many packs are generated per period, like the search limit does.

**14. No protection on login.** No rate limiting or lockout on `/api/auth/login` and `/api/auth/register`. Add basic per-IP or per-email throttling before going public.

**15. PDF fonts.** The PDFs use the built-in Helvetica, which cannot show characters outside Latin-1 (names or text in other scripts show as boxes). Register a Unicode font if this matters for users.

**16. Leftover demo code.** `src/services/eddieService.ts` still contains the mock search, tailoring and submit functions and `sleep` helpers, and `src/data/mock*.ts` remain. Confirm what is unused and remove it.

**17. Line endings.** Files in the zip had Windows line endings and the repo does not. Add a `.gitattributes` to keep them consistent.

**18. Commit message.** The last commit says "phase 1-4 complete" but includes Phase 5.

### Found in live testing (high priority, do these first)

**19. The tailored summary is a copy of the profile, not a description of the person.**
The user wants the CV to read well. The profile's short bio (for example "founded Build With Jess") is scanty, and the pack prompt in `create_application_pack` tells Gemini to only "reorder, emphasize, or reword only facts already in the Master Profile", so the summary ends up as a near word-for-word dump.
Fix direction: split the pack into two treatments.
- Pick and order, with little rewriting: skills, projects, work experience, education. Choose what is most relevant to the job and put it first. The wording of facts stays close to the profile.
- Write fresh: the executive summary (and the cover letter). Compose it from the whole profile's context (bio, experience, projects, direction, aspirations, writing voice and stories) and aimed at this job, in the user's own voice, in a few confident, concrete sentences. Do not copy the bio.
- The line that stays: never invent employers, job titles, dates, tools, skills, links, results or numbers, and no exaggeration or far-fetched claims. Update the prompt, the `ApplicationPack` schema if needed, and the tests for it.

**20. Search fails with "JSearch rejected the backend credentials" (503).**
The user's key comes from OpenWeb Ninja's own JSearch portal (openwebninja.com), not RapidAPI. `search_jsearch_jobs` in `job_search.py` is written for RapidAPI: it calls `https://{JSEARCH_API_HOST}/search` with `X-RapidAPI-Key` and `X-RapidAPI-Host` headers, so OpenWeb Ninja refuses it and the 401 or 403 is turned into a 503.
Fix direction: call OpenWeb Ninja's endpoint, `GET https://api.openwebninja.com/jsearch/search-v2`, with the key in the `x-api-key` header (confirmed in their docs: openwebninja.com/help/first-request and openwebninja.com/api/google-for-jobs). Check the parameter names and the response fields against their current docs and a real response, since the stored job shape, `_to_job_result`, and the tests depend on them. Make the base URL configurable with a sensible default, drop the RapidAPI host and header, and update `.env.example` and the README. Also map a 401 or 403 to a clear message that names the key as the cause (a 503 is the wrong status for a rejected key). JSearch's own filters (employment types, work from home, exclude publishers, date posted) can help with item 7, so look at them while in this code.

**21. CV upload fails with "Gemini couldn't sort this CV right now" (502) and the terminal shows nothing.**
`extract_cv_profile` and `create_application_pack` catch `APIError` and replace it with a generic message without logging it, so the real reason (quota, wrong model name, rejected key, bad schema) is thrown away. The key may also be old and shared with other test projects, and the default `gemini-2.5-flash` may not be available to it.
Fix direction: log the real Gemini error first (see item 22). Then use what it shows to fix the cause; if the model name is the issue, change the default and keep `GEMINI_MODEL` configurable. Also check that Gemini accepts the response schema as written (`response_schema=CvProfileExtraction` with the strict models) since a schema it rejects also produces a 400 that looks the same.

**22. Errors are not traceable in the terminal.**
Across the backend, errors are caught and turned into friendly messages without being printed anywhere, so the user cannot tell where something broke.
Fix direction: add Python `logging` configured at startup so everything prints to the terminal (and to Render's logs later). Every place that catches an error and returns an HTTP error must first log it with enough to trace it: which route or function, the provider (Gemini, Groq, JSearch, database, PDF), the HTTP status or exception type, the provider's actual error message, and the user id or job id where relevant, with the full traceback for unexpected exceptions. Add a global handler for unhandled exceptions that logs and returns a safe generic message. Log each outgoing provider call with its result status. At startup log which required settings are present or missing, by name only. Never log secret values (API keys, JWT secret, passwords, tokens) or the full text of CVs and profiles. The messages shown in the app stay friendly and short. The front end should also show the status and the backend's message when a call fails, and print failed requests to the browser console.

## Front end: master profile editing (from live testing)

Found while testing the real app. Login, account saving and the phases above work for the user; the profile screen (`src/components/MasterProfileView.tsx`) is the problem.

**F1. Fields have no visible labels.**
Work experience, education, projects, other links and stories render rows of bare inputs. The only label is an `aria-label`, which nobody sees, so the user cannot tell where the job title, company, dates or degree go.
Fix direction: every field gets a visible label (and a placeholder example where it helps). Suggested fields:
- Work experience: Job title, Company, From, To, Highlights (one per line).
- Education: Degree or certificate, Institution, From, To, Details.
- Projects: Name, Description, Live link, Tech stack, From, To.
- Other links: Label, URL.
- Stories: Title, Story.

**F2. Add records an empty item immediately.**
`handleAddExperience`, `handleAddEducation`, and the matching project, link and story handlers push a blank item with a `Date.now()` id straight into the profile, so an untouched Add leaves an empty entry that counts as part of the profile.
Fix direction: Add opens an empty form held in local draft state, not in the profile. A Save button adds the entry to the profile only when its required fields are filled (for example job title and company; degree and institution; project name; link label and URL; story title and text), with a clear message for what is missing. A Cancel button discards the draft.

**F3. Saved entries should read as formatted text, not input boxes.**
Fix direction: saved entries render as readable text under their section (title in bold, company or institution and dates on the next line, highlights as bullets, project link as a clickable link). Each entry has Edit and Remove actions. Edit reopens the labeled form with the entry's values and Save updates it. Input boxes appear only while adding or editing. Apply this to work experience, education, projects, other links and stories. Skills can render as tags with a remove action.

**F4. Dates.**
The profile types in `src/types/eddie.ts` and the backend models in `backend/app/schemas.py` store a single `period` string for work and education, and projects have no date at all. The backend models reject unknown fields, so adding project dates means changing both sides together, and existing saved profiles must keep loading. From and To are two separate boxes in the form. Store them so they round-trip cleanly (separate start and end values are the natural shape), keep older saved profiles that only have a `period` string loading, and keep the CV upload review, the PDF code and the application pack working with it.

**F5. Skills picker (lower priority, tech only for now).**
Offer a dropdown or searchable list of common tech skills (for example AI and machine learning, web development, Python, JavaScript, React, databases, cloud) plus the option to type any other skill. Keep the list in one small data file so it is easy to extend later. Do this after F1 to F4.

Done when: adding an entry shows labeled fields, nothing is added until Save, saved entries appear as formatted text, entries can be edited and removed, a blank entry can never be saved, and the saved profile still round-trips through `/api/profile` and the CV upload review screen.

## Phase 6: deploy and polish

- Deploy the backend to Render with Postgres. Set `DATABASE_URL`, `JWT_SECRET` (32+ characters), `GROQ_API_KEY`, `GEMINI_API_KEY`, `JSEARCH_API_KEY`, `CORS_ORIGINS` (the deployed front end origin, since the default is localhost only), and the optional model overrides.
- Replace `create_all` on startup with proper migrations before real users, because the schema has changed across phases (`JobRecord` and `ApplicationPackRecord` were added).
- Build and host the React app, set `VITE_API_BASE_URL` to the backend URL (non-secret).
- Check the Postgres path end to end: the JSON columns, the binary PDF columns, and the `postgres://` URL rewrite in `database.py`.
- Run the full flow on the live URLs: register, upload a CV, review and save, set preferences, search, score, build a pack, download both PDFs.
- Keep the Gemini and Groq free-tier limits in mind when testing, and show a friendly message when either is hit.


## Additions, 16 December (paste at the end of the file)

Priority: do items 19 to 24 first, before the rest of the list. This section also overrides these older lines in the file: CV sorting now works live (the Gemini 502 is gone, but the logging gap in item 21 remains), fit scoring is failing live because of item 23, and job search is failing live because of items 20 and 24.

**23. Fit scoring fails: the Groq model is retired (502).**
`GROQ_MODEL` defaults to `llama-3.1-8b-instant` in `model_calls.py` and `.env.example`. Groq shut that model down on 16 August 2026 for free and developer accounts and recommends `openai/gpt-oss-20b` (source: console.groq.com/docs/deprecations). Avoid `qwen/qwen3.6-27b`, which Groq is itself replacing.
Fix direction: change the default and `.env.example` to `openai/gpt-oss-20b`. Confirm against a real call that this model returns the JSON the scoring prompt asks for, since the request uses `response_format: json_object`; adjust the request or the parsing if it does not. Log the model name with each Groq call, and make a retired-model response (404 or similar) produce a clear message that names the model setting as the cause. In the meantime the user can set `GROQ_MODEL=openai/gpt-oss-20b` in the backend `.env`.

**24. Job search should use real filters, not words in a text query.**
Today the backend builds a plain text query ("web developer in Lagos", sometimes with "from <sources>" added) and sends it with a country code and page count. No AI is involved. The "from <sources>" part is only text, so JSearch does not treat it as a filter. The user wants the options on OpenWeb Ninja's JSearch page (country, work from home, employment types, date posted, radius, exclude job publishers, and similar) to be real settings.
Fix direction: add these as settings in Work Preferences (suggested set: remote or on-site, job type, date posted, country, excluded publishers; add radius or others if the API supports them), save them with the user's preferences, and pass them straight through as request parameters to `https://api.openwebninja.com/jsearch/search-v2`, keeping the plain query only for the role and place. Use the exact parameter names from OpenWeb Ninja's docs or the code snippet on the JSearch page, and check each against a real response. This needs the front end Work Preferences screen, the `WorkPreferences` models in `backend/app/schemas.py`, the stored preferences (older saved preferences must keep loading with defaults), and the search code to change together. It replaces the substring publisher matching in item 7, so rework that item with these filters in mind.
Related: the same API has a job details endpoint that returns the full description for a job. Use it, or the full description from the search response if it already includes it, to fix item 3 and the 800-character cut-off, and fetch it only for jobs the user picks, to protect the free quota. The salary endpoints are optional and later; do not build them now.
**25. Fit scoring is too strict, so no job reaches Applications.**
`score_job_fit` in `model_calls.py` tells the model to "be conservative when evidence is weak", and `FIT_SCORE_PASS_THRESHOLD` in `main.py` is 70. In live testing every job scored under 70, so Applications stays empty and the user cannot judge how well search and matching work.

Scope: only the scorer and its cut-off. Do not change the Second Look screen or add any above-or-beneath-your-level rule. Level and years of experience are already handled by the settings in Work Preferences, so the scorer reads those settings and does not add its own level check.

Fix direction:
- Rewrite the scoring prompt. Remove "be conservative". The search already stays in tech around the user's strengths, so the scorer judges how well the job matches the profile and the Work Preferences (roles wanted, roles avoided, what the user is into and not into, experience level, and the other settings). Give it a generous scale, for example 75 to 100 strong match, 55 to 74 good match with minor gaps, 40 to 54 reasonable match worth a look, below 40 weak match. A small gap or two should not push a relevant job below 40. Keep the rule that it never invents anything about the profile, and keep the one-line reason.
- Lower the cut-off to about 40 and read it from one setting (an environment variable with that default) so it is easy to move later.
- Show the score next to the reason on the cards in Applications.
- Jobs already scored under the old prompt keep their old results, because scoring only runs on unscored jobs. Add a simple way to re-score the jobs that have no pack yet (for example a "Re-score" button on the Applications screen, or an endpoint behind it) and keep jobs with a pack as they are.
- Update the tests: the cut-off comes from the setting, a job at the new borderline goes to Applications, and the prompt no longer contains "conservative".

## Version 2: portfolio help and digital journey (paste at the end of the file)

Build ONE phase at a time. Start with item 26 only. When it is done, stop, say how to test it, and wait for the user to confirm before starting the next. Version 1 behavior must not change. The sidebar already has greyed "coming soon" entries; turn them into real screens as each phase lands.

Rules for all three phases:
- Everything is grounded in what the user gave Eddie: the master profile, her notes, and her public links. Eddie never invents projects, results, skills, followers, dates or links, and is honest in reviews, not flattering.
- No background monitoring. Nothing runs unless the user taps or opens the screen. No emails, no reading inboxes, no logging into any account.
- Fetching a user-supplied link from the backend must be safe: only http and https, block private and internal addresses, short timeout, size cap, no cookies, and a friendly message when a page is blocked or needs a login.
- Same logging rules as item 22, free-tier limits in mind, one call per tap, and results saved so they are not regenerated unless the user asks.
- Use the existing look of the app. New screens use labeled fields and saved text, not bare input boxes (see the profile editing section).

**26. Version 2, phase 1: Portfolio, the personal site build.**
A "Portfolio" screen where Eddie prepares a brief, a `context.md`, that any builder (Gemini, Claude Code, or a person) can use to build the user's personal site. Eddie does not build the site.
Flow:
- A few quick questions first, saved with the user: who the site is for (recruiters, clients, or both), the vibe they want, up to three projects from their profile to feature, any colors, fonts or reference sites, and anything to leave out.
- One tap generates `context.md` from the master profile plus those answers, with one Gemini call, saved so it is not regenerated unless the user asks. Show it as readable text with Copy and Download buttons, and a Regenerate button.
- Personal details are placeholders, not real values: name, email, phone, address, photo and personal links appear as clearly marked placeholders (for example `[FULL_NAME]`, `[EMAIL]`, `[PHONE]`, `[ADDRESS]`, `[PROFILE_PHOTO]`) so the user fills them in after the site is built.
- Contents of the file: purpose and audience, design direction, suggested pages and sections, the about text written in the user's voice, skills, work experience, education, featured projects with their live links and descriptions, the contact section with placeholders, simple technical suggestions (plain HTML, CSS and JavaScript, or React), and rules for the builder, including never to invent content and to leave placeholders untouched.
- Keep it short and useful, not a long document. Add tests for the generation, the placeholders, and the saved answers.

**27. Version 2, phase 2: Presence Check, strengthening existing profiles.**
A "Presence Check" screen that reviews the public profiles the user already has, using the links in the master profile (GitHub, portfolio site, other links), and gives an honest overview of how well each one matches the story in the profile, with concrete fixes.
Start with the easy sources:
- GitHub: read public data from the GitHub API (profile, public repos, languages, README presence, recent activity). It works without a token at a low rate limit; accept an optional `GITHUB_TOKEN` setting to raise it.
- Personal or portfolio site: fetch the page text and review it. This also covers the finished site from item 26, so the user can ask Eddie whether it tells the story the profile says it should.
- Closed sources such as Instagram and LinkedIn are later. For now, offer a paste-in box where the user pastes a bio and a few recent posts, and review that text only.
Output for each link, saved and shown as formatted text: what matches the profile, what is missing or weak, and a short ordered list of fixes (for example pin these repos, rewrite this bio line, add a README to this project). Re-run only on tap. Add tests with mocked GitHub and page responses, including blocked pages and rate limits.

**28. Version 2, phase 3: Digital Journey, with check-ins.**
A "Digital Journey" screen that shows the user's trail on one page in three parts: where you have been, what you have done about it, and where you are headed. It is an add-on, not a monitoring agent, built only from what the user gives Eddie.
- Where you have been: from the profile (work, projects, education) and a GitHub snapshot the user refreshes with a button, never in the background.
- What you have done about it: notes the user adds by hand (date, short text, optional tag; edit and delete), plus Eddie's own records such as searches run and application packs built. If a simple way to mark a job as applied exists by then, include it.
- Where you are headed: from the Direction section of the profile (learning and aspirations), with an on-tap "suggest next steps" that compares the trail with the direction and proposes a short roadmap, grounded in what is recorded, never inventing progress.
- Check-ins: the user picks end of day, end of week, every two weeks, or off. Eddie shows a gentle in-app prompt asking for a quick update the next time the app is opened after that point, with a quick note box and a Skip or snooze option. No push notifications, no emails, no background jobs.
- Not in this phase: reading email or any private source. That stays on the maybe-later list.
Add tests for notes, check-in timing, and the roadmap prompt staying grounded.