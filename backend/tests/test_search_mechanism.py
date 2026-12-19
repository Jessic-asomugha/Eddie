"""Search planning, duplicates, unrelated jobs, and the application email."""

import os
import secrets

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("JWT_SECRET", secrets.token_urlsafe(48))

from backend.app import job_search as job_search_module
from backend.app import main as main_module
from backend.app import model_calls, rate_limit
from backend.app.database import SessionLocal
from backend.app.job_search import SearchOutcome, plan_searches, same_job_keys, search_title
from backend.app.models import JobRecord
from backend.app.schemas import FitScore, PackDraft, PackFitSummary, SearchFilters, StoredJob
from backend.app.tailoring import application_email

app = main_module.app


@pytest.fixture(autouse=True)
def reset_auth_throttles():
    rate_limit.reset_all()
    yield


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def register(client, email):
    token = client.post(
        "/api/auth/register",
        json={"full_name": "Ada Example", "email": email, "password": "a-strong-password"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences["rolesWanted"] = ["web"]
    client.put("/api/preferences", headers=headers, json=preferences)
    return headers


def make_job(job_id, title="Web Developer", company=None, link=None, description="Build sites."):
    return StoredJob(
        id=job_id, roleTitle=title, company=company or f"Co {job_id}", location="Lagos",
        source="Indeed", compensation="", foundAt="", jobSummary="Build sites.",
        applyUrl=link or f"https://example.com/{job_id}", description=description,
    )


def run_search(client, headers, monkeypatch, jobs):
    monkeypatch.setattr(
        main_module, "search_jsearch_jobs",
        lambda **_kwargs: SearchOutcome(jobs=jobs, requests_made=1),
    )
    response = client.post("/api/jobs/search", headers=headers)
    assert response.status_code == 200
    return response.json()


def test_vague_roles_become_job_titles_and_clear_ones_stay():
    assert search_title("web") == "web developer"
    assert search_title(" AI ") == "AI engineer"
    assert search_title("Front-end") == "frontend developer"
    assert search_title("Technical writer") == "Technical writer"


def test_every_role_is_searched_locally_and_remotely():
    roles = ["web", "AI", "Developer", "Technical writer"]
    planned = plan_searches(roles, "Abuja", SearchFilters(country="ng"))
    assert [search.query for search in planned] == [
        "web developer in Nigeria", "AI engineer in Nigeria",
        "software developer in Nigeria", "Technical writer in Nigeria",
        "web developer", "AI engineer", "software developer", "Technical writer",
    ]
    assert [search.remote for search in planned] == [False] * 4 + [True] * 4


def test_work_mode_place_and_repeated_roles():
    def queries(location, roles=("web",), **filters):
        return [s.query for s in plan_searches(list(roles), location, SearchFilters(**filters))]

    assert queries("Abuja", workMode="remote") == ["web developer"]
    assert queries("Abuja", workMode="onsite") == ["web developer in Abuja"]
    assert queries("Abuja", workMode="onsite", country="gb") == ["web developer in United Kingdom"]
    assert queries("", workMode="onsite") == ["web developer"]
    assert queries("Abuja", roles=("web", "Web Developer"), workMode="remote") == ["web developer"]


def test_only_remote_requests_ask_for_remote_jobs(monkeypatch):
    sent = []

    def fake_fetch(_client, _key, params):
        sent.append(params)
        return []

    monkeypatch.setenv("JSEARCH_API_KEY", "test-key")
    monkeypatch.setattr(job_search_module, "_fetch_role", fake_fetch)
    job_search_module.search_jsearch_jobs(["web"], "Abuja", [], SearchFilters(radiusKm=20))
    assert "work_from_home" not in sent[0] and sent[0]["radius"] == "20"
    assert sent[1]["work_from_home"] == "true" and "radius" not in sent[1]


def test_repeats_need_the_same_title():
    first = make_job("1", link="https://careers.example.com")
    other_role = make_job("2", title="Data Analyst", link="https://careers.example.com")
    relisted = make_job("3", title="WEB developer", company="co 1")
    assert not same_job_keys(first) & same_job_keys(other_role)
    assert same_job_keys(first) & same_job_keys(relisted)


def test_a_relisted_job_is_not_saved_twice(client, monkeypatch):
    headers = register(client, "relisted@example.com")
    assert run_search(client, headers, monkeypatch, [make_job("old-id", company="Same")])["newCount"] == 1
    assert run_search(client, headers, monkeypatch, [make_job("new-id", company="Same")])["newCount"] == 0


def test_repeats_already_saved_are_shown_once(client, monkeypatch):
    headers = register(client, "oldrepeats@example.com")
    run_search(client, headers, monkeypatch, [make_job("repeat-a", company="Same")])
    with SessionLocal() as db:
        record = db.query(JobRecord).filter_by(external_id="repeat-a").one()
        copy = make_job("repeat-b", company="Same").model_dump(mode="json")
        db.add(JobRecord(user_id=record.user_id, external_id="repeat-b", data=copy))
        db.commit()
    monkeypatch.setattr(main_module, "score_job_fit", lambda *_: FitScore(score=80, reason="Fits."))
    feed = client.post("/api/jobs/score", headers=headers).json()
    assert len(feed["applications"]) == 1


def test_unrelated_jobs_are_hidden_and_near_misses_stay(client, monkeypatch):
    headers = register(client, "unrelated@example.com")
    jobs = [make_job("senior-ai", "Senior AI Engineer"), make_job("build", "Construction Manager")]
    run_search(client, headers, monkeypatch, jobs)
    monkeypatch.setattr(
        main_module, "score_job_fit",
        lambda _profile, _preferences, job: FitScore(
            score=20, reason="Not a match.", sameField=job.id == "senior-ai"
        ),
    )
    feed = client.post("/api/jobs/score", headers=headers).json()
    assert [job["id"] for job in feed["secondLook"]] == ["senior-ai"]
    assert feed["unrelatedCount"] == 1
    assert "unrelated" not in feed["secondLook"][0]


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Send your CV to jobs@example.com.ng.", "jobs@example.com.ng"),
        ("Applications: hr@example.com", "hr@example.com"),
        ("Apply on our site. For data requests email privacy@example.com", ""),
        ("Our founder is ada@example.com and she likes tea.", ""),
        ("Apply through the link.", ""),
    ],
)
def test_application_email_is_read_from_the_job(text, expected):
    assert application_email(text) == expected


