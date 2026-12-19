import logging
import os
import secrets
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("JWT_SECRET", secrets.token_urlsafe(48))

from google.genai.errors import APIError
from sqlalchemy import select

from backend.app import job_search as job_search_module
from backend.app import logging_setup
from backend.app import main as main_module
from backend.app import model_calls as model_module
from backend.app import rate_limit
from backend.app.database import SessionLocal
from backend.app.job_search import SearchOutcome
from backend.app.model_calls import ModelCallError
from backend.app.models import JobRecord, User, UserProfile
from backend.app.schemas import (
    EducationItem,
    ExperienceItem,
    FitScore,
    MasterProfile,
    PackDraft,
    PackExperiencePick,
    PackFitSummary,
    ProfileBasics,
    ProjectItem,
    StoredJob,
    empty_profile,
    split_period,
)
from backend.app.tailoring import build_pack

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


class ListHandler(logging.Handler):
    def __init__(self):
        super().__init__(level=logging.DEBUG)
        self.records: list[logging.LogRecord] = []

    def emit(self, record):
        self.records.append(record)

    @property
    def text(self) -> str:
        lines = []
        for record in self.records:
            lines.append(record.getMessage())
            if record.exc_info:
                lines.append(logging.Formatter().formatException(record.exc_info))
        return "\n".join(lines)


@pytest.fixture
def eddie_logs():
    handler = ListHandler()
    logger = logging.getLogger(logging_setup.LOGGER_NAME)
    logger.addHandler(handler)
    yield handler
    logger.removeHandler(handler)


