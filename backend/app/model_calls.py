import json
import os
import time
from typing import TypeVar

import httpx
from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel, ValidationError

from .logging_setup import get_logger, short
from .schemas import (
    ApplicationPack,
    CoverLetterDraft,
    CvProfileExtraction,
    FitScore,
    MasterProfile,
    PackDraft,
    StoredJob,
    WorkPreferences,
)


DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
# Groq retired llama-3.1-8b-instant on 16 August 2026 and recommends this one.
DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b"
RETIRED_MODEL_CODES = ("model_not_found", "model_decommissioned")
GROQ_DESCRIPTION_CHARS = 6_000
GEMINI_DESCRIPTION_CHARS = 15_000

SchemaT = TypeVar("SchemaT", bound=BaseModel)
log = get_logger("providers")


class ModelCallError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def gemini_model() -> str:
    return os.getenv("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL


def groq_model() -> str:
    return os.getenv("GROQ_MODEL", "").strip() or DEFAULT_GROQ_MODEL


def _profile_for_prompt(profile: MasterProfile) -> str:
    return profile.model_dump_json(indent=2, exclude={"avatarUrl", "email"})


def _job_for_prompt(job: StoredJob, max_chars: int) -> str:
    description = job.full_description()
    if len(description) > max_chars:
        description = f"{description[:max_chars]}\n[Description shortened]"
    return json.dumps(
        {
            "roleTitle": job.roleTitle,
            "company": job.company,
            "location": job.location,
            "source": job.source,
            "compensation": job.compensation,
            "description": description,
        },
        indent=2,
        ensure_ascii=False,
    )


def _gemini_api_error(exc: APIError, purpose: str, failure_message: str) -> ModelCallError:
    code = exc.code
    if code == 429:
        return ModelCallError(
            "Gemini is temporarily busy or has reached its usage limit. Please try again later.",
            status_code=429,
        )
    if code in (401, 403):
        return ModelCallError(
            "Gemini rejected the API key. Check GEMINI_API_KEY in the backend settings.",
            status_code=502,
        )
    if code == 404:
        return ModelCallError(
            f"The Gemini model “{gemini_model()}” is not available to this API key. "
            "Set GEMINI_MODEL to a model your key can use.",
            status_code=502,
        )
    if code == 400:
        return ModelCallError(
            f"Gemini refused the {purpose} request. The backend log has the details.",
            status_code=502,
        )
    return ModelCallError(failure_message, status_code=502)


def _call_gemini(
    prompt: str,
    schema: type[SchemaT],
    purpose: str,
    missing_key_message: str,
    failure_message: str,
) -> SchemaT:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        log.error("Gemini %s skipped: GEMINI_API_KEY is not set", purpose)
        raise ModelCallError(missing_key_message, status_code=503)

    model = gemini_model()
    started = time.monotonic()
    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                retry_options=types.HttpRetryOptions(attempts=1)
            ),
        )
        # response_json_schema accepts the strict models as they are; the
        # older response_schema option rejects their additionalProperties.
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_json_schema=schema.model_json_schema(),
            ),
        )
        elapsed = time.monotonic() - started
        if not response.text:
            log.warning(
                "Gemini %s returned an empty response (model=%s, %.1fs)",
                purpose, model, elapsed,
            )
            raise ModelCallError(
                f"Gemini returned an empty {purpose}. Please try again.",
                status_code=502,
            )
        result = schema.model_validate(json.loads(response.text))
        log.info("Gemini %s ok (model=%s, %.1fs)", purpose, model, elapsed)
        return result
    except APIError as exc:
        log.warning(
            "Gemini %s failed: HTTP %s %s (model=%s): %s",
            purpose, exc.code, exc.status, model, short(exc.message),
        )
        raise _gemini_api_error(exc, purpose, failure_message) from exc
    except httpx.RequestError as exc:
        log.warning("Gemini %s could not connect: %s: %s", purpose, type(exc).__name__, short(exc))
        raise ModelCallError(
            "Gemini could not be reached. Please check your connection and try again.",
            status_code=502,
        ) from exc
    except json.JSONDecodeError as exc:
        log.warning("Gemini %s returned invalid JSON (model=%s): %s", purpose, model, exc)
        raise ModelCallError(
            f"Gemini returned an unreadable {purpose}. Please try again.",
            status_code=502,
        ) from exc
    except ValidationError as exc:
        log.warning(
            "Gemini %s returned JSON that does not match the schema (model=%s): %s",
            purpose, model, short(exc.errors(include_input=False)),
        )
        raise ModelCallError(
            f"Gemini returned an incomplete {purpose}. Please try again.",
            status_code=502,
        ) from exc


