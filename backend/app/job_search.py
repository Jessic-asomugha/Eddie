import os
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx

from .logging_setup import get_logger, short
from .schemas import SearchFilters, StoredJob


DEFAULT_JSEARCH_BASE_URL = "https://api.openwebninja.com/jsearch"
MAX_STORED_DESCRIPTION_CHARS = 20_000
SUMMARY_CHARS = 500
RESULT_FIELDS = ",".join(
    [
        "job_id", "job_title", "employer_name", "job_publisher", "job_apply_link",
        "job_google_link", "apply_options", "job_description", "job_is_remote",
        "job_city", "job_state", "job_country", "job_location", "job_salary",
        "job_salary_string", "job_min_salary", "job_max_salary", "job_salary_period",
        "job_posted_at_datetime_utc",
    ]
)

log = get_logger("providers")

# Spellings users pick in the UI mapped to the name JSearch publishers and
# apply-link domains actually use.
SOURCE_ALIASES = {
    "linkedinjobs": "linkedin",
    "angellist": "wellfound",
    "angellisttalent": "wellfound",
    "weworkremotelycom": "weworkremotely",
}

COUNTRY_CODES = {
    "united states": "us",
    "united kingdom": "gb",
    "great britain": "gb",
    "nigeria": "ng",
    "lagos": "ng",
    "abuja": "ng",
    "canada": "ca",
    "germany": "de",
    "india": "in",
    "usa": "us",
    "uk": "gb",
}


COUNTRY_NAMES = {
    "ng": "Nigeria", "gh": "Ghana", "ke": "Kenya", "za": "South Africa",
    "gb": "United Kingdom", "ie": "Ireland", "us": "United States", "ca": "Canada",
    "de": "Germany", "nl": "Netherlands", "fr": "France",
    "ae": "United Arab Emirates", "in": "India", "au": "Australia",
}

# One-word roles are too vague to search: "web in Abuja" returns construction
# jobs. These become the job title people usually mean. Other roles are
# searched as written.
ROLE_TITLES = {
    "web": "web developer",
    "web dev": "web developer",
    "web development": "web developer",
    "ai": "AI engineer",
    "artificial intelligence": "AI engineer",
    "ml": "machine learning engineer",
    "machine learning": "machine learning engineer",
    "dev": "software developer",
    "developer": "software developer",
    "software": "software developer",
    "coding": "software developer",
    "programming": "software developer",
    "engineer": "software engineer",
    "frontend": "frontend developer",
    "front end": "frontend developer",
    "backend": "backend developer",
    "back end": "backend developer",
    "fullstack": "full stack developer",
    "full stack": "full stack developer",
    "mobile": "mobile app developer",
    "python": "Python developer",
    "javascript": "JavaScript developer",
    "react": "React developer",
    "data": "data analyst",
    "cloud": "cloud engineer",
    "devops": "DevOps engineer",
    "security": "cybersecurity analyst",
    "cybersecurity": "cybersecurity analyst",
    "qa": "QA engineer",
    "ui": "UI/UX designer",
    "ux": "UI/UX designer",
    "ui/ux": "UI/UX designer",
}


class JobSearchError(Exception):
    def __init__(
        self,
        message: str,
        status_code: int = 502,
        requests_made: int = 0,
    ):
        super().__init__(message)
        self.status_code = status_code
        self.requests_made = requests_made


@dataclass
class SearchOutcome:
    jobs: list[StoredJob]
    requests_made: int
    notice: str | None = None


@dataclass(frozen=True)
class PlannedSearch:
    title: str
    query: str
    remote: bool


def search_title(role: str) -> str:
    cleaned = " ".join(role.split())
    return ROLE_TITLES.get(cleaned.lower().replace("-", " "), cleaned)


def _search_place(profile_location: str, filters: SearchFilters) -> str:
    """On-site searches stay in the user's city. Others cover the country,
    because a single city returns very few listings."""
    city = _location_from_profile(profile_location)
    if city.lower() == "remote":
        city = ""
    own_country = _known_country_code(city)
    country_changed = bool(filters.country) and filters.country != own_country
    if city and not country_changed and (filters.workMode == "onsite" or filters.radiusKm):
        return city
    return COUNTRY_NAMES.get(filters.country or own_country or "", "" if country_changed else city)


