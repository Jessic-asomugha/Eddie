import logging
import os
import secrets

import httpx
import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("JWT_SECRET", secrets.token_urlsafe(48))

from sqlalchemy import func, select

from backend.app import job_search as job_search_module
from backend.app import logging_setup
from backend.app import main as main_module
from backend.app import model_calls as model_module
from backend.app import rate_limit
from backend.app.database import SessionLocal
from backend.app.job_search import SearchOutcome
from backend.app.model_calls import ModelCallError
from backend.app.models import JobRecord, SearchUsage, User, UserPreferences
from backend.app.schemas import (
    FitScore,
    PackDraft,
    PackFitSummary,
    SearchFilters,
    StoredJob,
    empty_preferences,
    empty_profile,
)

app = main_module.app


@pytest.fixture(autouse=True)
def reset_auth_throttles():
    rate_limit.reset_all()
    yield
    rate_limit.reset_all()


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def eddie_logs():
    records: list[logging.LogRecord] = []

    class Collect(logging.Handler):
        def emit(self, record):
            records.append(record)

    handler = Collect(level=logging.DEBUG)
    logger = logging.getLogger(logging_setup.LOGGER_NAME)
    logger.addHandler(handler)
    yield lambda: "\n".join(record.getMessage() for record in records)
    logger.removeHandler(handler)


