import json
import os

import httpx
from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import ValidationError

from .schemas import (
    ApplicationPack,
    CvProfileExtraction,
    FitScore,
    JobSearchResult,
    MasterProfile,
    WorkPreferences,
)


class ModelCallError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def _groq_error(exc: httpx.HTTPStatusError) -> ModelCallError:
    status_code = 429 if exc.response.status_code == 429 else 502
    message = (
        "Groq is temporarily busy or has reached its usage limit. Please try again later."
        if status_code == 429
        else "Groq couldn’t score this job right now. Please try again."
    )
    return ModelCallError(message, status_code=status_code)


def extract_cv_profile(cv_text: str) -> CvProfileExtraction:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ModelCallError(
            "CV sorting is not configured yet. Add GEMINI_API_KEY to the backend environment.",
            status_code=503,
        )

    prompt = f"""
Extract facts from this CV into a JSON profile.

Rules:
- Use only facts explicitly stated in the CV.
- Never invent experience, skills, dates, titles, links, or metrics.
- Keep wording concise and grounded.
- If a fact is not present, use an empty string or empty array.
- Do not invent personal stories or writing voice. Leave personal details out.
- Return valid JSON that matches the requested schema.

CV:
{cv_text}
"""
    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                retry_options=types.HttpRetryOptions(attempts=1)
            ),
        )
        response = client.models.generate_content(
            model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=CvProfileExtraction,
            ),
        )
        if not response.text:
            raise ModelCallError(
                "Gemini returned an empty response. Please try the PDF again.",
                status_code=502,
            )
        return CvProfileExtraction.model_validate(json.loads(response.text))
    except APIError as exc:
        status_code = 429 if exc.code == 429 else 502
        message = (
            "Gemini is temporarily busy or has reached its usage limit. Please try again later."
            if status_code == 429
            else "Gemini couldn’t sort this CV right now. Please try again."
        )
        raise ModelCallError(message, status_code=status_code) from exc
    except httpx.RequestError as exc:
        raise ModelCallError(
            "Gemini could not be reached. Please check your connection and try again.",
            status_code=502,
        ) from exc
    except json.JSONDecodeError as exc:
        raise ModelCallError(
            "Gemini returned an unreadable profile. Please try the PDF again.",
            status_code=502,
        ) from exc
    except ValidationError as exc:
        raise ModelCallError(
            "Gemini returned an incomplete profile. Please try the PDF again.",
            status_code=502,
        ) from exc


def score_job_fit(
    profile: MasterProfile,
    preferences: WorkPreferences,
    job: JobSearchResult,
) -> FitScore:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise ModelCallError(
            "Fit scoring is not configured. Add GROQ_API_KEY to the backend environment.",
            status_code=503,
        )

    prompt = f"""
Score how well this job fits the user's real Master Profile and work preferences.

Rules:
- Use only facts in the profile and job description.
- Return JSON with "score" from 0 to 100 and "reason" as one concise sentence.
- "reason" must explain the strongest match or the main gap in one line.
- Never invent experience, skills, titles, dates, links, or metrics.
- Be conservative when evidence is weak.

MASTER PROFILE:
{profile.model_dump_json(indent=2)}

WORK PREFERENCES:
{preferences.model_dump_json(indent=2)}

JOB:
{job.model_dump_json(indent=2)}
"""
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
                json={
                    "model": os.getenv("GROQ_MODEL", "llama-3.1-8b-instant"),
                    "messages": [
                        {
                            "role": "system",
                            "content": "Return only valid JSON with score and reason.",
                        },
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": 0,
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            body = response.json()
    except httpx.HTTPStatusError as exc:
        raise _groq_error(exc) from exc
    except httpx.RequestError as exc:
        raise ModelCallError(
            "Groq could not be reached. Please check your connection and try again.",
            status_code=502,
        ) from exc
    except ValueError as exc:
        raise ModelCallError(
            "Groq returned unreadable scoring data. Please try again.",
            status_code=502,
        ) from exc

    try:
        content = body["choices"][0]["message"]["content"]
        return FitScore.model_validate(json.loads(content))
    except (KeyError, IndexError, TypeError, json.JSONDecodeError, ValidationError) as exc:
        raise ModelCallError(
            "Groq returned an incomplete score. Please try again.",
            status_code=502,
        ) from exc


def create_application_pack(
    profile: MasterProfile,
    preferences: WorkPreferences,
    job: JobSearchResult,
    fit_score: int,
    fit_reason: str,
    include_cover_letter: bool,
) -> ApplicationPack:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ModelCallError(
            "Application pack generation is not configured. "
            "Add GEMINI_API_KEY to the backend environment.",
            status_code=503,
        )

    cover_letter_rule = (
        "Write a concise, grounded cover letter."
        if include_cover_letter
        else "Set coverLetter to an empty string."
    )
    prompt = f"""
Build an application pack for this one job using only the Master Profile,
work preferences, job description, and Groq fit notes below.

Rules:
- Reorder, emphasize, or reword only facts already in the Master Profile.
- Never invent experience, skills, titles, dates, links, metrics, or employers.
- Do not fill gaps with assumptions.
- For skill gaps, name only gaps supported by the profile and job description.
- Keep every output concise and grounded.
- {cover_letter_rule}
- Return valid JSON matching the requested schema.

MASTER PROFILE:
{profile.model_dump_json(indent=2)}

WORK PREFERENCES:
{preferences.model_dump_json(indent=2)}

JOB DESCRIPTION:
{job.model_dump_json(indent=2)}

GROQ FIT NOTES:
Fit score: {fit_score}
Fit reason: {fit_reason}
"""
    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                retry_options=types.HttpRetryOptions(attempts=1)
            ),
        )
        response = client.models.generate_content(
            model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ApplicationPack,
            ),
        )
        if not response.text:
            raise ModelCallError(
                "Gemini returned an empty application pack. Please try again.",
                status_code=502,
            )
        return ApplicationPack.model_validate(json.loads(response.text))
    except APIError as exc:
        status_code = 429 if exc.code == 429 else 502
        message = (
            "Gemini is temporarily busy or has reached its usage limit. "
            "Please try again later."
            if status_code == 429
            else "Gemini couldn’t build this application pack right now. Please try again."
        )
        raise ModelCallError(message, status_code=status_code) from exc
    except httpx.RequestError as exc:
        raise ModelCallError(
            "Gemini could not be reached. Please check your connection and try again.",
            status_code=502,
        ) from exc
    except json.JSONDecodeError as exc:
        raise ModelCallError(
            "Gemini returned an unreadable application pack. Please try again.",
            status_code=502,
        ) from exc
    except ValidationError as exc:
        raise ModelCallError(
            "Gemini returned an incomplete application pack. Please try again.",
            status_code=502,
        ) from exc