def plan_searches(
    roles: list[str],
    profile_location: str,
    filters: SearchFilters,
) -> list[PlannedSearch]:
    """Every request a full search needs, one per role and kind of work.

    Local searches for all roles come before remote ones, so a nearly spent
    search limit still covers as many roles as possible."""
    titles: dict[str, str] = {}
    for role in roles:
        title = search_title(role)
        if title:
            titles.setdefault(title.lower(), title)
    place = _search_place(profile_location, filters)
    planned: list[PlannedSearch] = []
    if filters.workMode != "remote":
        planned += [
            PlannedSearch(title, f"{title} in {place}" if place else title, False)
            for title in titles.values()
        ]
    if filters.workMode != "onsite":
        planned += [PlannedSearch(title, title, True) for title in titles.values()]
    return planned


def same_job_keys(job: StoredJob) -> set[str]:
    """Keys shared by two records of one job. JSearch gives the same listing a
    new id on each search, so ids alone cannot spot a repeat. The link counts
    only with the title, because some employers use one link for every job."""
    title = _normalize_words(job.roleTitle)
    return {
        f"link:{title}|{job.applyUrl.strip().rstrip('/')}",
        f"job:{title}|{_normalize_words(job.company)}",
    }


def _normalize_words(value: str) -> str:
    return " ".join(re.findall(r"\w+", value.lower()))


def _normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def _source_key(source: str) -> str:
    normalized = _normalize(source)
    return SOURCE_ALIASES.get(normalized, normalized)


def _domain_labels(url: str) -> set[str]:
    try:
        host = urlparse(url).hostname or ""
    except ValueError:
        return set()
    return {label for label in host.lower().split(".") if label}


def matches_preferred_source(
    publisher: str,
    apply_url: str,
    preferred_sources: list[str],
) -> bool:
    publisher_key = _source_key(publisher)
    domain_labels = _domain_labels(apply_url)
    for source in preferred_sources:
        key = _source_key(source)
        if len(key) < 3:
            continue
        if publisher_key == key or publisher_key.startswith(key):
            return True
        if key in domain_labels:
            return True
    return False


def _apply_options(item: dict[str, Any]) -> list[tuple[str, str]]:
    """Every (publisher, link) pair a job is listed under, main listing first."""
    options: list[tuple[str, str]] = []
    publisher = item.get("job_publisher")
    link = item.get("job_apply_link") or item.get("job_google_link")
    if isinstance(publisher, str) and isinstance(link, str):
        options.append((publisher, link))
    for option in item.get("apply_options") or []:
        if not isinstance(option, dict):
            continue
        option_publisher = option.get("publisher")
        option_link = option.get("apply_link")
        if isinstance(option_publisher, str) and isinstance(option_link, str):
            options.append((option_publisher, option_link))
    return options


def preferred_listing(
    item: dict[str, Any],
    preferred_sources: list[str],
) -> tuple[str, str] | None:
    """The first listing of this job on one of the user's preferred sources."""
    for publisher, link in _apply_options(item):
        if matches_preferred_source(publisher, link, preferred_sources):
            return publisher, link
    return None


def search_country(profile_location: str, filters: SearchFilters) -> str:
    return filters.country or _country_code(_location_from_profile(profile_location))


def _location_from_profile(location: str) -> str:
    return location.split("·", 1)[0].strip() or "Remote"


def _known_country_code(location: str) -> str | None:
    lowered = location.lower()
    for name, code in COUNTRY_CODES.items():
        if re.search(rf"\b{re.escape(name)}\b", lowered):
            return code
    return None


def _country_code(location: str) -> str:
    known = _known_country_code(location)
    if known:
        return known
    return os.getenv("JSEARCH_COUNTRY", "us").strip().lower() or "us"


def _format_location(item: dict[str, Any]) -> str:
    if item.get("job_is_remote"):
        return "Remote"
    location = item.get("job_location")
    if isinstance(location, str) and location.strip():
        country = item.get("job_country")
        if isinstance(country, str) and country and country not in location:
            return f"{location.strip()}, {country}"
        return location.strip()
    parts = [
        item.get("job_city"),
        item.get("job_state"),
        item.get("job_country"),
    ]
    location = ", ".join(str(part) for part in parts if part)
    return location or "Location not listed"


def _format_compensation(item: dict[str, Any]) -> str:
    for key in ("job_salary_string", "job_salary"):
        salary = item.get(key)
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


def summarize(text: str, limit: int = SUMMARY_CHARS) -> str:
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0]
    return f"{cut}…"