def register(client, email):
    response = client.post(
        "/api/auth/register",
        json={"full_name": "Live Tester", "email": email, "password": "a-strong-password"},
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def rich_profile():
    profile = empty_profile("Jess Example", "jess@example.com")
    return profile.model_copy(
        update={
            "headline": "Founder and web developer",
            "basics": ProfileBasics(
                bio="Founded Build With Jess.",
                education=[
                    EducationItem(
                        id="edu-1",
                        institution="University of Lagos",
                        degree="B.Sc. Computer Science",
                        startDate="2016",
                        endDate="2020",
                        details="",
                    )
                ],
                workExperience=[
                    ExperienceItem(
                        id="exp-1",
                        role="Founder",
                        company="Build With Jess",
                        startDate="Jan 2022",
                        endDate="Present",
                        highlights=["Taught 40 students React.", "Shipped 6 client sites."],
                    ),
                    ExperienceItem(
                        id="exp-2",
                        role="Intern",
                        company="Acme",
                        startDate="2020",
                        endDate="2021",
                        highlights=["Fixed bugs."],
                    ),
                ],
                skills=["React", "TypeScript", "Python"],
            ),
            "onlinePresence": empty_profile("x", "x@example.com").onlinePresence.model_copy(
                update={
                    "projects": [
                        ProjectItem(
                            id="proj-1",
                            name="Eddie",
                            summary="A job search agent.",
                            url="https://eddie.example.com",
                            stack="React, FastAPI",
                            startDate="2026",
                        )
                    ]
                }
            ),
        }
    )


# Item 19: picks come from the profile, the summary is written fresh.

def test_build_pack_takes_entries_from_the_profile_in_the_picked_order():
    profile = rich_profile()
    draft = PackDraft(
        overview="A teaching-heavy frontend role.",
        fitSummary=PackFitSummary(matches=["Teaching React"], skillGaps=[]),
        whatToExpect=["A portfolio review"],
        summary="I build and teach React for a living, and I want to do it at scale.",
        skillsOrder=["typescript", "React", "Kubernetes"],
        sectionOrder=["projects", "experience", "education"],
        experience=[
            PackExperiencePick(id="exp-1", highlightIndexes=[1, 0, 9]),
            PackExperiencePick(id="exp-404"),
        ],
        projectIds=["proj-1"],
        educationIds=["edu-1"],
        coverLetter="",
    )

    pack, notes = build_pack(draft, profile)
    cv = pack.tailoredCv

    assert cv.summary == draft.summary
    assert cv.skillsOrder == ["TypeScript", "React"]
    assert [section.heading for section in cv.sections] == ["Projects", "Experience", "Education"]
    project, experience, education = (section.items for section in cv.sections)
    assert project[0].title == "Eddie"
    assert project[0].subtitle == "React, FastAPI · 2026"
    assert [item.title for item in experience] == ["Founder"]
    assert experience[0].subtitle == "Build With Jess · Jan 2022 – Present"
    assert experience[0].bullets == ["Shipped 6 client sites.", "Taught 40 students React."]
    assert education[0].subtitle == "University of Lagos · 2016 – 2020"
    joined = " ".join(notes)
    assert "Kubernetes" in joined
    assert "1 work entry" in joined


def test_build_pack_falls_back_to_all_skills_and_highlights():
    profile = rich_profile()
    draft = PackDraft(
        overview="o",
        fitSummary=PackFitSummary(matches=[], skillGaps=[]),
        whatToExpect=[],
        summary="s",
        skillsOrder=[],
        experience=[PackExperiencePick(id="exp-2")],
        projectIds=[],
        educationIds=[],
    )
    pack, _notes = build_pack(draft, profile)
    assert pack.tailoredCv.skillsOrder == ["React", "TypeScript", "Python"]
    assert pack.tailoredCv.sections[0].items[0].bullets == ["Fixed bugs."]


def test_pack_prompt_separates_picking_from_fresh_writing(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    captured = {}

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            captured["contents"] = contents
            return SimpleNamespace(
                text=PackDraft(
                    overview="o",
                    fitSummary=PackFitSummary(matches=[], skillGaps=[]),
                    whatToExpect=[],
                    summary="s",
                    skillsOrder=[],
                    experience=[],
                    projectIds=[],
                    educationIds=[],
                ).model_dump_json()
            )

    monkeypatch.setattr(
        model_module.genai, "Client", lambda **_kw: SimpleNamespace(models=FakeModels())
    )
    model_module.create_application_pack(
        rich_profile(),
        main_module.empty_preferences(),
        StoredJob(
            id="j", roleTitle="Frontend Engineer", company="Co", location="Remote",
            source="Indeed", compensation="", foundAt="", jobSummary="", applyUrl="https://x",
            description="Teach and build React.",
        ),
        fit_score=80,
        fit_reason="Good",
        include_cover_letter=True,
    )
    prompt = captured["contents"]
    assert "Do not copy or lightly reword the bio" in prompt
    assert "never exaggerate" in prompt
    assert "where they are headed" in prompt
    assert "Teach and build React." in prompt
    assert "jess@example.com" not in prompt


def test_generated_pack_uses_profile_titles_even_if_gemini_misbehaves(client, monkeypatch):
    headers = register(client, "picks@example.com")
    profile = client.get("/api/profile", headers=headers).json()
    profile.update(
        rich_profile().model_dump(mode="json", exclude={"email", "fullName"})
    )
    assert client.put("/api/profile", headers=headers, json=profile).status_code == 200
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences.update({"rolesWanted": ["Frontend"], "preferredSources": ["Indeed"]})
    client.put("/api/preferences", headers=headers, json=preferences)
    job = StoredJob(
        id="pick-1", roleTitle="Frontend", company="Co", location="Remote", source="Indeed",
        compensation="", foundAt="", jobSummary="", applyUrl="https://x",
    )
    monkeypatch.setattr(
        main_module, "search_jsearch_jobs",
        lambda **_kw: SearchOutcome(jobs=[job], requests_made=1),
    )
    client.post("/api/jobs/search", headers=headers)
    monkeypatch.setattr(
        main_module, "score_job_fit", lambda *_a: FitScore(score=90, reason="Good.")
    )
    client.post("/api/jobs/score", headers=headers)
    monkeypatch.setattr(
        main_module,
        "create_application_pack",
        lambda **_kw: PackDraft(
            overview="o",
            fitSummary=PackFitSummary(matches=[], skillGaps=[]),
            whatToExpect=[],
            summary="Fresh summary.",
            skillsOrder=["React"],
            experience=[PackExperiencePick(id="exp-1")],
            projectIds=["proj-1", "made-up"],
            educationIds=[],
        ),
    )
    body = client.post("/api/jobs/pick-1/pack", headers=headers, json={}).json()
    sections = body["pack"]["tailoredCv"]["sections"]
    assert [s["heading"] for s in sections] == ["Experience", "Projects"]
    assert sections[0]["items"][0]["title"] == "Founder"
    assert [item["title"] for item in sections[1]["items"]] == ["Eddie"]
    assert body["pack"]["tailoredCv"]["summary"] == "Fresh summary."


# F4 with item 19: separate dates, and older profiles keep loading.

@pytest.mark.parametrize(
    ("period", "expected"),
    [
        ("2019 – 2023", ("2019", "2023")),
        ("Mar 2021 - Present", ("Mar 2021", "Present")),
        ("2018 to 2020", ("2018", "2020")),
        ("2020", ("2020", "")),
        ("", ("", "")),
    ],
)
def test_split_period(period, expected):
    assert split_period(period) == expected


def test_legacy_profile_with_period_strings_still_loads(client):
    headers = register(client, "legacydates@example.com")
    legacy = client.get("/api/profile", headers=headers).json()
    legacy["basics"]["workExperience"] = [
        {"id": "e1", "role": "Dev", "company": "Co", "period": "2019 – 2023", "highlights": []}
    ]
    legacy["basics"]["education"] = [
        {"id": "d1", "institution": "Uni", "degree": "BSc", "period": "2015 – 2019", "details": ""}
    ]
    legacy["onlinePresence"]["projects"] = [
        {"id": "p1", "name": "Site", "summary": "", "url": "", "stack": ""}
    ]
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "legacydates@example.com"))
        db.get(UserProfile, user.id).data = legacy
        db.commit()

    loaded = client.get("/api/profile", headers=headers).json()
    role = loaded["basics"]["workExperience"][0]
    assert (role["startDate"], role["endDate"]) == ("2019", "2023")
    assert "period" not in role
    assert loaded["basics"]["education"][0]["startDate"] == "2015"
    assert loaded["onlinePresence"]["projects"][0]["startDate"] == ""
    assert client.put("/api/profile", headers=headers, json=loaded).status_code == 200
    assert client.get("/api/profile", headers=headers).json() == loaded