def extract_cv_profile(cv_text: str) -> CvProfileExtraction:
    prompt = f"""
Extract facts from this CV into a JSON profile.

Rules:
- Use only facts explicitly stated in the CV.
- Never invent experience, skills, dates, titles, links, or metrics.
- Keep wording concise and grounded.
- Put each start date in startDate and each end date in endDate, written as in
  the CV (for example "Mar 2021" and "Present"). Leave them empty if not stated.
- If a fact is not present, use an empty string or empty array.
- Do not invent personal stories or writing voice. Leave personal details out.
- Return valid JSON that matches the requested schema.

CV:
{cv_text}
"""
    return _call_gemini(
        prompt,
        CvProfileExtraction,
        purpose="CV profile",
        missing_key_message=(
            "CV sorting is not configured yet. Add GEMINI_API_KEY to the backend environment."
        ),
        failure_message="Gemini couldn’t sort this CV right now. Please try again.",
    )


def score_job_fit(
    profile: MasterProfile,
    preferences: WorkPreferences,
    job: StoredJob,
) -> FitScore:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        log.error("Groq scoring skipped: GROQ_API_KEY is not set")
        raise ModelCallError(
            "Fit scoring is not configured. Add GROQ_API_KEY to the backend environment.",
            status_code=503,
        )

    prompt = f"""
Score how well this job matches the user's Master Profile and Work Preferences.
Search results can include jobs from other lines of work, so say whether this
job belongs to the user's field as well as how well it matches.

What to weigh:
- The profile: skills, work experience, projects, education, and where they are headed.
- Work Preferences: roles wanted and roles avoided, what they are into and not
  into, and the search filters they chose (work mode, job types, experience).
  The experience filter already covers seniority; do not add a level check of
  your own. Never lower the score, or mention it in the reason, because of
  seniority, job level or years of experience.

Scale:
- 75 to 100: strong match.
- 55 to 74: good match with minor gaps.
- 40 to 54: reasonable match, worth a look.
- Below 40: weak match, such as a different field or a role they avoid.
A small gap or two must not push a relevant job below 40.

Rules:
- Use only facts in the profile, the preferences and the job description.
  Never invent experience, skills, titles, dates, links, or metrics.
- Return JSON with "score" from 0 to 100, "reason" as one concise sentence, and
  "sameField" as true or false.
- "sameField" is true when the job's main work is in the same line of work as
  any role they want or the skills in their profile, even if the score is low or
  the job is senior. It is false for a different occupation, such as construction,
  surveys, sales or general work-from-home tasks for a software person.
- "reason" names the strongest match, and the main gap if there is one, in one line.

MASTER PROFILE:
{_profile_for_prompt(profile)}

WORK PREFERENCES:
{preferences.model_dump_json(indent=2)}

JOB:
{_job_for_prompt(job, GROQ_DESCRIPTION_CHARS)}
"""
    model = groq_model()
    payload = {
        "model": model,
        "messages": [
            {
                "role": "system",
                "content": "Return only valid JSON with score, reason and sameField.",
            },
            {"role": "user", "content": prompt},
        ],
        "temperature": 0,
        "response_format": {"type": "json_object"},
    }
    if model.startswith("openai/gpt-oss"):
        # A short think is enough for a score and keeps free-tier token use low.
        payload["reasoning_effort"] = "low"
    started = time.monotonic()
    try:
        with httpx.Client(timeout=20.0) as client:
            response = client.post(
                os.getenv(
                    "GROQ_API_URL",
                    "https://api.groq.com/openai/v1/chat/completions",
                ),
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            body = response.json()
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        log.warning(
            "Groq scoring failed for job %s: HTTP %s (model=%s): %s",
            job.id[:40], status, model, short(exc.response.text),
        )
        if status == 429:
            raise ModelCallError(
                "Groq is temporarily busy or has reached its usage limit. Please try again later.",
                status_code=429,
            ) from exc
        if status in (401, 403):
            raise ModelCallError(
                "Groq rejected the API key. Check GROQ_API_KEY in the backend settings.",
                status_code=502,
            ) from exc
        if status == 404 or any(code in exc.response.text for code in RETIRED_MODEL_CODES):
            raise ModelCallError(
                f"The Groq model “{model}” is retired or not available to this key. "
                f"Set GROQ_MODEL in the backend settings to a current model, "
                f"such as {DEFAULT_GROQ_MODEL}.",
                status_code=502,
            ) from exc
        raise ModelCallError(
            "Groq couldn’t score this job right now. Please try again.",
            status_code=502,
        ) from exc
    except httpx.RequestError as exc:
        log.warning("Groq could not connect: %s: %s", type(exc).__name__, short(exc))
        raise ModelCallError(
            "Groq could not be reached. Please check your connection and try again.",
            status_code=502,
        ) from exc
    except ValueError as exc:
        log.warning("Groq returned a body that is not JSON: %s", exc)
        raise ModelCallError(
            "Groq returned unreadable scoring data. Please try again.",
            status_code=502,
        ) from exc

    try:
        content = body["choices"][0]["message"]["content"]
        result = FitScore.model_validate(json.loads(content))
    except (KeyError, IndexError, TypeError, json.JSONDecodeError, ValidationError) as exc:
        log.warning(
            "Groq returned an unusable score for job %s: %s: %s",
            job.id[:40], type(exc).__name__, short(exc),
        )
        raise ModelCallError(
            "Groq returned an incomplete score. Please try again.",
            status_code=502,
        ) from exc
    log.info(
        "Groq scoring ok for job %s: score %s (model=%s, %.1fs)",
        job.id[:40], result.score, model, time.monotonic() - started,
    )
    return result


FACT_RULE = """
- Never invent employers, job titles, dates, tools, skills, links, results or
  numbers, and never exaggerate. If the profile does not say it, leave it out.
"""

VOICE_RULE = """
- Write in the first person, in the user's own voice: follow the writing voice
  notes and the tone of their stories if given. Confident, concrete and plain;
  no clichés, no buzzwords, no flattery of the employer.
"""


def create_application_pack(
    profile: MasterProfile,
    preferences: WorkPreferences,
    job: StoredJob,
    fit_score: int,
    fit_reason: str,
    include_cover_letter: bool,
    include_email: bool = False,
) -> PackDraft:
    email_rule = (
        "emailSubject and emailBody: a short email to send with the CV attached. "
        "The subject names the role. If the job gives a required subject line, use "
        "it. The body is two short paragraphs: the role and the strongest real "
        "match, then what is attached. Mention only a CV"
        + (" and cover letter" if include_cover_letter else "")
        + ". Sign off with the user's full name."
        if include_email
        else 'emailSubject and emailBody: empty strings "".'
    )
    cover_letter_rule = (
        "coverLetter: a cover letter of three or four short paragraphs, written "
        "fresh for this job in the same way as the summary. Open with why this "
        "role, connect two or three real things from the profile to what the job "
        "needs, and close simply."
        if include_cover_letter
        else 'coverLetter: an empty string "".'
    )
    prompt = f"""
You are tailoring one application for the person described in the Master
Profile, for the job below. Treat the two parts of the work differently.

PICK AND ORDER (no rewriting):
- skillsOrder: the profile skills most relevant to this job, most relevant
  first, copied exactly as written in the profile. Leave out unrelated ones.
- experience: the profile's work entries to show, most relevant first, each as
  {{"id": <the entry's id>, "highlightIndexes": [<0-based indexes of that
  entry's highlights to show, most relevant first>]}}. Use [] to keep all.
- projectIds and educationIds: ids of the profile's projects and education
  entries to show, most relevant first.
- sectionOrder: "experience", "projects" and "education" in the order that
  presents this person best for this job.
Only use ids that appear in the profile. The backend copies titles,
employers, dates and highlights from the profile, so do not restate them.

WRITE FRESH:
- summary: three or four sentences that describe this person for this job.
  Compose it from the whole profile (bio, experience, projects, education,
  what they are learning, where they are headed, their stories), aimed at
  what the job asks for. Do not copy or lightly reword the bio.
- {cover_letter_rule}
- {email_rule}
{VOICE_RULE}
ALSO:
- overview: two or three sentences on what the job is and what it needs.
- fitSummary.matches: concrete matches between the profile and the job.
- fitSummary.skillGaps: gaps the job description shows that the profile does
  not cover. Name only gaps supported by both.
- whatToExpect: three to five likely steps or topics in this hiring process,
  based on the job description.

THE LINE THAT HOLDS EVERYWHERE:{FACT_RULE}
MASTER PROFILE:
{_profile_for_prompt(profile)}

WORK PREFERENCES:
{preferences.model_dump_json(indent=2)}

JOB:
{_job_for_prompt(job, GEMINI_DESCRIPTION_CHARS)}

FIT NOTES FROM SCORING:
Fit score: {fit_score}
Fit reason: {fit_reason}
"""
    return _call_gemini(
        prompt,
        PackDraft,
        purpose="application pack",
        missing_key_message=(
            "Application pack generation is not configured. "
            "Add GEMINI_API_KEY to the backend environment."
        ),
        failure_message=(
            "Gemini couldn’t build this application pack right now. Please try again."
        ),
    )


def create_cover_letter(
    profile: MasterProfile,
    job: StoredJob,
    pack: ApplicationPack,
) -> str:
    prompt = f"""
Write a cover letter for the person in the Master Profile, for the job below.
An application pack already exists; keep the letter consistent with its
summary and matches.

- Three or four short paragraphs. Open with why this role, connect two or
  three real things from the profile to what the job needs, and close simply.
- Compose it from the whole profile (experience, projects, what they are
  learning, where they are headed, their stories). Do not copy the bio.
{VOICE_RULE}{FACT_RULE}- Return JSON with a single "coverLetter" string.

MASTER PROFILE:
{_profile_for_prompt(profile)}

JOB:
{_job_for_prompt(job, GEMINI_DESCRIPTION_CHARS)}

TAILORED SUMMARY:
{pack.tailoredCv.summary}

MATCHES:
{json.dumps(pack.fitSummary.matches, ensure_ascii=False)}
"""
    draft = _call_gemini(
        prompt,
        CoverLetterDraft,
        purpose="cover letter",
        missing_key_message=(
            "Cover letter generation is not configured. "
            "Add GEMINI_API_KEY to the backend environment."
        ),
        failure_message="Gemini couldn’t write this cover letter right now. Please try again.",
    )
    return draft.coverLetter.strip()
