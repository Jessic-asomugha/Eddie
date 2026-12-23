"""Item 26: the context.md brief for the user's personal site."""

import os
import secrets

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("JWT_SECRET", secrets.token_urlsafe(48))

from backend.app import main as main_module
from backend.app import model_calls, rate_limit
from backend.app.model_calls import ModelCallError
from backend.app.portfolio import build_context, hide_personal_details
from backend.app.schemas import MasterProfile, PortfolioAnswers, PortfolioDraft, PortfolioPage

ANSWERS = {
    "audience": "both", "vibe": "Calm and editorial", "projectIds": ["p2", "p1"],
    "colors": "Deep teal", "fonts": "", "referenceSites": "", "leaveOut": "",
}


@pytest.fixture(autouse=True)
def reset_auth_throttles():
    rate_limit.reset_all()
    yield


@pytest.fixture
def client():
    with TestClient(main_module.app) as test_client:
        yield test_client


def make_profile(**changes):
    data = {
        "fullName": "Ada Example", "headline": "Developer", "location": "Abuja",
        "email": "ada@example.com", "avatarUrl": "",
        "basics": {
            "bio": "I'm Ada. Call +234 803 123 4567 or write to ada@example.com.",
            "education": [{"id": "e1", "institution": "Uni", "degree": "BSc Physics"}],
            "workExperience": [
                {"id": "w1", "role": "Developer", "company": "Acme", "startDate": "2019",
                 "endDate": "2023", "highlights": ["Built 3 sites"]},
                {"id": "w2", "role": "Cashier", "company": "Shop"},
            ],
            "skills": ["React", "Excel"],
        },
        "onlinePresence": {
            "github": "https://github.com/ada", "portfolio": "https://ada.dev",
            "otherLinks": [{"id": "l1", "label": "LinkedIn", "url": "https://linkedin.com/in/ada"}],
            "projects": [
                {"id": "p1", "name": "Build With Ada", "summary": "Lessons.",
                 "url": "https://github.com/ada/lessons"},
                {"id": "p2", "name": "Tracker", "url": "https://tracker.example.com"},
                {"id": "p3", "name": "Old Thing"},
            ],
        },
        "direction": {"learning": "", "aspirations": ""},
        "personal": {"stories": [], "writingVoice": ""},
    }
    return MasterProfile.model_validate({**data, **changes})


def make_draft(**changes):
    fields = {
        "purpose": "Show the work.", "designDirection": ["Lots of space"],
        "pages": [PortfolioPage(name="Home", sections=["Intro", "Contact"])],
        "about": "I'm Ada and I build sites.",
    }
    return PortfolioDraft(**{**fields, **changes})