def register(client, email):
    response = client.post(
        "/api/auth/register",
        json={"full_name": "Filter Tester", "email": email, "password": "a-strong-password"},
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def make_job(job_id, **changes):
    fields = {
        "id": job_id,
        "roleTitle": "Web Developer",
        "company": f"Co {job_id}",
        "location": "Lagos",
        "source": "Indeed",
        "compensation": "",
        "foundAt": "",
        "jobSummary": "Short summary.",
        "applyUrl": "https://example.com/apply",
    }
    return StoredJob(**{**fields, **changes})


# Item 23: Groq model.

class FakeGroq:
    def __init__(self, response):
        self.response = response
        self.sent = {}

    def install(self, monkeypatch):
        fake = self

        class Client:
            def __init__(self, timeout):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def post(self, url, headers, json):
                fake.sent = json
                return fake.response

        monkeypatch.setenv("GROQ_API_KEY", "groq-secret")
        monkeypatch.setattr(model_module.httpx, "Client", Client)


def groq_response(status_code, body):
    request = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    return httpx.Response(status_code, json=body, request=request)


OK_BODY = {"choices": [{"message": {"role": "assistant", "content": '{"score": 75, "reason": "Good fit."}', "reasoning": "short"}}]}


def score(job_id="groq-1"):
    return model_module.score_job_fit(
        empty_profile("Groq Tester", "groq@example.com"), empty_preferences(), make_job(job_id)
    )


def test_default_groq_model_is_gpt_oss_with_low_reasoning(monkeypatch, eddie_logs):
    monkeypatch.delenv("GROQ_MODEL", raising=False)
    fake = FakeGroq(groq_response(200, OK_BODY))
    fake.install(monkeypatch)
    result = score()
    assert result.score == 75
    assert fake.sent["model"] == "openai/gpt-oss-20b"
    assert fake.sent["reasoning_effort"] == "low"
    assert fake.sent["response_format"] == {"type": "json_object"}
    assert "model=openai/gpt-oss-20b" in eddie_logs()


def test_other_groq_models_get_no_reasoning_setting(monkeypatch):
    monkeypatch.setenv("GROQ_MODEL", "some/other-model")
    fake = FakeGroq(groq_response(200, OK_BODY))
    fake.install(monkeypatch)
    score()
    assert fake.sent["model"] == "some/other-model"
    assert "reasoning_effort" not in fake.sent


@pytest.mark.parametrize(
    ("status_code", "code"),
    [(404, "model_not_found"), (400, "model_decommissioned")],
)
def test_retired_groq_model_names_the_setting(monkeypatch, eddie_logs, status_code, code):
    monkeypatch.setenv("GROQ_MODEL", "llama-3.1-8b-instant")
    body = {"error": {"message": "The model `llama-3.1-8b-instant` does not exist", "code": code}}
    FakeGroq(groq_response(status_code, body)).install(monkeypatch)
    with pytest.raises(ModelCallError) as caught:
        score()
    assert "GROQ_MODEL" in str(caught.value)
    assert "openai/gpt-oss-20b" in str(caught.value)
    assert "llama-3.1-8b-instant" in str(caught.value)
    assert code in eddie_logs()
    assert "groq-secret" not in eddie_logs()


# Item 24: search filters.

def test_search_params_pass_filters_through_with_api_names():
    filters = SearchFilters(
        workMode="remote",
        employmentTypes=["FULLTIME", "CONTRACTOR"],
        datePosted="week",
        country="GB",
        radiusKm=50,
        excludedPublishers=["BeBee", " ", "Jobrapido.com", "BeBee"],
        experience=["no_experience", "no_degree"],
    )
    assert filters.country == "gb"
    assert filters.excludedPublishers == ["BeBee", "Jobrapido.com"]
    params = job_search_module.build_search_params("web developer in London", "gb", filters)
    assert params == {
        "query": "web developer in London",
        "num_pages": "1",
        "country": "gb",
        "date_posted": "week",
        "fields": job_search_module.RESULT_FIELDS,
        "work_from_home": "true",
        "employment_types": "FULLTIME,CONTRACTOR",
        "job_requirements": "no_experience,no_degree",
        "radius": "50",
        "exclude_job_publishers": "BeBee,Jobrapido.com",
    }


def test_default_filters_only_limit_the_date():
    params = job_search_module.build_search_params("dev in Lagos", "ng", SearchFilters())
    assert set(params) == {"query", "num_pages", "country", "date_posted", "fields"}
    assert params["date_posted"] == "month"


def test_invalid_country_code_is_rejected():
    with pytest.raises(ValueError):
        SearchFilters(country="Nigeria")


def install_jsearch(monkeypatch, items, captured):
    class Client:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def get(self, url, headers, params):
            captured.append((url, params))
            body = {"status": "OK", "data": {"jobs": items, "cursor": None}}
            if url.endswith("/job-details"):
                body = {"status": "OK", "data": [{"job_id": params["job_id"], "job_description": "Full text " * 300}]}
            return httpx.Response(200, json=body, request=httpx.Request("GET", url))

    monkeypatch.setenv("JSEARCH_API_KEY", "ninja-key")
    monkeypatch.delenv("JSEARCH_BASE_URL", raising=False)
    monkeypatch.setattr(job_search_module.httpx, "Client", Client)


def item(job_id, publisher="Indeed", remote=False):
    return {
        "job_id": job_id,
        "job_title": "Web Developer",
        "employer_name": f"Co {job_id}",
        "job_publisher": publisher,
        "job_apply_link": f"https://{publisher.lower().replace(' ', '')}.com/{job_id}",
        "job_description": "Build websites.",
        "job_is_remote": remote,
    }


def test_onsite_only_drops_remote_listings_and_country_override_is_used(monkeypatch):
    captured = []
    install_jsearch(monkeypatch, [item("a"), item("b", remote=True)], captured)
    outcome = job_search_module.search_jsearch_jobs(
        roles=["Web Developer"],
        profile_location="Lagos, Nigeria",
        preferred_sources=[],
        filters=SearchFilters(workMode="onsite", country="gh"),
    )
    assert [job.id for job in outcome.jobs] == ["a"]
    assert "1 remote listings" in outcome.notice
    _url, params = captured[0]
    assert params["country"] == "gh"
    assert "work_from_home" not in params


def test_excluded_publishers_are_also_removed_locally(monkeypatch):
    install_jsearch(monkeypatch, [item("a", "BeBee"), item("b", "Indeed")], [])
    outcome = job_search_module.search_jsearch_jobs(
        roles=["Web Developer"],
        profile_location="Lagos",
        preferred_sources=[],
        filters=SearchFilters(excludedPublishers=["BeBee"]),
    )
    assert [job.id for job in outcome.jobs] == ["b"]


def test_empty_results_suggest_widening_filters(monkeypatch):
    install_jsearch(monkeypatch, [], [])
    outcome = job_search_module.search_jsearch_jobs(
        roles=["Web Developer"], profile_location="Lagos", preferred_sources=[]
    )
    assert outcome.jobs == []
    assert "Try widening them" in outcome.notice


def test_older_saved_preferences_load_with_default_filters(client):
    headers = register(client, "oldprefs@example.com")
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "oldprefs@example.com"))
        record = db.get(UserPreferences, user.id)
        data = dict(record.data)
        data.pop("searchFilters", None)
        record.data = data
        db.commit()
    preferences = client.get("/api/preferences", headers=headers).json()
    assert preferences["searchFilters"] == SearchFilters().model_dump()

    preferences["searchFilters"].update(
        {"workMode": "remote", "employmentTypes": ["INTERN"], "country": "ng"}
    )
    assert client.put("/api/preferences", headers=headers, json=preferences).status_code == 200
    saved = client.get("/api/preferences", headers=headers).json()["searchFilters"]
    assert saved["workMode"] == "remote" and saved["employmentTypes"] == ["INTERN"]

    preferences["searchFilters"]["datePosted"] = "yesterday"
    assert client.put("/api/preferences", headers=headers, json=preferences).status_code == 422


