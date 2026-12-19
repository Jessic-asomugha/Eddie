import os
import secrets
from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["JWT_SECRET"] = secrets.token_urlsafe(48)

from fastapi.testclient import TestClient
from pypdf import PdfReader

from backend.app import main as main_module
from backend.app import job_search as job_search_module
from backend.app import model_calls as model_module
from backend.app import rate_limit
from backend.app.job_search import SearchOutcome
from backend.app.model_calls import ModelCallError, extract_cv_profile
from backend.app.schemas import (
    CvProfileExtraction,
    Direction,
    ApplicationPack,
    FitScore,
    PackCvItem,
    PackCvSection,
    PackFitSummary,
    PackTailoredCv,
    PackDraft,
    PackExperiencePick,
    OnlinePresence,
    ProfileBasics,
    JobSearchResult,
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


def test_register_login_and_persist_private_workspace():
    with TestClient(app) as client:
        response = client.post(
            "/api/auth/register",
            json={
                "full_name": "Avery Example",
                "email": "AVERY@example.com",
                "password": "a-strong-password",
            },
        )
        assert response.status_code == 201
        token = response.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        workspace = client.get("/api/workspace", headers=headers)
        assert workspace.status_code == 200
        assert workspace.json()["profile"]["fullName"] == "Avery Example"
        assert workspace.json()["profile"]["email"] == "avery@example.com"
        assert workspace.json()["profile"]["basics"]["workExperience"] == []

        updated = workspace.json()
        updated["profile"]["basics"]["skills"] = ["React"]
        updated["preferences"]["preferredSources"] = ["Indeed"]
        saved = client.put("/api/workspace", headers=headers, json=updated)
        assert saved.status_code == 200

        restored = client.get("/api/workspace", headers=headers).json()
        assert restored["profile"]["basics"]["skills"] == ["React"]
        assert restored["preferences"]["preferredSources"] == ["Indeed"]

        login = client.post(
            "/api/auth/login",
            json={"email": "avery@example.com", "password": "a-strong-password"},
        )
        assert login.status_code == 200
        duplicate = client.post(
            "/api/auth/register",
            json={
                "full_name": "Avery Duplicate",
                "email": "avery@example.com",
                "password": "a-strong-password",
            },
        )
        assert duplicate.status_code == 409

        profile = client.get("/api/profile", headers=headers).json()
        profile["headline"] = "Product Designer"
        assert client.put("/api/profile", headers=headers, json=profile).status_code == 200
        assert client.get("/api/profile", headers=headers).json()["headline"] == "Product Designer"

        preferences = client.get("/api/preferences", headers=headers).json()
        preferences["rolesWanted"] = ["Product Designer"]
        assert (
            client.put("/api/preferences", headers=headers, json=preferences).status_code
            == 200
        )
        assert (
            client.get("/api/preferences", headers=headers).json()["rolesWanted"]
            == ["Product Designer"]
        )


def test_workspace_requires_auth_and_accounts_are_isolated():
    with TestClient(app) as client:
        assert client.get("/api/workspace").status_code == 401

        first = client.post(
            "/api/auth/register",
            json={
                "full_name": "First User",
                "email": "first@example.com",
                "password": "a-strong-password",
            },
        ).json()["access_token"]
        second = client.post(
            "/api/auth/register",
            json={
                "full_name": "Second User",
                "email": "second@example.com",
                "password": "another-password",
            },
        ).json()["access_token"]

        response = client.get(
            "/api/workspace", headers={"Authorization": f"Bearer {first}"}
        )
        assert response.status_code == 200
        assert response.json()["profile"]["email"] == "first@example.com"
        assert response.json()["profile"]["fullName"] == "First User"

        second_workspace = client.get(
            "/api/workspace", headers={"Authorization": f"Bearer {second}"}
        )
        assert second_workspace.status_code == 200
        assert second_workspace.json()["profile"]["fullName"] == "Second User"
        assert second_workspace.json()["profile"]["email"] == "second@example.com"

        bad_login = client.post(
            "/api/auth/login",
            json={"email": "first@example.com", "password": "incorrect-password"},
        )
        assert bad_login.status_code == 401


def test_cv_parse_requires_auth_and_returns_review_draft(monkeypatch):
    with TestClient(app) as client:
        token = client.post(
            "/api/auth/register",
            json={
                "full_name": "CV Example",
                "email": "cv@example.com",
                "password": "a-strong-password",
            },
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        assert (
            client.post(
                "/api/cv/parse",
                files={"file": ("cv.pdf", b"%PDF", "application/pdf")},
            ).status_code
            == 401
        )

        monkeypatch.setattr(main_module, "extract_pdf_text", lambda _: "CV text")
        monkeypatch.setattr(
            main_module,
            "extract_cv_profile",
            lambda _: CvProfileExtraction(
                fullName="CV Example",
                headline="Frontend Engineer",
                location="Lagos",
                basics=ProfileBasics(
                    bio="Built accessible React interfaces.",
                    education=[],
                    workExperience=[],
                    skills=["React", "TypeScript"],
                ),
                onlinePresence=OnlinePresence(
                    github="https://github.com/cv-example",
                    portfolio="",
                    otherLinks=[],
                    projects=[],
                ),
                direction=Direction(learning="", aspirations=""),
            ),
        )

        response = client.post(
            "/api/cv/parse",
            headers=headers,
            files={"file": ("cv.pdf", b"%PDF", "application/pdf")},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["proposedProfile"]["email"] == "cv@example.com"
        assert body["proposedProfile"]["fullName"] == "CV Example"
        assert body["proposedProfile"]["basics"]["skills"] == [
            "React",
            "TypeScript",
        ]
        assert body["proposedProfile"]["personal"]["stories"] == []
        assert body["detectedItemsCount"] == 2

        invalid_type = client.post(
            "/api/cv/parse",
            headers=headers,
            files={"file": ("cv.txt", b"plain text", "text/plain")},
        )
        assert invalid_type.status_code == 415


def test_cv_model_requires_configuration(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(ModelCallError) as caught:
        extract_cv_profile("CV text")
    assert caught.value.status_code == 503


def test_cv_model_uses_structured_gemini_response(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")

    captured = {}

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            captured["model"] = model
            captured["contents"] = contents
            captured["config"] = config
            return SimpleNamespace(
                text="""{
                  "fullName": "Avery",
                  "headline": "Engineer",
                  "location": "Remote",
                  "basics": {
                    "bio": "Built web apps.",
                    "education": [],
                    "workExperience": [],
                    "skills": ["React"]
                  },
                  "onlinePresence": {
                    "github": "",
                    "portfolio": "",
                    "otherLinks": [],
                    "projects": []
                  },
                  "direction": {
                    "learning": "",
                    "aspirations": ""
                  }
                }"""
            )

    class FakeClient:
        models = FakeModels()

    def fake_client(*, api_key, http_options):
        assert api_key == "test-gemini-key"
        assert http_options.retry_options.attempts == 1
        return FakeClient()

    monkeypatch.setattr(model_module.genai, "Client", fake_client)
    extraction = model_module.extract_cv_profile("CV text")

    assert extraction.fullName == "Avery"
    assert extraction.basics.skills == ["React"]
    assert captured["config"].response_mime_type == "application/json"
    assert captured["config"].response_json_schema == CvProfileExtraction.model_json_schema()
    assert captured["config"].response_schema is None


def test_invalid_pdf_returns_friendly_error():
    with pytest.raises(HTTPException) as caught:
        main_module.extract_pdf_text(b"not a pdf")
    assert caught.value.status_code == 422


def test_live_search_returns_shortlist_and_enforces_stored_limit(monkeypatch):
    with TestClient(app) as client:
        token = client.post(
            "/api/auth/register",
            json={
                "full_name": "Search Example",
                "email": "search@example.com",
                "password": "a-strong-password",
            },
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        preferences = client.get("/api/preferences", headers=headers).json()
        preferences["rolesWanted"] = ["React Developer"]
        preferences["preferredSources"] = ["Indeed"]
        preferences["searchLimit"] = {"count": 1, "period": "hour"}
        assert client.put(
            "/api/preferences", headers=headers, json=preferences
        ).status_code == 200

        provider_calls = {"count": 0}

        def fake_search(**_kwargs):
            provider_calls["count"] += 1
            return SearchOutcome(requests_made=1, jobs=[
                StoredJob(
                    id="job-1",
                    roleTitle="React Developer",
                    company="Example Co",
                    location="Remote",
                    source="Indeed",
                    compensation="Salary not listed",
                    foundAt="Recently",
                    jobSummary="Build React interfaces.",
                    applyUrl="https://example.com/job-1",
                )
            ])

        monkeypatch.setattr(main_module, "search_jsearch_jobs", fake_search)
        first = client.post("/api/jobs/search", headers=headers)
        assert first.status_code == 200
        assert first.json()["jobs"][0]["id"] == "job-1"
        assert first.json()["searchesUsed"] == 1
        assert first.json()["searchesLimit"] == 1

        second = client.post("/api/jobs/search", headers=headers)
        assert second.status_code == 429
        assert "search limit" in second.json()["detail"].lower()
        assert provider_calls["count"] == 1


def test_jsearch_marks_preferred_sources_without_removing_others(monkeypatch):
    monkeypatch.setenv("JSEARCH_API_KEY", "test-jsearch-key")

    class FakeResponse:
        status_code = 200
        text = ""

        def json(self):
            return {
                "status": "OK",
                "data": {"cursor": None, "jobs": [
                    {
                        "job_id": "indeed-1",
                        "job_title": "React Developer",
                        "employer_name": "Indeed Co",
                        "job_publisher": "Indeed",
                        "job_apply_link": "https://example.com/indeed",
                        "job_description": "Build React interfaces.",
                    },
                    {
                        "job_id": "jobberman-1",
                        "job_title": "React Developer",
                        "employer_name": "Jobberman Co",
                        "job_publisher": "Jobberman",
                        "job_apply_link": "https://example.com/jobberman",
                        "job_description": "Build React interfaces.",
                    },
                ]},
            }

    class FakeClient:
        def __init__(self, timeout):
            assert timeout == 20.0

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def get(self, url, headers, params):
            assert url == "https://api.openwebninja.com/jsearch/search-v2"
            assert headers == {"x-api-key": "test-jsearch-key"}
            assert params["query"].startswith("React Developer")
            assert params["country"] == "ng"
            return FakeResponse()

    monkeypatch.delenv("JSEARCH_BASE_URL", raising=False)
    monkeypatch.setattr(job_search_module.httpx, "Client", FakeClient)
    outcome = job_search_module.search_jsearch_jobs(
        roles=["React Developer"],
        profile_location="Lagos, Nigeria",
        preferred_sources=["Indeed"],
        max_requests=1,
    )
    jobs = outcome.jobs

    assert outcome.requests_made == 1
    assert [job.id for job in jobs] == ["indeed-1", "jobberman-1"]
    assert [job.sourceMatched for job in jobs] == [True, False]
    assert jobs[0].source == "Indeed"


def test_fit_scoring_splits_feed_and_never_rescores(monkeypatch):
    with TestClient(app) as client:
        token = client.post(
            "/api/auth/register",
            json={
                "full_name": "Fit Example",
                "email": "fit@example.com",
                "password": "a-strong-password",
            },
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        preferences = client.get("/api/preferences", headers=headers).json()
        preferences["rolesWanted"] = ["React Developer"]
        preferences["preferredSources"] = ["Indeed"]
        assert client.put(
            "/api/preferences", headers=headers, json=preferences
        ).status_code == 200

        monkeypatch.setattr(
            main_module,
            "search_jsearch_jobs",
            lambda **_kwargs: SearchOutcome(requests_made=1, jobs=[
                StoredJob(
                    id="pass-job",
                    roleTitle="React Developer",
                    company="Pass Co",
                    location="Remote",
                    source="Indeed",
                    compensation="Salary not listed",
                    foundAt="Recently",
                    jobSummary="Build React interfaces.",
                    applyUrl="https://example.com/pass",
                ),
                StoredJob(
                    id="hold-job",
                    roleTitle="React Developer",
                    company="Hold Co",
                    location="Remote",
                    source="Indeed",
                    compensation="Salary not listed",
                    foundAt="Recently",
                    jobSummary="Maintain legacy systems.",
                    applyUrl="https://example.com/hold",
                ),
            ]),
        )
        assert client.post("/api/jobs/search", headers=headers).status_code == 200

        calls = []

        def fake_score(_profile, _preferences, job):
            calls.append(job.id)
            return FitScore(
                score=82 if job.id == "pass-job" else 25,
                reason="Strong React overlap."
                if job.id == "pass-job"
                else "Mainly legacy maintenance.",
            )

        monkeypatch.setattr(main_module, "score_job_fit", fake_score)
        scored = client.post("/api/jobs/score", headers=headers)
        assert scored.status_code == 200
        body = scored.json()
        assert [job["id"] for job in body["applications"]] == ["pass-job"]
        assert [job["id"] for job in body["secondLook"]] == ["hold-job"]
        assert body["applications"][0]["fitScore"] == 82
        assert body["secondLook"][0]["fitReason"] == "Mainly legacy maintenance."
        assert calls == ["pass-job", "hold-job"]

        second_score = client.post("/api/jobs/score", headers=headers)
        assert second_score.status_code == 200
        assert calls == ["pass-job", "hold-job"]
        assert body["scoredNow"] == 2
        assert second_score.json()["scoredNow"] == 0
        feed = client.get("/api/jobs/feed", headers=headers).json()
        assert feed["applications"] == body["applications"]
        assert feed["secondLook"] == body["secondLook"]
        assert feed["remainingToScore"] == 0


def test_groq_model_returns_one_structured_score(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")
    captured = {}

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": '{"score": 76, "reason": "Strong React overlap."}'
                        }
                    }
                ]
            }

    class FakeClient:
        def __init__(self, timeout):
            assert timeout == 20.0

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, url, headers, json):
            captured["url"] = url
            captured["headers"] = headers
            captured["json"] = json
            return FakeResponse()

    monkeypatch.setattr(model_module.httpx, "Client", FakeClient)
    result = model_module.score_job_fit(
        empty_profile("Test User", "test@example.com"),
        empty_preferences(),
        StoredJob(
            id="groq-job",
            roleTitle="React Developer",
            company="Example Co",
            location="Remote",
            source="Indeed",
            compensation="Salary not listed",
            foundAt="Recently",
            jobSummary="Build React interfaces.",
            applyUrl="https://example.com/job",
        ),
    )

    assert result.score == 76
    assert result.reason == "Strong React overlap."
    assert captured["url"].endswith("/chat/completions")
    assert captured["json"]["response_format"] == {"type": "json_object"}
    assert captured["json"]["messages"][0]["role"] == "system"


def test_application_pack_is_generated_once_and_saved(monkeypatch):
    with TestClient(app) as client:
        token = client.post(
            "/api/auth/register",
            json={
                "full_name": "Pack Example",
                "email": "pack@example.com",
                "password": "a-strong-password",
            },
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        preferences = client.get("/api/preferences", headers=headers).json()
        preferences["rolesWanted"] = ["React Developer"]
        preferences["preferredSources"] = ["Indeed"]
        assert client.put(
            "/api/preferences", headers=headers, json=preferences
        ).status_code == 200

        monkeypatch.setattr(
            main_module,
            "search_jsearch_jobs",
            lambda **_kwargs: SearchOutcome(requests_made=1, jobs=[
                StoredJob(
                    id="pack-job",
                    roleTitle="React Developer",
                    company="Example Co",
                    location="Remote",
                    source="Indeed",
                    compensation="Salary not listed",
                    foundAt="Recently",
                    jobSummary="Build React interfaces.",
                    applyUrl="https://example.com/pack-job",
                )
            ]),
        )
        assert client.post("/api/jobs/search", headers=headers).status_code == 200
        monkeypatch.setattr(
            main_module,
            "score_job_fit",
            lambda *_args: FitScore(
                score=82,
                reason="Strong React overlap.",
            ),
        )
        assert client.post("/api/jobs/score", headers=headers).status_code == 200

        pack = PackDraft(
            overview="A grounded React role.",
            fitSummary=PackFitSummary(
                matches=["React experience"],
                skillGaps=["No listed cloud experience"],
            ),
            whatToExpect=["A React interview"],
            summary="React developer applying for this role.",
            skillsOrder=["React", "TypeScript"],
            experience=[],
            projectIds=[],
            educationIds=[],
            coverLetter="Dear Example Co team,\n\nI would be glad to apply.",
        )
        calls = {"count": 0}

        def fake_pack(*_args, **_kwargs):
            calls["count"] += 1
            return pack

        monkeypatch.setattr(main_module, "create_application_pack", fake_pack)
        generated = client.post(
            "/api/jobs/pack-job/pack",
            headers=headers,
            json={"includeCoverLetter": True},
        )
        assert generated.status_code == 200
        body = generated.json()
        assert body["pack"]["overview"] == "A grounded React role."
        assert body["includeCoverLetter"] is True
        assert body["cvPdfUrl"].endswith("/cv.pdf")
        assert body["coverLetterPdfUrl"].endswith("/cover-letter.pdf")
        assert calls["count"] == 1

        existing = client.post(
            "/api/jobs/pack-job/pack",
            headers=headers,
            json={"includeCoverLetter": False},
        )
        assert existing.status_code == 200
        assert existing.json()["includeCoverLetter"] is True
        assert calls["count"] == 1

        cv_response = client.get(
            "/api/jobs/pack-job/cv.pdf",
            headers=headers,
        )
        assert cv_response.status_code == 200
        assert cv_response.headers["content-type"].startswith("application/pdf")
        assert PdfReader(BytesIO(cv_response.content)).pages

        cover_response = client.get(
            "/api/jobs/pack-job/cover-letter.pdf",
            headers=headers,
        )
        assert cover_response.status_code == 200
        assert PdfReader(BytesIO(cover_response.content)).pages

        edited = body["pack"]
        edited["overview"] = "An edited overview."
        saved = client.put(
            "/api/jobs/pack-job/pack",
            headers=headers,
            json=edited,
        )
        assert saved.status_code == 200
        assert saved.json()["pack"]["overview"] == "An edited overview."
        assert client.get(
            "/api/jobs/pack-job/pack",
            headers=headers,
        ).json()["pack"]["overview"] == "An edited overview."


def test_gemini_application_pack_uses_structured_response(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    captured = {}

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            captured["model"] = model
            captured["contents"] = contents
            captured["config"] = config
            return SimpleNamespace(
                text="""{
                  "overview": "A grounded React role.",
                  "fitSummary": {
                    "matches": ["React experience"],
                    "skillGaps": []
                  },
                  "whatToExpect": ["A React interview"],
                  "summary": "React developer.",
                  "skillsOrder": ["React"],
                  "experience": [{"id": "exp-1", "highlightIndexes": [1, 0]}],
                  "projectIds": [],
                  "educationIds": [],
                  "coverLetter": "Dear team,"
                }"""
            )

    class FakeClient:
        models = FakeModels()

    def fake_client(*, api_key, http_options):
        assert api_key == "test-gemini-key"
        assert http_options.retry_options.attempts == 1
        return FakeClient()

    monkeypatch.setattr(model_module.genai, "Client", fake_client)
    result = model_module.create_application_pack(
        empty_profile("Test User", "test@example.com"),
        empty_preferences(),
        StoredJob(
            id="gemini-pack",
            roleTitle="React Developer",
            company="Example Co",
            location="Remote",
            source="Indeed",
            compensation="Salary not listed",
            foundAt="Recently",
            jobSummary="Build React interfaces.",
            applyUrl="https://example.com/job",
        ),
        fit_score=82,
        fit_reason="Strong React overlap.",
        include_cover_letter=True,
    )

    assert isinstance(result, PackDraft)
    assert result.overview == "A grounded React role."
    assert result.coverLetter == "Dear team,"
    assert result.experience == [PackExperiencePick(id="exp-1", highlightIndexes=[1, 0])]
    assert captured["config"].response_mime_type == "application/json"
    assert captured["config"].response_json_schema == PackDraft.model_json_schema()
    assert "PICK AND ORDER" in captured["contents"]
    assert "WRITE FRESH" in captured["contents"]
