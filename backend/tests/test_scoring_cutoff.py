import os
import secrets
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("JWT_SECRET", secrets.token_urlsafe(48))

from backend.app import main as main_module
from backend.app import model_calls as model_module
from backend.app import rate_limit
from backend.app.job_search import SearchOutcome
from backend.app.schemas import (
    FitScore,
    PackDraft,
    PackFitSummary,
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


def register(client, email):
    response = client.post(
        "/api/auth/register",
        json={"full_name": "Score Tester", "email": email, "password": "a-strong-password"},
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def make_job(job_id):
    return StoredJob(
        id=job_id, roleTitle="Web Developer", company=f"Co {job_id}", location="Lagos",
        source="Indeed", compensation="", foundAt="", jobSummary="Build sites.",
        applyUrl=f"https://example.com/{job_id}",
    )


def search_and_score(client, headers, monkeypatch, scores):
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences["rolesWanted"] = ["Web Developer"]
    client.put("/api/preferences", headers=headers, json=preferences)
    monkeypatch.setattr(
        main_module,
        "search_jsearch_jobs",
        lambda **_kw: SearchOutcome(jobs=[make_job(job_id) for job_id in scores], requests_made=1),
    )
    client.post("/api/jobs/search", headers=headers)
    monkeypatch.setattr(
        main_module,
        "score_job_fit",
        lambda _p, _pr, job: FitScore(score=scores[job.id], reason=f"Reason {job.id}."),
    )
    return client.post("/api/jobs/score", headers=headers).json()


def ids(jobs):
    return sorted(job["id"] for job in jobs)


def test_default_cutoff_is_40_and_the_borderline_job_passes(client, monkeypatch):
    monkeypatch.delenv("FIT_SCORE_PASS_THRESHOLD", raising=False)
    assert main_module.fit_pass_threshold() == 40
    headers = register(client, "borderline@example.com")
    feed = search_and_score(client, headers, monkeypatch, {"at-40": 40, "at-39": 39})
    assert ids(feed["applications"]) == ["at-40"]
    assert ids(feed["secondLook"]) == ["at-39"]


def test_cutoff_comes_from_the_setting(client, monkeypatch):
    monkeypatch.setenv("FIT_SCORE_PASS_THRESHOLD", "60")
    headers = register(client, "cutoff60@example.com")
    feed = search_and_score(client, headers, monkeypatch, {"s-60": 60, "s-59": 59})
    assert ids(feed["applications"]) == ["s-60"]
    assert ids(feed["secondLook"]) == ["s-59"]


@pytest.mark.parametrize(("raw", "expected"), [("55", 55), ("150", 100), ("abc", 40), ("", 40)])
def test_cutoff_setting_is_read_safely(monkeypatch, raw, expected):
    monkeypatch.setenv("FIT_SCORE_PASS_THRESHOLD", raw)
    assert main_module.fit_pass_threshold() == expected


def test_scoring_prompt_is_generous_and_reads_preferences(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "groq-key")
    sent = {}

    class Client:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, url, headers, json):
            sent.update(json)
            return SimpleNamespace(
                raise_for_status=lambda: None,
                json=lambda: {"choices": [{"message": {"content": '{"score": 60, "reason": "Fine."}'}}]},
            )

    monkeypatch.setattr(model_module.httpx, "Client", Client)
    model_module.score_job_fit(
        empty_profile("Score Tester", "score@example.com"), empty_preferences(), make_job("p")
    )
    prompt = sent["messages"][1]["content"]
    assert "conservative" not in prompt.lower()
    assert "75 to 100: strong match" in prompt
    assert "40 to 54: reasonable match" in prompt
    assert "must not push a relevant job below 40" in prompt
    assert "searchFilters" in prompt
    assert "do not add a level check" in prompt
    assert "Never lower the score, or mention it in the reason, because of" in prompt
    assert "Never invent" in prompt


def test_rescore_clears_jobs_without_a_pack_and_keeps_packed_ones(client, monkeypatch):
    monkeypatch.delenv("FIT_SCORE_PASS_THRESHOLD", raising=False)
    headers = register(client, "rescore@example.com")
    search_and_score(client, headers, monkeypatch, {"packed": 30, "plain-a": 30, "plain-b": 20})
    monkeypatch.setattr(
        main_module,
        "create_application_pack",
        lambda **_kw: PackDraft(
            overview="o", fitSummary=PackFitSummary(matches=[], skillGaps=[]), whatToExpect=[],
            summary="s", skillsOrder=[], experience=[], projectIds=[], educationIds=[],
        ),
    )
    assert client.post("/api/jobs/packed/pack", headers=headers, json={}).status_code == 200

    rescored = []

    def new_scorer(_p, _pr, job):
        rescored.append(job.id)
        return FitScore(score=65, reason="Good match under the new scale.")

    monkeypatch.setattr(main_module, "score_job_fit", new_scorer)
    feed = client.post("/api/jobs/rescore", headers=headers).json()

    assert sorted(rescored) == ["plain-a", "plain-b"]
    assert feed["scoredNow"] == 2 and feed["remainingToScore"] == 0
    by_id = {job["id"]: job for job in feed["applications"] + feed["secondLook"]}
    assert by_id["plain-a"]["fitScore"] == 65 and by_id["plain-a"]["passes"] is True
    assert by_id["packed"]["fitScore"] == 30
    assert by_id["packed"]["fitReason"] == "Reason packed."


def test_rescore_requires_sign_in(client):
    assert client.post("/api/jobs/rescore").status_code == 401