def register(client, email, with_profile=True):
    token = client.post(
        "/api/auth/register",
        json={"full_name": "Ada Example", "email": email, "password": "a-strong-password"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    if with_profile:
        profile = make_profile(email=email).model_dump(mode="json")
        assert client.put("/api/profile", headers=headers, json=profile).status_code == 200
    return headers


def count_drafts(monkeypatch):
    calls = []

    def fake_draft(_profile, answers):
        calls.append(answers)
        return make_draft(purpose=f"Draft {'one' if len(calls) == 1 else 'two'}.")

    monkeypatch.setattr(main_module, "create_portfolio_draft", fake_draft)
    return calls


def test_file_has_placeholders_and_no_personal_details():
    content, _ = build_context(make_profile(), PortfolioAnswers(**ANSWERS), make_draft())
    for placeholder in (
        "[FULL_NAME]", "[EMAIL]", "[PHONE]", "[ADDRESS]", "[PROFILE_PHOTO]",
        "[GITHUB_URL]", "[PORTFOLIO_URL]", "[LINKEDIN_URL]",
    ):
        assert placeholder in content
    for private in ("Ada Example", "ada@example.com", "Abuja", "ada.dev", "linkedin.com", "I'm Ada"):
        assert private not in content


def test_hiding_keeps_dates_project_names_and_project_links():
    profile = make_profile()
    kept = "Build With Ada, 2019-2023, 2019 - 2023, https://github.com/ada/lessons"
    assert hide_personal_details(kept, profile) == kept
    assert hide_personal_details("See https://www.github.com/ada/.", profile) == "See [GITHUB_URL]."
    assert hide_personal_details("ada example, +234 803 123 4567", profile) == "[FULL_NAME], [PHONE]"


def test_facts_come_from_the_profile_and_projects_from_the_picks():
    content, notes = build_context(make_profile(), PortfolioAnswers(**ANSWERS), make_draft())
    assert "Acme · 2019 – 2023" in content and "- Built 3 sites" in content
    assert content.index("### Tracker") < content.index("### Build With Ada")
    assert "Live link: https://github.com/ada/lessons" in content
    assert "Old Thing" not in content
    assert "Never invent" in content
    assert notes == []


def test_leave_out_is_followed_only_when_asked():
    draft = make_draft(leftOutSections=["education"], leftOutIds=["w2"], leftOutSkills=["excel"])
    asked = PortfolioAnswers(**{**ANSWERS, "leaveOut": "School, the shop job and Excel"})
    content, notes = build_context(make_profile(), asked, draft)
    for gone in ("BSc Physics", "Cashier", "Excel"):
        assert gone not in content
    assert "Cashier" in notes[0] and "Excel" in notes[0]

    content, notes = build_context(make_profile(), PortfolioAnswers(**ANSWERS), draft)
    assert "BSc Physics" in content and "Cashier" in content and notes == []


def test_invented_numbers_are_flagged():
    draft = make_draft(about="I helped 500 clients.")
    _, notes = build_context(make_profile(), PortfolioAnswers(**ANSWERS), draft)
    assert "500" in notes[0]


def test_prompt_hides_personal_details(monkeypatch):
    seen = {}

    def fake_call(prompt, schema, **_kwargs):
        seen.update(prompt=prompt, schema=schema)
        return make_draft()

    monkeypatch.setattr(model_calls, "_call_gemini", fake_call)
    model_calls.create_portfolio_draft(make_profile(), PortfolioAnswers(**ANSWERS))
    assert seen["schema"] is PortfolioDraft
    assert "Never invent" in seen["prompt"] and "Calm and editorial" in seen["prompt"]
    for private in ("Ada Example", "ada@example.com", "803 123", "Abuja", "linkedin.com"):
        assert private not in seen["prompt"]


def test_answers_are_saved_per_user_and_checked(client):
    headers = register(client, "answers@example.com")
    assert client.get("/api/portfolio").status_code == 401
    assert client.get("/api/portfolio", headers=headers).json()["answers"] is None
    assert client.put("/api/portfolio/answers", headers=headers, json=ANSWERS).status_code == 200
    assert client.get("/api/portfolio", headers=headers).json()["answers"] == ANSWERS
    other = register(client, "otheranswers@example.com")
    assert client.get("/api/portfolio", headers=other).json()["answers"] is None
    for bad in ({"vibe": "  "}, {"projectIds": ["1", "2", "3", "4"]}, {"audience": "everyone"}):
        response = client.put("/api/portfolio/answers", headers=headers, json={**ANSWERS, **bad})
        assert response.status_code == 422


def test_file_is_made_once_until_regenerate(client, monkeypatch):
    headers = register(client, "once@example.com")
    calls = count_drafts(monkeypatch)
    url = "/api/portfolio/context"
    assert client.post(url, headers=headers, json={}).status_code == 409
    client.put("/api/portfolio/answers", headers=headers, json=ANSWERS)

    first = client.post(url, headers=headers, json={}).json()
    assert "Draft one." in first["content"] and first["generatedAt"]
    assert client.post(url, headers=headers, json={}).json() == first
    client.put("/api/portfolio/answers", headers=headers, json={**ANSWERS, "vibe": "Bold"})
    assert client.get("/api/portfolio", headers=headers).json()["content"] == first["content"]
    assert len(calls) == 1

    again = client.post(url, headers=headers, json={"regenerate": True}).json()
    assert "Draft two." in again["content"] and "Vibe: Bold" in again["content"]


def test_a_failed_regenerate_keeps_the_saved_file(client, monkeypatch):
    headers = register(client, "failed@example.com")
    count_drafts(monkeypatch)
    client.put("/api/portfolio/answers", headers=headers, json=ANSWERS)
    saved = client.post("/api/portfolio/context", headers=headers, json={}).json()

    def busy(*_args):
        raise ModelCallError("Gemini is busy.", status_code=429)

    monkeypatch.setattr(main_module, "create_portfolio_draft", busy)
    failed = client.post("/api/portfolio/context", headers=headers, json={"regenerate": True})
    assert failed.status_code == 429 and failed.json()["detail"] == "Gemini is busy."
    assert client.get("/api/portfolio", headers=headers).json() == saved


def test_an_empty_profile_spends_no_gemini_call(client, monkeypatch):
    headers = register(client, "blank@example.com", with_profile=False)
    calls = count_drafts(monkeypatch)
    client.put("/api/portfolio/answers", headers=headers, json={**ANSWERS, "projectIds": []})
    response = client.post("/api/portfolio/context", headers=headers, json={})
    assert response.status_code == 422 and "Master Profile" in response.json()["detail"]
    assert calls == []