def test_search_route_sends_filters_and_needs_no_preferred_source(client, monkeypatch):
    headers = register(client, "filterroute@example.com")
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences.update(
        {
            "rolesWanted": ["Web Developer"],
            "preferredSources": [],
            "searchFilters": {**preferences["searchFilters"], "workMode": "remote"},
        }
    )
    client.put("/api/preferences", headers=headers, json=preferences)
    seen = {}

    def fake_search(**kwargs):
        seen.update(kwargs)
        return SearchOutcome(jobs=[], requests_made=1)

    monkeypatch.setattr(main_module, "search_jsearch_jobs", fake_search)
    assert client.post("/api/jobs/search", headers=headers).status_code == 200
    assert seen["filters"].workMode == "remote"


# Item 24 with item 3: full descriptions for older jobs, fetched only on pack.

def test_job_details_fetch_reads_the_description(monkeypatch):
    captured = []
    install_jsearch(monkeypatch, [], captured)
    description = job_search_module.fetch_job_description("job-9", "ng")
    assert description.startswith("Full text")
    url, params = captured[0]
    assert url == "https://api.openwebninja.com/jsearch/job-details"
    assert params["job_id"] == "job-9"


def test_job_details_failure_falls_back_quietly(monkeypatch, eddie_logs):
    class Client:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def get(self, url, headers, params):
            return httpx.Response(429, text="slow down", request=httpx.Request("GET", url))

    monkeypatch.setenv("JSEARCH_API_KEY", "ninja-key")
    monkeypatch.setattr(job_search_module.httpx, "Client", Client)
    assert job_search_module.fetch_job_description("job-9") is None
    assert "job details" in eddie_logs()


def seed_legacy_job(client, headers, email, monkeypatch, search_limit=10):
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences.update(
        {"rolesWanted": ["Web Developer"], "searchLimit": {"count": search_limit, "period": "day"}}
    )
    client.put("/api/preferences", headers=headers, json=preferences)
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        legacy = make_job("legacy-job").model_dump(exclude={"description", "sourceMatched"})
        db.add(
            JobRecord(
                user_id=user.id, external_id="legacy-job", data=legacy,
                fit_score=80, fit_reason="Good.", passes=True, scored_at=1,
            )
        )
        db.commit()
        return user.id


def draft():
    return PackDraft(
        overview="o", fitSummary=PackFitSummary(matches=[], skillGaps=[]), whatToExpect=[],
        summary="s", skillsOrder=[], experience=[], projectIds=[], educationIds=[],
    )


def test_pack_for_an_older_job_fetches_its_full_description_once(client, monkeypatch):
    headers = register(client, "legacypack@example.com")
    user_id = seed_legacy_job(client, headers, "legacypack@example.com", monkeypatch)
    monkeypatch.setenv("JSEARCH_API_KEY", "ninja-key")
    fetched, seen_descriptions = [], []
    monkeypatch.setattr(
        main_module, "fetch_job_description",
        lambda job_id, country: fetched.append((job_id, country)) or "The whole description.",
    )

    def fake_pack(**kwargs):
        seen_descriptions.append(kwargs["job"].full_description())
        return draft()

    monkeypatch.setattr(main_module, "create_application_pack", fake_pack)
    assert client.post("/api/jobs/legacy-job/pack", headers=headers, json={}).status_code == 200
    assert client.post(
        "/api/jobs/legacy-job/pack", headers=headers, json={"regenerate": True}
    ).status_code == 200

    assert len(fetched) == 1
    assert seen_descriptions == ["The whole description.", "The whole description."]
    with SessionLocal() as db:
        record = db.scalar(select(JobRecord).where(JobRecord.external_id == "legacy-job"))
        assert record.data["description"] == "The whole description."
        used = db.scalar(
            select(func.count()).select_from(SearchUsage).where(SearchUsage.user_id == user_id)
        )
    assert used == 1


def test_older_job_uses_its_summary_when_the_search_limit_is_spent(client, monkeypatch):
    headers = register(client, "legacylimit@example.com")
    user_id = seed_legacy_job(client, headers, "legacylimit@example.com", monkeypatch, search_limit=1)
    with SessionLocal() as db:
        import time

        db.add(SearchUsage(user_id=user_id, searched_at=int(time.time())))
        db.commit()
    monkeypatch.setenv("JSEARCH_API_KEY", "ninja-key")
    fetched = []
    monkeypatch.setattr(
        main_module, "fetch_job_description", lambda *args: fetched.append(args) or "x"
    )
    seen = []
    monkeypatch.setattr(
        main_module, "create_application_pack",
        lambda **kw: seen.append(kw["job"].full_description()) or draft(),
    )
    assert client.post("/api/jobs/legacy-job/pack", headers=headers, json={}).status_code == 200
    assert fetched == []
    assert seen == ["Short summary."]
