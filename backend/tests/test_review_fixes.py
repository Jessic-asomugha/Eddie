import asyncio
import inspect
import os
import secrets
import tempfile
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("JWT_SECRET", secrets.token_urlsafe(48))

from pypdf import PdfReader
from sqlalchemy import create_engine, inspect as sa_inspect, select, text

from backend.app import job_search as job_search_module
from backend.app import main as main_module
from backend.app import model_calls as model_module
from backend.app import pdfs as pdfs_module
from backend.app import rate_limit
from backend.app.cv_merge import merge_cv_extraction
from backend.app.database import Base, SessionLocal
from backend.app.grounding import check_pack_grounding
from backend.app.job_search import JobSearchError, SearchOutcome
from backend.app.migrate import alembic_config, run_migrations
from backend.app.model_calls import ModelCallError
from backend.app.models import ApplicationPackRecord, JobRecord, User
from backend.app.schemas import (
    ApplicationPack,
    CvProfileExtraction,
    Direction,
    EducationItem,
    ExperienceItem,
    FitScore,
    OnlinePresence,
    OtherLink,
    PackCvItem,
    PackCvSection,
    PackFitSummary,
    PackDraft,
    PackTailoredCv,
    ProfileBasics,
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
        json={"full_name": "Review Tester", "email": email, "password": "a-strong-password"},
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def update_preferences(client, headers, **changes):
    preferences = client.get("/api/preferences", headers=headers).json()
    preferences.update(
        {"rolesWanted": ["React Developer"], "preferredSources": ["Indeed"], **changes}
    )
    assert client.put("/api/preferences", headers=headers, json=preferences).status_code == 200


def update_profile(client, headers, **changes):
    profile = client.get("/api/profile", headers=headers).json()
    profile.update(changes)
    assert client.put("/api/profile", headers=headers, json=profile).status_code == 200
    return profile


def make_job(job_id, description="Build React interfaces.", **changes):
    return StoredJob(
        id=job_id,
        roleTitle="React Developer",
        company=f"Example Co {job_id}",
        location="Remote",
        source="Indeed",
        compensation="Salary not listed",
        foundAt="Recently",
        jobSummary=description[:80],
        applyUrl=f"https://example.com/{job_id}",
        description=description,
        **changes,
    )


def seed_jobs(client, headers, monkeypatch, jobs, scores):
    monkeypatch.setattr(
        main_module,
        "search_jsearch_jobs",
        lambda **_kwargs: SearchOutcome(jobs=jobs, requests_made=1),
    )
    assert client.post("/api/jobs/search", headers=headers).status_code == 200
    monkeypatch.setattr(
        main_module,
        "score_job_fit",
        lambda _profile, _preferences, job: FitScore(
            score=scores[job.id], reason=f"Reason for {job.id}."
        ),
    )
    assert client.post("/api/jobs/score", headers=headers).status_code == 200


def simple_draft(cover_letter="", **changes):
    fields = {
        "overview": "A grounded React role.",
        "fitSummary": PackFitSummary(matches=["React"], skillGaps=[]),
        "whatToExpect": ["A React interview"],
        "summary": "React developer.",
        "skillsOrder": [],
        "experience": [],
        "projectIds": [],
        "educationIds": [],
        "coverLetter": cover_letter,
    }
    return PackDraft(**{**fields, **changes})


def simple_pack(cover_letter=""):
    return ApplicationPack(
        overview="A grounded React role.",
        fitSummary=PackFitSummary(matches=["React"], skillGaps=[]),
        whatToExpect=["A React interview"],
        tailoredCv=PackTailoredCv(summary="React developer.", skillsOrder=[], sections=[]),
        coverLetter=cover_letter,
    )


def grounded_profile():
    profile = empty_profile("Ada Example", "ada@example.com")
    return profile.model_copy(
        update={
            "headline": "Frontend Engineer",
            "basics": ProfileBasics(
                bio="Builds React apps.",
                education=[
                    EducationItem(
                        id="edu-1",
                        institution="University of Lagos",
                        degree="B.Sc. Computer Science",
                        period="2019 – 2023",
                        details="",
                    )
                ],
                workExperience=[
                    ExperienceItem(
                        id="exp-1",
                        role="Frontend Engineer",
                        company="Acme",
                        period="2023 – Present",
                        highlights=["Cut page load time by 30%."],
                    )
                ],
                skills=["React", "TypeScript"],
            ),
        }
    )


# Item 1: CV upload must not block the event loop.

def test_parse_cv_is_sync_and_runs_off_the_event_loop(client, monkeypatch):
    assert not inspect.iscoroutinefunction(main_module.parse_cv)
    headers = register(client, "threadpool@example.com")
    seen = {}

    def fake_extract(_text):
        try:
            asyncio.get_running_loop()
            seen["on_loop"] = True
        except RuntimeError:
            seen["on_loop"] = False
        return CvProfileExtraction(
            fullName="",
            headline="",
            location="",
            basics=ProfileBasics(bio="", education=[], workExperience=[], skills=[]),
            onlinePresence=OnlinePresence(github="", portfolio="", otherLinks=[], projects=[]),
            direction=Direction(learning="", aspirations=""),
        )

    monkeypatch.setattr(main_module, "extract_pdf_text", lambda _bytes: "CV text")
    monkeypatch.setattr(main_module, "extract_cv_profile", fake_extract)
    response = client.post(
        "/api/cv/parse",
        headers=headers,
        files={"file": ("cv.pdf", b"%PDF-1.4 content", "application/pdf")},
    )
    assert response.status_code == 200
    assert seen["on_loop"] is False


def test_damaged_pdf_errors_are_friendly():
    with pytest.raises(main_module.HTTPException) as caught:
        main_module.extract_pdf_text(b"%PDF-1.4\n1 0 obj << /Type /Catalog >>\n%%EOF")
    assert caught.value.status_code == 422


# Item 2: CV merge keeps direction, links and non-empty fields.

def test_cv_merge_keeps_direction_links_and_existing_values():
    current = grounded_profile().model_copy(
        update={
            "location": "Lagos, Nigeria",
            "direction": Direction(learning="Rust", aspirations="Lead a frontend team"),
            "onlinePresence": OnlinePresence(
                github="https://github.com/ada",
                portfolio="https://ada.dev",
                otherLinks=[OtherLink(id="l1", label="Blog", url="https://blog.ada.dev")],
                projects=[],
            ),
        }
    )
    extraction = CvProfileExtraction(
        fullName="",
        headline="",
        location="",
        basics=ProfileBasics(
            bio="",
            education=[],
            workExperience=[
                ExperienceItem(
                    id="exp-1", role="Intern", company="Beta", period="2022", highlights=[]
                )
            ],
            skills=["react", "GraphQL"],
        ),
        onlinePresence=OnlinePresence(
            github="", portfolio="https://new.ada.dev", otherLinks=[], projects=[]
        ),
        direction=Direction(learning="", aspirations=""),
    )

    proposed, notes = merge_cv_extraction(current, extraction)

    assert proposed.direction == current.direction
    assert proposed.headline == "Frontend Engineer"
    assert proposed.location == "Lagos, Nigeria"
    assert proposed.onlinePresence.github == "https://github.com/ada"
    assert proposed.onlinePresence.portfolio == "https://new.ada.dev"
    assert proposed.onlinePresence.otherLinks == current.onlinePresence.otherLinks
    assert proposed.basics.bio == "Builds React apps."
    assert proposed.basics.skills == ["React", "TypeScript", "GraphQL"]
    roles = [item.role for item in proposed.basics.workExperience]
    assert roles == ["Frontend Engineer", "Intern"]
    assert len({item.id for item in proposed.basics.workExperience}) == 2
    assert any("portfolio link" in note for note in notes)
    assert any("GraphQL" in note for note in notes)
    assert not any("headline" in note for note in notes)


# Item 3: full descriptions are stored and sent to the models.

def test_jsearch_keeps_full_description_and_short_summary():
    description = "Build accessible React interfaces. " * 200
    job = job_search_module._to_stored_job(
        {
            "job_id": "long-1",
            "job_title": "React Developer",
            "employer_name": "Example",
            "job_publisher": "Indeed",
            "job_apply_link": "https://example.com/apply",
            "job_description": description,
        }
    )
    assert job.description == description.strip()
    assert len(job.jobSummary) <= job_search_module.SUMMARY_CHARS + 1
    assert "description" not in job.public().model_dump()


def test_model_prompts_use_full_description_with_a_cap():
    job = make_job("cap", description="x" * 50_000)
    prompt_job = model_module._job_for_prompt(job, 1_000)
    assert "x" * 1_000 in prompt_job
    assert "x" * 1_001 not in prompt_job
    assert "[Description shortened]" in prompt_job

    legacy = StoredJob.model_validate(
        {k: v for k, v in make_job("old").model_dump().items() if k != "description"}
    )
    assert legacy.full_description() == legacy.jobSummary


def test_scoring_receives_full_description_and_feed_hides_it(client, monkeypatch):
    headers = register(client, "fulltext@example.com")
    update_preferences(client, headers)
    long_text = "Own the React design system. " * 100
    seen = {}
    monkeypatch.setattr(
        main_module,
        "search_jsearch_jobs",
        lambda **_kwargs: SearchOutcome(jobs=[make_job("full-1", long_text)], requests_made=1),
    )
    client.post("/api/jobs/search", headers=headers)

    def fake_score(_profile, _preferences, job):
        seen["description"] = job.full_description()
        return FitScore(score=80, reason="Good.")

    monkeypatch.setattr(main_module, "score_job_fit", fake_score)
    feed = client.post("/api/jobs/score", headers=headers).json()
    assert seen["description"] == long_text.strip()
    assert "description" not in feed["applications"][0]


def test_legacy_job_records_without_description_still_score(client, monkeypatch):
    headers = register(client, "legacy@example.com")
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "legacy@example.com"))
        legacy = make_job("legacy-1").model_dump(exclude={"description", "sourceMatched"})
        db.add(JobRecord(user_id=user.id, external_id="legacy-1", data=legacy))
        db.commit()
    monkeypatch.setattr(
        main_module,
        "score_job_fit",
        lambda _p, _pr, job: FitScore(score=75, reason=job.full_description()[:40]),
    )
    response = client.post("/api/jobs/score", headers=headers)
    assert response.status_code == 200
    assert response.json()["applications"][0]["id"] == "legacy-1"