def _to_stored_job(item: dict[str, Any]) -> StoredJob | None:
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

    raw_description = item.get("job_description")
    description = (
        raw_description.strip()[:MAX_STORED_DESCRIPTION_CHARS]
        if isinstance(raw_description, str)
        else ""
    )
    return StoredJob(
        id=str(job_id),
        roleTitle=str(title),
        company=str(company),
        location=_format_location(item),
        source=str(publisher),
        compensation=_format_compensation(item),
        foundAt=str(item.get("job_posted_at_datetime_utc") or "Recently"),
        jobSummary=(
            summarize(description) if description else "Job description not provided."
        ),
        applyUrl=str(apply_url),
        description=description,
    )


def _base_url() -> str:
    return (os.getenv("JSEARCH_BASE_URL", "").strip() or DEFAULT_JSEARCH_BASE_URL).rstrip("/")


def build_search_params(
    query: str,
    country: str,
    filters: SearchFilters,
    remote: bool = False,
) -> dict[str, str]:
    """Request parameters for search-v2. The query only carries role and place;
    everything else is one of JSearch's own filters."""
    params = {
        "query": query,
        "num_pages": "1",
        "country": country,
        "date_posted": filters.datePosted,
        "fields": RESULT_FIELDS,
    }
    if remote or filters.workMode == "remote":
        params["work_from_home"] = "true"
    if filters.employmentTypes:
        params["employment_types"] = ",".join(filters.employmentTypes)
    if filters.experience:
        params["job_requirements"] = ",".join(filters.experience)
    if filters.radiusKm and not remote:
        params["radius"] = str(filters.radiusKm)
    if filters.excludedPublishers:
        params["exclude_job_publishers"] = ",".join(filters.excludedPublishers)
    return params


def _raise_for_status(response: httpx.Response, what: str) -> None:
    status = response.status_code
    if status < 400:
        return
    log.warning("JSearch %s failed: HTTP %s: %s", what, status, short(response.text))
    if status in (401, 403):
        raise JobSearchError(
            "JSearch rejected the API key. Check that JSEARCH_API_KEY in the backend "
            "settings is your OpenWeb Ninja key and that its JSearch plan is active.",
            status_code=502,
        )
    if status in (402, 429):
        raise JobSearchError(
            "JSearch is temporarily busy or this key has used up its quota. "
            "Please try again later.",
            status_code=429,
        )
    raise JobSearchError(
        "JSearch could not complete this search. Please try again.",
        status_code=502,
    )


def _read_body(response: httpx.Response, what: str) -> dict[str, Any]:
    try:
        body = response.json()
    except ValueError as exc:
        log.warning("JSearch %s returned a body that is not JSON", what)
        raise JobSearchError(
            "JSearch returned unreadable search data. Please try again.",
            status_code=502,
        ) from exc
    if not isinstance(body, dict) or body.get("status") != "OK":
        log.warning("JSearch %s returned an unexpected body: %s", what, short(body, 300))
        raise JobSearchError(
            "JSearch returned no usable search data. Please try again.",
            status_code=502,
        )
    return body


def _fetch_role(
    client: httpx.Client,
    api_key: str,
    params: dict[str, str],
) -> list[dict[str, Any]]:
    what = f"search for {params['query']!r}"
    response = client.get(
        f"{_base_url()}/search-v2",
        headers={"x-api-key": api_key},
        params=params,
    )
    _raise_for_status(response, what)
    body = _read_body(response, what)
    data = body.get("data")
    # search-v2 nests the list under data.jobs; the older endpoint returned a list.
    jobs = data.get("jobs") if isinstance(data, dict) else data
    items = [item for item in jobs if isinstance(item, dict)] if isinstance(jobs, list) else []
    log.info(
        "JSearch %s ok: HTTP %s, %d results (filters: %s)",
        what, response.status_code, len(items),
        {key: value for key, value in params.items() if key not in ("query", "fields")},
    )
    return items


def _is_excluded(publisher: str, link: str, excluded: list[str]) -> bool:
    return bool(excluded) and matches_preferred_source(publisher, link, excluded)