# Item 20: OpenWeb Ninja JSearch.

class FakeResponse:
    def __init__(self, status_code=200, body=None, text=""):
        self.status_code = status_code
        self._body = body
        self.text = text

    def json(self):
        return self._body


def install_fake_jsearch(monkeypatch, response, captured):
    class FakeClient:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def get(self, url, headers, params):
            captured.update(url=url, headers=headers, params=params)
            return response

    monkeypatch.setenv("JSEARCH_API_KEY", "ninja-key")
    monkeypatch.setattr(job_search_module.httpx, "Client", FakeClient)


def ninja_job(job_id, publisher, link, options=()):
    return {
        "job_id": job_id,
        "job_title": "React Developer",
        "employer_name": f"Co {job_id}",
        "job_publisher": publisher,
        "job_apply_link": link,
        "apply_options": [
            {"publisher": p, "apply_link": l, "is_direct": False} for p, l in options
        ],
        "job_description": "Build React.",
        "job_location": "Lagos",
        "job_country": "NG",
        "job_salary_string": "₦400k a month",
    }


def test_jsearch_uses_openwebninja_endpoint_and_key_header(monkeypatch):
    monkeypatch.delenv("JSEARCH_BASE_URL", raising=False)
    captured = {}
    body = {"status": "OK", "data": {"jobs": [ninja_job("a", "Indeed", "https://ng.indeed.com/1")], "cursor": None}}
    install_fake_jsearch(monkeypatch, FakeResponse(body=body), captured)
    outcome = job_search_module.search_jsearch_jobs(
        roles=["React Developer"], profile_location="Lagos, Nigeria", preferred_sources=["Indeed"]
    )
    assert captured["url"] == "https://api.openwebninja.com/jsearch/search-v2"
    assert captured["headers"] == {"x-api-key": "ninja-key"}
    assert captured["params"]["country"] == "ng"
    assert captured["params"]["date_posted"] == "month"
    assert "apply_options" in captured["params"]["fields"]
    job = outcome.jobs[0]
    assert job.location == "Lagos, NG"
    assert job.compensation == "₦400k a month"


def test_jsearch_base_url_is_configurable(monkeypatch):
    monkeypatch.setenv("JSEARCH_BASE_URL", "https://proxy.example.com/jsearch/")
    captured = {}
    install_fake_jsearch(
        monkeypatch, FakeResponse(body={"status": "OK", "data": {"jobs": []}}), captured
    )
    job_search_module.search_jsearch_jobs(
        roles=["Dev"], profile_location="Remote", preferred_sources=["Indeed"]
    )
    assert captured["url"] == "https://proxy.example.com/jsearch/search-v2"


def test_jsearch_still_reads_the_older_list_shape(monkeypatch):
    monkeypatch.delenv("JSEARCH_BASE_URL", raising=False)
    body = {"status": "OK", "data": [ninja_job("a", "Indeed", "https://indeed.com/1")]}
    install_fake_jsearch(monkeypatch, FakeResponse(body=body), {})
    outcome = job_search_module.search_jsearch_jobs(
        roles=["Dev"], profile_location="Remote", preferred_sources=["Indeed"]
    )
    assert [job.id for job in outcome.jobs] == ["a"]