# Item 4: scoring runs in bounded batches.

def test_scoring_is_batched_and_reports_remaining(client, monkeypatch):
    headers = register(client, "batch@example.com")
    update_preferences(client, headers)
    jobs = [make_job(f"batch-{n}") for n in range(12)]
    monkeypatch.setattr(
        main_module,
        "search_jsearch_jobs",
        lambda **_kwargs: SearchOutcome(jobs=jobs, requests_made=1),
    )
    client.post("/api/jobs/search", headers=headers)
    calls = []

    def fake_score(_p, _pr, job):
        calls.append(job.id)
        return FitScore(score=80, reason="Good.")

    monkeypatch.setattr(main_module, "score_job_fit", fake_score)
    first = client.post("/api/jobs/score", headers=headers).json()
    assert first["scoredNow"] == main_module.SCORE_BATCH_SIZE == 10
    assert first["remainingToScore"] == 2
    second = client.post("/api/jobs/score", headers=headers).json()
    assert second["scoredNow"] == 2
    assert second["remainingToScore"] == 0
    assert len(calls) == 12 == len(set(calls))


def test_rate_limit_partway_keeps_scored_jobs(client, monkeypatch):
    headers = register(client, "partial@example.com")
    update_preferences(client, headers)
    jobs = [make_job(f"partial-{n}") for n in range(4)]
    monkeypatch.setattr(
        main_module,
        "search_jsearch_jobs",
        lambda **_kwargs: SearchOutcome(jobs=jobs, requests_made=1),
    )
    client.post("/api/jobs/search", headers=headers)
    calls = []

    def flaky_score(_p, _pr, job):
        calls.append(job.id)
        if len(calls) == 3:
            raise ModelCallError("Groq is temporarily busy.", status_code=429)
        return FitScore(score=80, reason="Good.")

    monkeypatch.setattr(main_module, "score_job_fit", flaky_score)
    response = client.post("/api/jobs/score", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["scoredNow"] == 2
    assert body["remainingToScore"] == 2
    assert "Groq is temporarily busy." in body["notice"]
    assert len(body["applications"]) == 2

    def always_busy(_p, _pr, _job):
        raise ModelCallError("Groq is temporarily busy.", status_code=429)

    monkeypatch.setattr(main_module, "score_job_fit", always_busy)
    failed = client.post("/api/jobs/score", headers=headers)
    assert failed.status_code == 429
    assert failed.json()["detail"] == "Groq is temporarily busy."


# Item 5: Second Look jobs can be tailored.

def test_second_look_job_can_be_tailored_and_moves_to_applications(client, monkeypatch):
    headers = register(client, "secondlook@example.com")
    update_preferences(client, headers)
    seed_jobs(client, headers, monkeypatch, [make_job("low-1")], {"low-1": 20})
    assert client.get("/api/jobs/feed", headers=headers).json()["secondLook"][0]["id"] == "low-1"

    monkeypatch.setattr(main_module, "create_application_pack", lambda **_kw: simple_draft())
    response = client.post("/api/jobs/low-1/pack", headers=headers, json={})
    assert response.status_code == 200

    feed = client.get("/api/jobs/feed", headers=headers).json()
    assert feed["secondLook"] == []
    moved = feed["applications"][0]
    assert moved["id"] == "low-1" and moved["passes"] is False and moved["packReady"] is True
    assert moved["cvPdfUrl"].endswith("/cv.pdf")


def test_unscored_job_cannot_be_tailored(client, monkeypatch):
    headers = register(client, "unscored@example.com")
    update_preferences(client, headers)
    monkeypatch.setattr(
        main_module,
        "search_jsearch_jobs",
        lambda **_kwargs: SearchOutcome(jobs=[make_job("raw-1")], requests_made=1),
    )
    client.post("/api/jobs/search", headers=headers)
    response = client.post("/api/jobs/raw-1/pack", headers=headers, json={})
    assert response.status_code == 409
    assert client.post("/api/jobs/missing/pack", headers=headers, json={}).status_code == 404


# Item 6: every JSearch request counts against the search limit.

class FakeJSearchResponse:
    def __init__(self, status_code=200, data=None, text=""):
        self.status_code = status_code
        self._data = data or []
        self.text = text

    def json(self):
        return {"status": "OK", "data": {"jobs": self._data, "cursor": None}}


def fake_jsearch_client(monkeypatch, responses, queries):
    class FakeClient:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def get(self, url, headers, params):
            queries.append(params)
            return responses.pop(0)

    monkeypatch.setenv("JSEARCH_API_KEY", "test-key")
    monkeypatch.setattr(job_search_module.httpx, "Client", FakeClient)


def jsearch_item(job_id, publisher="Indeed", link=None):
    return {
        "job_id": job_id,
        "job_title": "React Developer",
        "employer_name": f"Example {job_id}",
        "job_publisher": publisher,
        "job_apply_link": link or f"https://example.com/{job_id}",
        "job_description": "Build things.",
    }


def test_jsearch_counts_each_request_and_keeps_partial_results(monkeypatch):
    queries = []
    fake_jsearch_client(
        monkeypatch,
        [FakeJSearchResponse(data=[jsearch_item("a")]), FakeJSearchResponse(status_code=500)],
        queries,
    )
    outcome = job_search_module.search_jsearch_jobs(
        roles=["React Developer", "Frontend Engineer"],
        profile_location="Lagos",
        preferred_sources=["Indeed"],
    )
    assert outcome.requests_made == 2
    assert [job.id for job in outcome.jobs] == ["a"]
    assert "Frontend Engineer" in outcome.notice
    assert all(" from " not in params["query"] for params in queries)


def test_jsearch_first_failure_reports_requests_made(monkeypatch):
    fake_jsearch_client(monkeypatch, [FakeJSearchResponse(status_code=429)], [])
    with pytest.raises(JobSearchError) as caught:
        job_search_module.search_jsearch_jobs(
            roles=["React Developer", "Frontend Engineer"],
            profile_location="Lagos",
            preferred_sources=["Indeed"],
        )
    assert caught.value.requests_made == 1
    assert caught.value.status_code == 429


def test_search_usage_matches_outbound_requests(client, monkeypatch):
    headers = register(client, "usage@example.com")
    update_preferences(
        client,
        headers,
        rolesWanted=["React Developer", "Frontend Engineer"],
        searchLimit={"count": 5, "period": "hour"},
    )
    seen = {}

    def fake_search(**kwargs):
        seen.setdefault("max_requests", []).append(kwargs["max_requests"])
        return SearchOutcome(jobs=[], requests_made=kwargs["max_requests"])

    monkeypatch.setattr(main_module, "search_jsearch_jobs", fake_search)
    first = client.post("/api/jobs/search", headers=headers).json()
    assert first["searchesUsed"] == 4
    assert first["notice"] is None
    second = client.post("/api/jobs/search", headers=headers).json()
    assert second["searchesUsed"] == 5
    assert "1 of the 4 searches" in second["notice"]
    assert seen["max_requests"] == [4, 1]
    assert client.post("/api/jobs/search", headers=headers).status_code == 429


def test_failed_search_is_still_counted(client, monkeypatch):
    headers = register(client, "failedusage@example.com")
    update_preferences(client, headers, searchLimit={"count": 1, "period": "hour"})

    def failing_search(**_kwargs):
        raise JobSearchError("JSearch is busy.", status_code=429, requests_made=1)

    monkeypatch.setattr(main_module, "search_jsearch_jobs", failing_search)
    assert client.post("/api/jobs/search", headers=headers).status_code == 429
    limited = client.post("/api/jobs/search", headers=headers)
    assert "search limit" in limited.json()["detail"].lower()


# Item 7: source matching uses publisher or apply-link domain, with a fallback.

def test_source_matching_by_publisher_and_domain():
    match = job_search_module.matches_preferred_source
    assert match("LinkedIn", "https://x.com", ["LinkedIn Jobs"])
    assert match("Google Jobs", "https://www.jobberman.com/listing/1", ["Jobberman"])
    assert match("We Work Remotely", "https://x.com", ["We Work Remotely"])
    assert not match("Glassdoor", "https://glassdoor.com/1", ["Indeed"])
    assert not match("In", "https://x.com", ["Indeed"])


def test_unmatched_results_are_kept_and_flagged(monkeypatch):
    fake_jsearch_client(
        monkeypatch,
        [FakeJSearchResponse(data=[jsearch_item("g1", "Glassdoor"), jsearch_item("g2", "ZipRecruiter")])],
        [],
    )
    outcome = job_search_module.search_jsearch_jobs(
        roles=["React Developer"],
        profile_location="Remote",
        preferred_sources=["Jobberman"],
        max_requests=1,
    )
    assert [job.id for job in outcome.jobs] == ["g1", "g2"]
    assert all(job.sourceMatched is False for job in outcome.jobs)
    assert outcome.notice is None


def test_preferred_sources_never_remove_results(monkeypatch):
    items = [jsearch_item("i1")] + [jsearch_item(f"o{n}", "Glassdoor") for n in range(3)]
    fake_jsearch_client(monkeypatch, [FakeJSearchResponse(data=items)], [])
    outcome = job_search_module.search_jsearch_jobs(
        roles=["React Developer"], profile_location="Remote", preferred_sources=["Indeed"],
        max_requests=1,
    )
    assert [job.id for job in outcome.jobs] == ["i1", "o0", "o1", "o2"]
    assert outcome.notice is None


# Item 8: country lookup matches whole words only.

@pytest.mark.parametrize(
    ("location", "expected"),
    [
        ("Kyiv, Ukraine", "us"),
        ("Busan", "us"),
        ("London, UK", "gb"),
        ("Lagos", "ng"),
        ("Austin, USA", "us"),
        ("Toronto, Canada", "ca"),
    ],
)
def test_country_code_matches_whole_words(monkeypatch, location, expected):
    monkeypatch.delenv("JSEARCH_COUNTRY", raising=False)
    assert job_search_module._country_code(location) == expected


# Item 9: search reports how many results are new.

def test_search_reports_new_count(client, monkeypatch):
    headers = register(client, "newcount@example.com")
    update_preferences(client, headers)
    monkeypatch.setattr(
        main_module,
        "search_jsearch_jobs",
        lambda **_kwargs: SearchOutcome(jobs=[make_job("seen-1")], requests_made=1),
    )
    assert client.post("/api/jobs/search", headers=headers).json()["newCount"] == 1
    again = client.post("/api/jobs/search", headers=headers).json()
    assert again["newCount"] == 0
    assert len(again["jobs"]) == 1


# Item 10: a cover letter can be added later.

def test_cover_letter_can_be_added_after_first_pack(client, monkeypatch):
    headers = register(client, "laterletter@example.com")
    update_preferences(client, headers)
    seed_jobs(client, headers, monkeypatch, [make_job("letter-1")], {"letter-1": 85})
    pack_calls, letter_calls = [], []

    def fake_pack(**kwargs):
        pack_calls.append(kwargs)
        return simple_draft()

    def fake_letter(_profile, _job, pack):
        letter_calls.append(pack.overview)
        return "Dear team,\n\nI would like to apply."

    monkeypatch.setattr(main_module, "create_application_pack", fake_pack)
    monkeypatch.setattr(main_module, "create_cover_letter", fake_letter)

    first = client.post("/api/jobs/letter-1/pack", headers=headers, json={}).json()
    assert first["coverLetterPdfUrl"] is None
    assert client.get(
        "/api/jobs/letter-1/cover-letter.pdf", headers=headers
    ).status_code == 404

    added = client.post(
        "/api/jobs/letter-1/pack", headers=headers, json={"includeCoverLetter": True}
    ).json()
    assert len(pack_calls) == 1
    assert letter_calls == ["A grounded React role."]
    assert added["includeCoverLetter"] is True
    assert added["pack"]["coverLetter"].startswith("Dear team")
    pdf = client.get(added["coverLetterPdfUrl"], headers=headers)
    assert pdf.status_code == 200 and PdfReader(BytesIO(pdf.content)).pages


def test_empty_cover_letter_from_gemini_does_not_leave_dead_link(client, monkeypatch):
    headers = register(client, "emptyletter@example.com")
    update_preferences(client, headers)
    seed_jobs(client, headers, monkeypatch, [make_job("empty-1")], {"empty-1": 85})
    monkeypatch.setattr(main_module, "create_application_pack", lambda **_kw: simple_draft(""))
    body = client.post(
        "/api/jobs/empty-1/pack", headers=headers, json={"includeCoverLetter": True}
    ).json()
    assert body["coverLetterPdfUrl"] is None
    assert body["includeCoverLetter"] is False
    assert "cover letter" in body["notice"]


# Item 11: a double tap does not crash.

def test_concurrent_pack_insert_returns_existing_pack(client, monkeypatch):
    headers = register(client, "doubletap@example.com")
    update_preferences(client, headers)
    seed_jobs(client, headers, monkeypatch, [make_job("race-1")], {"race-1": 85})

    def racing_pack(**_kwargs):
        with SessionLocal() as other:
            user = other.scalar(select(User).where(User.email == "doubletap@example.com"))
            other.add(
                ApplicationPackRecord(
                    user_id=user.id,
                    job_id="race-1",
                    data=simple_pack().model_copy(update={"overview": "First tap"}).model_dump(),
                    include_cover_letter=False,
                    cv_pdf=b"%PDF-first",
                    generated_at=1,
                )
            )
            other.commit()
        return simple_draft()

    monkeypatch.setattr(main_module, "create_application_pack", racing_pack)
    response = client.post("/api/jobs/race-1/pack", headers=headers, json={})
    assert response.status_code == 200
    assert response.json()["pack"]["overview"] == "First tap"


# Item 12: generated packs are checked against the profile.

def test_grounding_drops_invented_skills_entries_and_metrics():
    profile = grounded_profile()
    pack = ApplicationPack(
        overview="Overview",
        fitSummary=PackFitSummary(matches=[], skillGaps=[]),
        whatToExpect=[],
        tailoredCv=PackTailoredCv(
            summary="Engineer with 12 years of experience.",
            skillsOrder=["TypeScript", "Kubernetes", "react"],
            sections=[
                PackCvSection(
                    heading="Experience",
                    items=[
                        PackCvItem(
                            title="Frontend Engineer",
                            subtitle="Acme · 2023 – Present",
                            bullets=["Cut page load time by 30%.", "Grew revenue by 200%."],
                        ),
                        PackCvItem(title="Staff Engineer", subtitle="Google", bullets=["Led."]),
                    ],
                ),
                PackCvSection(
                    heading="Invented",
                    items=[PackCvItem(title="Product Lead", subtitle="Meta", bullets=[])],
                ),
            ],
        ),
        coverLetter="See https://made-up.example.com for details.",
    )

    checked, notes = check_pack_grounding(pack, profile, "Job text")

    assert checked.tailoredCv.skillsOrder == ["TypeScript", "react"]
    assert [section.heading for section in checked.tailoredCv.sections] == ["Experience"]
    items = checked.tailoredCv.sections[0].items
    assert [item.title for item in items] == ["Frontend Engineer"]
    assert items[0].bullets == ["Cut page load time by 30%."]
    joined = " ".join(notes)
    assert "Kubernetes" in joined
    assert "Staff Engineer" in joined and "Product Lead" in joined
    assert "200" in joined
    assert "CV summary" in joined and "12" in joined
    assert "made-up.example.com" in joined


def test_pack_review_notes_are_saved_and_regenerate_replaces_pack(client, monkeypatch):
    headers = register(client, "regen@example.com")
    update_preferences(client, headers)
    update_profile(
        client,
        headers,
        basics={"bio": "", "education": [], "workExperience": [], "skills": ["React"]},
    )
    seed_jobs(client, headers, monkeypatch, [make_job("regen-1")], {"regen-1": 85})
    versions = iter(["First", "Second"])

    def fake_pack(**_kwargs):
        return simple_draft(overview=next(versions), skillsOrder=["React", "Kubernetes"])

    monkeypatch.setattr(main_module, "create_application_pack", fake_pack)
    first = client.post("/api/jobs/regen-1/pack", headers=headers, json={}).json()
    assert first["pack"]["overview"] == "First"
    assert first["pack"]["tailoredCv"]["skillsOrder"] == ["React"]
    assert any("Kubernetes" in note for note in first["reviewNotes"])

    same = client.post("/api/jobs/regen-1/pack", headers=headers, json={}).json()
    assert same["pack"]["overview"] == "First"

    regenerated = client.post(
        "/api/jobs/regen-1/pack", headers=headers, json={"regenerate": True}
    ).json()
    assert regenerated["pack"]["overview"] == "Second"
    feed = client.get("/api/jobs/feed", headers=headers).json()
    assert feed["applications"][0]["reviewNotes"] == regenerated["reviewNotes"]


# Item 13: the application limit caps pack generation.

def test_application_limit_caps_pack_generation(client, monkeypatch):
    headers = register(client, "applimit@example.com")
    update_preferences(client, headers, applicationLimit={"count": 1, "period": "day"})
    seed_jobs(
        client,
        headers,
        monkeypatch,
        [make_job("limit-1"), make_job("limit-2")],
        {"limit-1": 85, "limit-2": 85},
    )
    calls = []
    monkeypatch.setattr(
        main_module,
        "create_application_pack",
        lambda **_kw: calls.append(1) or simple_draft(),
    )
    assert client.post("/api/jobs/limit-1/pack", headers=headers, json={}).status_code == 200
    assert client.post("/api/jobs/limit-1/pack", headers=headers, json={}).status_code == 200
    blocked = client.post("/api/jobs/limit-2/pack", headers=headers, json={})
    assert blocked.status_code == 429
    assert "application limit is 1 pack per day" in blocked.json()["detail"]
    regenerate = client.post(
        "/api/jobs/limit-1/pack", headers=headers, json={"regenerate": True}
    )
    assert regenerate.status_code == 429
    assert len(calls) == 1


# Item 14: login and register are throttled.

def test_repeated_failed_logins_lock_the_email(client):
    register(client, "throttle@example.com")
    for _ in range(5):
        response = client.post(
            "/api/auth/login",
            json={"email": "throttle@example.com", "password": "wrong-password"},
        )
        assert response.status_code == 401
    locked = client.post(
        "/api/auth/login",
        json={"email": "throttle@example.com", "password": "a-strong-password"},
    )
    assert locked.status_code == 429
    assert "Too many sign-in attempts" in locked.json()["detail"]


def test_auth_requests_are_throttled_per_ip(client):
    limit = rate_limit.auth_ip_limiter.limit
    statuses = [
        client.post(
            "/api/auth/login",
            json={"email": f"nobody{n}@example.com", "password": "whatever"},
        ).status_code
        for n in range(limit + 1)
    ]
    assert statuses[:limit] == [401] * limit
    assert statuses[-1] == 429


# Item 15: PDFs embed a Unicode font. DejaVu Sans covers Latin, Greek,
# Cyrillic, Arabic and Hebrew; it does not cover Chinese, Japanese or Korean.

def test_pdfs_render_text_outside_latin_1():
    assert pdfs_module._fonts() == ("EddieSans", "EddieSans-Bold")
    profile = grounded_profile().model_copy(
        update={"fullName": "Zoë Ångström Олена Łukasz Αλέξης", "location": ""}
    )
    pdf = pdfs_module.create_cv_pdf(profile, make_job("font-1"), simple_pack())
    extracted = "".join(page.extract_text() for page in PdfReader(BytesIO(pdf)).pages)
    for word in ("Ångström", "Олена", "Łukasz", "Αλέξης"):
        assert word in extracted
    assert "· ada@example.com" not in extracted


# Found in review: real JSearch IDs contain "=" and "/".

def test_job_ids_with_slashes_and_padding_work_end_to_end(client, monkeypatch):
    headers = register(client, "jobids@example.com")
    update_preferences(client, headers)
    job_id = "aB/cD+eF=="
    seed_jobs(client, headers, monkeypatch, [make_job(job_id)], {job_id: 85})
    monkeypatch.setattr(
        main_module, "create_application_pack", lambda **_kw: simple_draft("Dear team,")
    )
    from urllib.parse import quote

    path = f"/api/jobs/{quote(job_id, safe='')}/pack"
    body = client.post(path, headers=headers, json={"includeCoverLetter": True}).json()
    assert body["jobId"] == job_id
    assert client.get(path, headers=headers).status_code == 200
    assert client.get(body["cvPdfUrl"], headers=headers).status_code == 200
    assert client.get(body["coverLetterPdfUrl"], headers=headers).status_code == 200
    feed = client.get("/api/jobs/feed", headers=headers).json()
    assert feed["applications"][0]["cvPdfUrl"] == body["cvPdfUrl"]


# Phase 6: migrations replace create_all.

def _temp_engine(directory):
    return create_engine(f"sqlite:///{Path(directory) / 'migrate.db'}")


def test_migrations_match_the_models():
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext

    with tempfile.TemporaryDirectory() as directory:
        engine = _temp_engine(directory)
        run_migrations(engine)
        with engine.connect() as connection:
            diffs = compare_metadata(MigrationContext.configure(connection), Base.metadata)
        engine.dispose()
    assert diffs == []


def test_migrations_upgrade_a_database_made_by_create_all():
    from alembic import command

    with tempfile.TemporaryDirectory() as directory:
        engine = _temp_engine(directory)
        with engine.begin() as connection:
            command.upgrade(alembic_config(connection), "0001_baseline")
            connection.execute(text("DROP TABLE alembic_version"))
            connection.execute(
                text("INSERT INTO users (id, email, full_name, password_hash) "
                     "VALUES ('u1', 'old@example.com', 'Old', 'x')")
            )

        run_migrations(engine)
        run_migrations(engine)

        inspector = sa_inspect(engine)
        assert "pack_usage" in inspector.get_table_names()
        columns = {c["name"] for c in inspector.get_columns("application_pack_records")}
        assert "review_notes" in columns
        with engine.connect() as connection:
            assert connection.execute(text("SELECT email FROM users")).scalar() == "old@example.com"
        engine.dispose()