def build_pack_for(client, monkeypatch, email, description):
    headers = register(client, email)
    job_id = email.split("@")[0]
    run_search(client, headers, monkeypatch, [make_job(job_id, description=description)])
    monkeypatch.setattr(main_module, "score_job_fit", lambda *_: FitScore(score=80, reason="Fits."))
    client.post("/api/jobs/score", headers=headers)
    asked = {}

    def fake_pack(**kwargs):
        asked.update(kwargs)
        return PackDraft(
            overview="o", fitSummary=PackFitSummary(matches=[], skillGaps=[]), whatToExpect=[],
            summary="s", skillsOrder=[], experience=[], projectIds=[], educationIds=[],
            coverLetter="Dear team,", emailSubject="Web Developer", emailBody="Hello,\n\nAda",
        )

    monkeypatch.setattr(main_module, "create_application_pack", fake_pack)
    response = client.post(
        f"/api/jobs/{job_id}/pack", headers=headers, json={"includeCoverLetter": True}
    )
    assert response.status_code == 200
    return asked, response.json()["pack"]


def test_pack_has_an_email_when_the_job_takes_one(client, monkeypatch):
    asked, pack = build_pack_for(
        client, monkeypatch, "withemail@example.com", "Send your CV to jobs@example.com."
    )
    assert asked["include_email"] is True
    assert pack["emailTo"] == "jobs@example.com"
    assert pack["emailSubject"] == "Web Developer"


def test_pack_has_no_email_when_the_job_gives_no_address(client, monkeypatch):
    asked, pack = build_pack_for(client, monkeypatch, "noemail@example.com", "Apply online.")
    assert asked["include_email"] is False
    assert pack["emailTo"] == pack["emailSubject"] == pack["emailBody"] == ""


def test_scoring_prompt_asks_whether_the_job_is_in_the_same_field():
    import inspect

    assert '"sameField"' in inspect.getsource(model_calls.score_job_fit)
