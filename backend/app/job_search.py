import os
import re
from typing import Any

import httpx

from .schemas import JobSearchResult


class JobSearchError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def _normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def _matches_preferred_source(publisher: str, preferred_sources: list[str]) -> bool:
    publisher_normalized = _normalize(publisher)
    if not publisher_normalized:
        return False

    aliases = {
        "linkedinjobs": "linkedin",
        "linkedin": "linkedin",
        "weworkremotely": "weworkremotely",
    }
    for source in preferred_sources:
        source_normalized = _normalize(source)
        source_normalized = aliases.get(source_normalized, source_normalized)
        publisher_normalized = aliases.get(
            publisher_normalized, publisher_normalized
        )
        if (
            source_normalized == publisher_normalized
            or source_normalized in publisher_normalized
            or publisher_normalized in source_normalized
        ):
            return True
    return False


def _location_from_profile(location: str) -> str:
    return location.split("·", 1)[0].strip() or "Remote"


def _country_code(location: str) -> str:
    lowered = location.lower()
    country_codes = {
        "nigeria": "ng",
        "lagos": "ng",
        "united states": "us",
        "usa": "us",
        "united kingdom": "gb",
        "uk": "gb",
        "canada": "ca",
        "germany": "de",
        "india": "in",
    }
    for name, code in country_codes.items():
        if name in lowered:
            return code
    return os.getenv("JSEARCH_COUNTRY", "us").strip().lower() or "us"


def _format_location(item: dict[str, Any]) -> str:
    if item.get("job_is_remote"):
        return "Remote"
    parts = [
        item.get("job_city"),
        item.get("job_state"),
        item.get("job_country"),
    ]
    location = ", ".join(str(part) for part in parts if part)
    return location or "Location not listed"


def _format_compensation(item: dict[str, Any]) -> str:
    salary = item.get("job_salary")
    if isinstance(salary, str) and salary.strip():
        return salary.strip()

    minimum = item.get("job_min_salary")
    maximum = item.get("job_max_salary")
    period = item.get("job_salary_period")
    currency = item.get("job_salary_currency") or "$"
    minimum_text = (
        f"{minimum:g}"
        if isinstance(minimum, (int, float))
        else str(minimum)
    )
    maximum_text = (
        f"{maximum:g}"
        if isinstance(maximum, (int, float))
        else str(maximum)
    )
    if minimum is not None and maximum is not None:
        return (
            f"{currency}{minimum_text} – {currency}{maximum_text}"
            f"{f' / {period}' if period else ''}"
        )
    if minimum is not None:
        return f"From {currency}{minimum_text}{f' / {period}' if period else ''}"
    if maximum is not None:
        return f"Up to {currency}{maximum_text}{f' / {period}' if period else ''}"
    return "Salary not listed"


def _to_job_result(item: dict[str, Any]) -> JobSearchResult | None:
    job_id = item.get("job_id")
    title = item.get("job_title")
    company = item.get("employer_name")
    publisher = item.get("job_publisher")
    apply_url = item.get("job_apply_link") or item.get("job_google_link")
    if not all(
        isinstance(value, str) and value.strip()
        for value in (job_id, title, company, publisher, apply_url)
    ):
        return None

    description = item.get("job_description")
    summary = (
        description.strip()[:800]
        if isinstance(description, str) and description.strip()
        else "Job description not provided."
    )
    return JobSearchResult(
        id=str(job_id),
        roleTitle=str(title),
        company=str(company),
        location=_format_location(item),
        source=str(publisher),
        compensation=_format_compensation(item),
        foundAt=str(item.get("job_posted_at_datetime_utc") or "Recently"),
        jobSummary=summary,
        applyUrl=str(apply_url),
    )


def search_jsearch_jobs(
    roles: list[str],
    profile_location: str,
    preferred_sources: list[str],
    max_results: int = 10,
) -> list[JobSearchResult]:
    api_key = os.getenv("JSEARCH_API_KEY", "").strip()
    if not api_key:
        raise JobSearchError(
            "Job search is not configured. Add JSEARCH_API_KEY to the backend environment.",
            status_code=503,
        )

    host = os.getenv("JSEARCH_API_HOST", "jsearch.p.rapidapi.com").strip()
    location = _location_from_profile(profile_location)
    country = _country_code(location)
    source_names = ", ".join(preferred_sources[:3])
    jobs: list[JobSearchResult] = []
    seen_ids: set[str] = set()

    try:
        with httpx.Client(timeout=15.0) as client:
            for role in roles[:2]:
                query = f"{role} in {location}"
                if source_names:
                    query = f"{query} from {source_names}"
                response = client.get(
                    f"https://{host}/search",
                    headers={
                        "X-RapidAPI-Key": api_key,
                        "X-RapidAPI-Host": host,
                    },
                    params={
                        "query": query,
                        "page": "1",
                        "num_pages": "1",
                        "country": country,
                    },
                )

                if response.status_code == 429:
                    raise JobSearchError(
                        "JSearch is temporarily busy or has reached its usage limit. "
                        "Please try again later.",
                        status_code=429,
                    )
                if response.status_code in (401, 403):
                    raise JobSearchError(
                        "JSearch rejected the backend credentials. Check JSEARCH_API_KEY "
                        "and JSEARCH_API_HOST.",
                        status_code=503,
                    )
                if response.status_code >= 400:
                    raise JobSearchError(
                        "JSearch could not complete this search. Please try again.",
                        status_code=502,
                    )

                body = response.json()
                if not isinstance(body, dict):
                    raise JobSearchError(
                        "JSearch returned unreadable search data. Please try again.",
                        status_code=502,
                    )
                if body.get("status") != "OK":
                    raise JobSearchError(
                        "JSearch returned no usable search data. Please try again.",
                        status_code=502,
                    )

                for item in body.get("data", []):
                    if not isinstance(item, dict):
                        continue
                    publisher = item.get("job_publisher")
                    if not isinstance(publisher, str) or not _matches_preferred_source(
                        publisher, preferred_sources
                    ):
                        continue
                    result = _to_job_result(item)
                    if result is None or result.id in seen_ids:
                        continue
                    seen_ids.add(result.id)
                    jobs.append(result)
                    if len(jobs) >= max_results:
                        break
                if len(jobs) >= max_results:
                    break
    except httpx.RequestError as exc:
        raise JobSearchError(
            "JSearch could not be reached. Check your connection and try again.",
            status_code=502,
        ) from exc
    except ValueError as exc:
        raise JobSearchError(
            "JSearch returned unreadable search data. Please try again.",
            status_code=502,
        ) from exc

    return jobs