@pytest.mark.parametrize("status_code", [401, 403])
def test_rejected_jsearch_key_names_the_key(monkeypatch, status_code, eddie_logs):
    install_fake_jsearch(
        monkeypatch, FakeResponse(status_code=status_code, text='{"message":"Invalid API key"}'), {}
    )
    with pytest.raises(job_search_module.JobSearchError) as caught:
        job_search_module.search_jsearch_jobs(
            roles=["Dev"], profile_location="Remote", preferred_sources=["Indeed"]
        )
    assert caught.value.status_code == 502
    assert "JSEARCH_API_KEY" in str(caught.value)
    assert f"HTTP {status_code}" in eddie_logs.text
    assert "Invalid API key" in eddie_logs.text
    assert "ninja-key" not in eddie_logs.text


def test_jsearch_quota_errors_are_rate_limits(monkeypatch):
    install_fake_jsearch(monkeypatch, FakeResponse(status_code=402, text="no credit"), {})
    with pytest.raises(job_search_module.JobSearchError) as caught:
        job_search_module.search_jsearch_jobs(
            roles=["Dev"], profile_location="Remote", preferred_sources=["Indeed"]
        )
    assert caught.value.status_code == 429


def test_preferred_source_found_in_apply_options_is_used(monkeypatch):
    monkeypatch.delenv("JSEARCH_BASE_URL", raising=False)
    body = {
        "status": "OK",
        "data": {
            "jobs": [
                ninja_job(
                    "multi",
                    "BeBee",
                    "https://bebee.com/ng/jobs/1",
                    options=[("BeBee", "https://bebee.com/ng/jobs/1"),
                             ("Jobberman", "https://www.jobberman.com/listings/1")],
                ),
                ninja_job("other", "Work9ja", "https://www.work9ja.com/jobs/2"),
            ]
        },
    }
    install_fake_jsearch(monkeypatch, FakeResponse(body=body), {})
    outcome = job_search_module.search_jsearch_jobs(
        roles=["Dev"], profile_location="Lagos", preferred_sources=["Jobberman"]
    )
    assert [job.id for job in outcome.jobs] == ["multi", "other"]
    assert [job.sourceMatched for job in outcome.jobs] == [True, False]
    assert outcome.jobs[1].source == "Work9ja"
    assert outcome.jobs[0].source == "Jobberman"
    assert outcome.jobs[0].applyUrl == "https://www.jobberman.com/listings/1"


def test_real_length_job_ids_round_trip(client, monkeypatch):
    headers = register(client, "longids@example.com")
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences.update({"rolesWanted": ["Dev"], "preferredSources": ["Indeed"]})
    client.put("/api/preferences", headers=headers, json=preferences)
    long_id = "ZWhHUDU0ZG5lbzdTTjhHVEFBQUFBQT09" * 13
    assert len(long_id) > 400
    job = StoredJob(
        id=long_id, roleTitle="Dev", company="Co", location="Remote", source="Indeed",
        compensation="", foundAt="", jobSummary="", applyUrl="https://x",
    )
    monkeypatch.setattr(
        main_module, "search_jsearch_jobs",
        lambda **_kw: SearchOutcome(jobs=[job], requests_made=1),
    )
    client.post("/api/jobs/search", headers=headers)
    with SessionLocal() as db:
        assert db.scalar(select(JobRecord).where(JobRecord.external_id == long_id)) is not None
    column = JobRecord.__table__.c.external_id
    assert getattr(column.type, "length", None) is None


# Item 21: Gemini errors are specific and the model is configurable.

def make_api_error(code, status, message):
    return APIError(code, {"error": {"code": code, "status": status, "message": message}})


def install_failing_gemini(monkeypatch, error):
    class FakeModels:
        def generate_content(self, **_kwargs):
            raise error

    monkeypatch.setenv("GEMINI_API_KEY", "secret-gemini-key")
    monkeypatch.setattr(
        model_module.genai, "Client", lambda **_kw: SimpleNamespace(models=FakeModels())
    )


def test_default_gemini_model_and_override(monkeypatch):
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    assert model_module.gemini_model() == "gemini-3.5-flash-lite"
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.5-flash")
    assert model_module.gemini_model() == "gemini-3.5-flash"