def search_jsearch_jobs(
    roles: list[str],
    profile_location: str,
    preferred_sources: list[str],
    filters: SearchFilters | None = None,
    max_results: int = 40,
    max_requests: int | None = None,
) -> SearchOutcome:
    """Search JSearch for every planned role, up to max_requests.

    Filters go to JSearch as request parameters. Preferred sources no longer
    remove results; when a job is listed on one of them, its apply link is
    used and it is listed first. Every outbound request is counted in the outcome (or on the raised
    error), so the caller can charge the user's search limit accurately.
    """
    filters = filters or SearchFilters()
    api_key = os.getenv("JSEARCH_API_KEY", "").strip()
    if not api_key:
        log.error("JSearch search skipped: JSEARCH_API_KEY is not set")
        raise JobSearchError(
            "Job search is not configured. Add JSEARCH_API_KEY to the backend environment.",
            status_code=503,
        )

    country = search_country(profile_location, filters)
    planned = plan_searches(roles, profile_location, filters)
    if max_requests is not None:
        planned = planned[: max(0, max_requests)]

    requests_made = 0
    searched_roles: list[str] = []
    failed_role: str | None = None
    failure: JobSearchError | None = None
    jobs: list[StoredJob] = []
    seen_keys: set[str] = set()
    repeats = 0
    dropped_onsite = 0

    with httpx.Client(timeout=20.0) as client:
        for search in planned:
            requests_made += 1
            label = f"{search.title} (remote)" if search.remote else search.title
            params = build_search_params(search.query, country, filters, search.remote)
            try:
                items = _fetch_role(client, api_key, params)
            except JobSearchError as exc:
                failure, failed_role = exc, label
                break
            except httpx.RequestError as exc:
                log.warning("JSearch could not connect: %s: %s", type(exc).__name__, short(exc))
                failure = JobSearchError(
                    "JSearch could not be reached. Check your connection and try again.",
                    status_code=502,
                )
                failed_role = label
                break
            searched_roles.append(label)
            for item in items:
                if filters.workMode == "onsite" and item.get("job_is_remote"):
                    dropped_onsite += 1
                    continue
                job = _to_stored_job(item)
                if job is None:
                    continue
                if _is_excluded(job.source, job.applyUrl, filters.excludedPublishers):
                    continue
                keys = {f"id:{job.id}"} | same_job_keys(job)
                if keys & seen_keys:
                    repeats += 1
                    continue
                seen_keys |= keys
                listing = preferred_listing(item, preferred_sources)
                if listing is not None:
                    job.source, job.applyUrl = listing
                job.sourceMatched = listing is not None
                jobs.append(job)

    if failure is not None and not searched_roles:
        failure.requests_made = requests_made
        raise failure

    notices: list[str] = []
    if failure is not None and failed_role is not None:
        notices.append(
            f"The search for “{failed_role}” failed ({failure}), so these results "
            f"only cover {', '.join(searched_roles)}."
        )
    if not jobs:
        notices.append(
            "No jobs matched your search filters. Try widening them in Work Preferences, "
            "for example a longer date range or more job types."
        )
    elif dropped_onsite:
        notices.append(f"Left out {dropped_onsite} remote listings because you chose on-site only.")

    jobs.sort(key=lambda job: not job.sourceMatched)
    log.info(
        "JSearch outcome: %d requests, %d jobs kept, %d repeats skipped, %d on a preferred site",
        requests_made, len(jobs), repeats, sum(job.sourceMatched for job in jobs),
    )
    return SearchOutcome(
        jobs=jobs[:max_results],
        requests_made=requests_made,
        notice=" ".join(notices) or None,
    )


def fetch_job_description(job_id: str, country: str = "") -> str | None:
    """Fetch one job's full description from the job-details endpoint.

    Used only for jobs stored before full descriptions were kept, and only
    when the user builds a pack for one. Returns None instead of raising, so
    the pack can still be built from the stored summary.
    """
    api_key = os.getenv("JSEARCH_API_KEY", "").strip()
    if not api_key:
        return None
    params = {"job_id": job_id, "fields": "job_id,job_description"}
    if country:
        params["country"] = country
    try:
        with httpx.Client(timeout=20.0) as client:
            response = client.get(
                f"{_base_url()}/job-details",
                headers={"x-api-key": api_key},
                params=params,
            )
        _raise_for_status(response, "job details")
        body = _read_body(response, "job details")
    except (JobSearchError, httpx.RequestError) as exc:
        log.warning(
            "JSearch job details for job %s not used: %s: %s",
            job_id[:40], type(exc).__name__, short(exc),
        )
        return None
    data = body.get("data")
    item = data[0] if isinstance(data, list) and data else data
    description = item.get("job_description") if isinstance(item, dict) else None
    if not isinstance(description, str) or not description.strip():
        log.info("JSearch job details for job %s had no description", job_id[:40])
        return None
    log.info("JSearch job details ok for job %s: %d characters", job_id[:40], len(description))
    return description.strip()[:MAX_STORED_DESCRIPTION_CHARS]