@pytest.mark.parametrize(
    ("code", "status", "expected_status", "expected_text"),
    [
        (404, "NOT_FOUND", 502, "GEMINI_MODEL"),
        (401, "UNAUTHENTICATED", 502, "GEMINI_API_KEY"),
        (403, "PERMISSION_DENIED", 502, "GEMINI_API_KEY"),
        (429, "RESOURCE_EXHAUSTED", 429, "usage limit"),
        (400, "INVALID_ARGUMENT", 502, "backend log"),
    ],
)
def test_gemini_errors_are_logged_and_explained(
    monkeypatch, eddie_logs, code, status, expected_status, expected_text
):
    install_failing_gemini(
        monkeypatch, make_api_error(code, status, f"provider says {status.lower()}")
    )
    with pytest.raises(ModelCallError) as caught:
        model_module.extract_cv_profile("Jane Doe, private CV text")
    assert caught.value.status_code == expected_status
    assert expected_text in str(caught.value)
    assert f"HTTP {code} {status}" in eddie_logs.text
    assert f"provider says {status.lower()}" in eddie_logs.text
    assert "secret-gemini-key" not in eddie_logs.text
    assert "private CV text" not in eddie_logs.text


# Item 22: logging.

def test_unhandled_errors_are_logged_with_traceback_and_hidden_from_users(
    client, monkeypatch, eddie_logs
):
    headers = register(client, "crash@example.com")
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences.update({"rolesWanted": ["Dev"], "preferredSources": ["Indeed"]})
    client.put("/api/preferences", headers=headers, json=preferences)

    def explode(**_kwargs):
        raise RuntimeError("database exploded at row 7")

    monkeypatch.setattr(main_module, "search_jsearch_jobs", explode)
    response = client.post("/api/jobs/search", headers=headers)
    assert response.status_code == 500
    assert response.json() == {"detail": "Something went wrong on Eddie’s side. Please try again."}
    assert "Unhandled error on POST /api/jobs/search" in eddie_logs.text
    assert "RuntimeError: database exploded at row 7" in eddie_logs.text


def test_http_errors_are_logged_with_route_and_user(client, monkeypatch, eddie_logs):
    headers = register(client, "httplog@example.com")
    user_id = client.get("/api/auth/me", headers=headers).json()["email"]
    assert user_id
    response = client.post("/api/jobs/search", headers=headers)
    assert response.status_code == 422
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "httplog@example.com"))
    assert f"HTTP 422 on POST /api/jobs/search (user {user.id})" in eddie_logs.text


def test_startup_reports_settings_by_name_only(monkeypatch, eddie_logs):
    monkeypatch.setenv("GEMINI_API_KEY", "very-secret-value")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    logging_setup.log_settings_report()
    text = eddie_logs.text
    assert "GEMINI_API_KEY" in text
    assert "Settings missing: GROQ_API_KEY" in text
    assert "very-secret-value" not in text
    assert os.environ["JWT_SECRET"] not in text


def test_provider_success_is_logged(monkeypatch, eddie_logs):
    monkeypatch.setenv("GROQ_API_KEY", "groq-secret")

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": '{"score": 70, "reason": "Fine."}'}}]}

    class FakeClient:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, *_args, **_kwargs):
            return FakeResponse()

    monkeypatch.setattr(model_module.httpx, "Client", FakeClient)
    model_module.score_job_fit(
        MasterProfile.model_validate(rich_profile().model_dump()),
        main_module.empty_preferences(),
        StoredJob(
            id="logjob", roleTitle="Dev", company="Co", location="Remote", source="Indeed",
            compensation="", foundAt="", jobSummary="", applyUrl="https://x",
        ),
    )
    assert "Groq scoring ok for job logjob: score 70" in eddie_logs.text
    assert "groq-secret" not in eddie_logs.text


def test_profile_links_are_recognised_by_the_grounding_check():
    from backend.app.grounding import check_pack_grounding

    profile = rich_profile()
    draft = PackDraft(
        overview="o",
        fitSummary=PackFitSummary(matches=[], skillGaps=[]),
        whatToExpect=[],
        summary="See https://eddie.example.com for the project.",
        skillsOrder=["React"],
        experience=[],
        projectIds=["proj-1"],
        educationIds=[],
        coverLetter="My project lives at https://eddie.example.com/.",
    )
    pack, _ = build_pack(draft, profile)
    checked, notes = check_pack_grounding(pack, profile, "")
    assert notes == []
    assert checked.tailoredCv.sections[0].items[0].bullets == [
        "A job search agent.",
        "https://eddie.example.com",
    ]
