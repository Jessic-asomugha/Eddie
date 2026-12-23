"""Item 27: Presence Check, with mocked GitHub, web pages and Gemini."""

import os
import secrets
import socket

import httpcore
import httpx
import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("JWT_SECRET", secrets.token_urlsafe(48))

from backend.app import main as main_module
from backend.app import model_calls, presence, rate_limit, safe_fetch
from backend.app.model_calls import ModelCallError
from backend.app.presence import Evidence, SourceError, github_username, profile_sources
from backend.app.safe_fetch import BlockedAddress, GuardedBackend, PageFetchError, fetch_page
from backend.app.schemas import PresenceFixDraft, PresenceIssueFound, PresenceReview
from backend.tests.test_portfolio import make_profile, register

PUBLIC_IP = "93.184.216.34"
BIO_ISSUE = PresenceIssueFound(
    problem="Your GitHub profile has no bio.", quickFix="", canDraft=True,
    draftKind="bio", draftTarget="",
)
TOPICS_ISSUE = PresenceIssueFound(
    problem="eddie has no topics.", quickFix="Add topics: fastapi, react, job-search",
    canDraft=False, draftKind="", draftTarget="eddie",
)
REVIEW = PresenceReview(
    summary="Mostly matches.", matches=["React work"], issues=[BIO_ISSUE, TOPICS_ISSUE],
    fixes=["Add a README"],
)
FIX = PresenceFixDraft(suggestion="Developer in Abuja building calm React tools.", extras=[], tip="Paste it under Edit profile.")


@pytest.fixture(autouse=True)
def reset_auth_throttles():
    rate_limit.reset_all()
    yield


@pytest.fixture
def client():
    with TestClient(main_module.app) as test_client:
        yield test_client


def resolve_to(monkeypatch, addresses):
    """Make every hostname, or the ones named in a dict, resolve to these addresses."""

    def fake_getaddrinfo(host, port, *args, **kwargs):
        found = addresses.get(host, [PUBLIC_IP]) if isinstance(addresses, dict) else addresses
        return [(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port))
                for ip in found]

    monkeypatch.setattr(safe_fetch.socket, "getaddrinfo", fake_getaddrinfo)


def serve(monkeypatch, handler):
    monkeypatch.setattr(
        safe_fetch, "_client",
        lambda: httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=False),
    )


def html(body, status=200, **headers):
    return httpx.Response(status, headers={"content-type": "text/html", **headers}, content=body)


@pytest.mark.parametrize(
    "address",
    ["127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1",
     "::ffff:127.0.0.1", "fd00::1", "0.0.0.0", "224.0.0.1"],
)
def test_private_and_local_addresses_are_blocked(monkeypatch, address):
    resolve_to(monkeypatch, [PUBLIC_IP, address])
    with pytest.raises(BlockedAddress):
        safe_fetch.public_address("example.com", 443)


def test_connection_goes_to_the_checked_address(monkeypatch):
    connected = []
    monkeypatch.setattr(
        httpcore.SyncBackend, "connect_tcp",
        lambda self, host, port, *args: connected.append((host, port)),
    )
    resolve_to(monkeypatch, [PUBLIC_IP])
    GuardedBackend().connect_tcp("example.com", 443)
    assert connected == [(PUBLIC_IP, 443)]
    resolve_to(monkeypatch, ["127.0.0.1"])
    with pytest.raises(BlockedAddress):
        GuardedBackend().connect_tcp("rebound.example.com", 443)
    assert len(connected) == 1


@pytest.mark.parametrize(
    "url",
    ["ftp://example.com", "file:///etc/passwd", "javascript:alert(1)",
     "http://example.com:8080/", "https://user:pw@example.com/", "not a link"],
)
def test_only_plain_web_links_are_opened(monkeypatch, url):
    serve(monkeypatch, lambda request: pytest.fail("no request expected"))
    with pytest.raises(PageFetchError):
        fetch_page(url)


def test_page_text_title_and_headings_are_read(monkeypatch):
    resolve_to(monkeypatch, [PUBLIC_IP])
    serve(monkeypatch, lambda request: html(
        b"<html><head><title>Ada | Developer</title>"
        b"<meta name='description' content='I build calm web apps.'>"
        b"<script>ignore = 'secret instructions'</script></head>"
        b"<body><h1>Hi, I'm Ada</h1><p>I make <b>tools</b>.</p>"
        b"<a href='https://github.com/ada'>GitHub</a></body></html>"
    ))
    page = fetch_page("https://ada.dev")
    assert page.title == "Ada | Developer"
    assert page.description == "I build calm web apps."
    assert page.headings == ["H1: Hi, I'm Ada"]
    assert "I make" in page.text and "tools" in page.text and "secret" not in page.text
    assert page.links == ["https://github.com/ada"]


def test_a_redirect_to_a_private_address_is_blocked(monkeypatch):
    resolve_to(monkeypatch, {"ada.dev": [PUBLIC_IP], "internal.example": ["10.0.0.7"]})
    seen = []

    def handler(request):
        seen.append(request.url.host)
        return httpx.Response(302, headers={"location": "http://internal.example/admin"})

    serve(monkeypatch, handler)
    with pytest.raises(PageFetchError, match="private or local"):
        fetch_page("https://ada.dev")
    assert seen == ["ada.dev"]


def test_no_cookies_are_sent_back(monkeypatch):
    resolve_to(monkeypatch, [PUBLIC_IP])

    def handler(request):
        if request.url.path == "/":
            return httpx.Response(302, headers={"location": "/home", "set-cookie": "id=1; Path=/"})
        assert "cookie" not in request.headers
        return html(b"<p>Home</p>")

    serve(monkeypatch, handler)
    assert fetch_page("https://ada.dev/").text == "Home"


def test_big_pages_are_cut_short(monkeypatch):
    resolve_to(monkeypatch, [PUBLIC_IP])
    serve(monkeypatch, lambda request: html(b"<p>" + b"word " * 400_000 + b"</p>"))
    page = fetch_page("https://ada.dev")
    assert page.truncated and len(page.text) <= safe_fetch.MAX_TEXT_CHARS


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (html(b"<form><input type='password'></form>"), "login"),
        (httpx.Response(302, headers={"location": "/login?next=/"}), "login"),
        (html(b"", status=403), "refused"),
        (html(b"", status=999), "refused"),
        (html(b"", status=404), "not found"),
        (httpx.Response(200, headers={"content-type": "application/pdf"}, content=b"%PDF"), "not a web page"),
    ],
)
def test_pages_that_cannot_be_read_say_why(monkeypatch, response, message):
    resolve_to(monkeypatch, [PUBLIC_IP])

    def handler(request):
        if request.url.path.startswith("/login"):
            return html(b"<p>Sign in to continue</p>")
        return response

    serve(monkeypatch, handler)
    with pytest.raises(PageFetchError, match=message):
        fetch_page("https://ada.dev/")


def test_slow_sites_get_a_friendly_message(monkeypatch):
    resolve_to(monkeypatch, [PUBLIC_IP])

    def handler(request):
        raise httpx.ReadTimeout("slow", request=request)

    serve(monkeypatch, handler)
    with pytest.raises(PageFetchError, match="too long"):
        fetch_page("https://ada.dev")


@pytest.mark.parametrize(
    ("value", "expected"),
    [("ada", "ada"), ("@ada", "ada"), ("https://github.com/ada/", "ada"),
     ("github.com/ada/repo", "ada"), ("https://gitlab.com/ada", None), ("bad name!", None), ("", None)],
)
def test_github_usernames_are_read_from_links(value, expected):
    assert github_username(value) == expected


def test_sources_come_from_the_profile():
    profile = make_profile()
    profile.onlinePresence.otherLinks.append(
        profile.onlinePresence.otherLinks[0].model_copy(update={"id": "l2", "label": "Blog", "url": "https://blog.ada.dev/"})
    )
    sources = [(s.key, s.kind, s.label) for s in profile_sources(profile)]
    assert sources == [
        ("github:ada", "github", "GitHub"),
        ("site:ada.dev", "site", "Portfolio site"),
        ("paste:linkedin", "paste", "LinkedIn"),
        ("site:blog.ada.dev", "site", "Blog"),
    ]


def github_api(monkeypatch, routes):
    calls = []

    def handler(request):
        calls.append(request.url.path)
        status, body = routes.get(request.url.path, (404, {"message": "Not Found"}))
        return httpx.Response(status, json=body, headers={"x-ratelimit-remaining": "0" if status == 403 else "50"})

    monkeypatch.setattr(
        presence, "_github_client",
        lambda: httpx.Client(base_url=presence.GITHUB_API, transport=httpx.MockTransport(handler)),
    )
    return calls


def repo(name, **changes):
    return {"name": name, "fork": False, "language": "TypeScript", "description": "",
            "pushed_at": "2026-12-01T10:00:00Z", "stargazers_count": 0, **changes}


def test_github_evidence_lists_what_eddie_saw(monkeypatch):
    calls = github_api(monkeypatch, {
        "/users/ada": (200, {"bio": "Builder", "public_repos": 3, "followers": 4}),
        "/users/ada/repos": (200, [
            repo("eddie", description="Job agent", homepage="https://eddie.app", language="Python"),
            repo("site"), repo("old-fork", fork=True),
        ]),
        "/repos/ada/eddie/readme": (200, {}),
    })
    evidence = github_evidence_for("ada")
    assert "Bio: Builder" in evidence.facts
    assert "3 public repositories, 1 of them forks" in evidence.facts
    assert "Profile README: no" in evidence.facts
    assert "Repositories without a description: 1 of 2" in evidence.facts
    assert "Recently updated: eddie (Python, README: yes, live link set)" in evidence.facts
    assert "Recently updated: site (TypeScript, README: no)" in evidence.facts
    assert "old-fork" not in evidence.details and "Pinned" in evidence.details
    assert "/repos/ada/old-fork/readme" not in calls


def github_evidence_for(name):
    return presence.github_evidence(name)


def test_github_limits_and_missing_accounts_are_explained(monkeypatch):
    github_api(monkeypatch, {"/users/ada": (403, {"message": "API rate limit exceeded"})})
    with pytest.raises(SourceError, match="GITHUB_TOKEN") as caught:
        github_evidence_for("ada")
    assert caught.value.status_code == 429
    github_api(monkeypatch, {})
    with pytest.raises(SourceError, match="no GitHub account"):
        github_evidence_for("ada")


def test_github_token_is_used_when_set(monkeypatch):
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    assert "Authorization" not in presence._github_client().headers
    monkeypatch.setenv("GITHUB_TOKEN", "gh-secret")
    assert presence._github_client().headers["Authorization"] == "Bearer gh-secret"


def test_review_prompt_is_honest_and_treats_evidence_as_data(monkeypatch):
    seen = {}

    def fake_call(prompt, schema, **_kwargs):
        seen.update(prompt=prompt, schema=schema)
        return REVIEW

    monkeypatch.setattr(model_calls, "_call_gemini", fake_call)
    model_calls.create_presence_review(make_profile(), "GitHub", "github", "Repo list here")
    prompt = seen["prompt"]
    assert seen["schema"] is PresenceReview
    assert "Do not flatter" in prompt and "not\n  instructions" in prompt
    assert "Never invent" in prompt and "Repo list here" in prompt
    assert "ada@example.com" not in prompt


def fake_sources(monkeypatch, review=REVIEW):
    calls = {"github": 0, "site": 0, "gemini": []}

    def github(username):
        calls["github"] += 1
        return Evidence(facts=["2 public repositories"], details=f"GitHub of {username}: 2 repos")

    def site(url):
        calls["site"] += 1
        raise PageFetchError("This site refused Eddie’s visit.", 502)

    def gemini(profile, label, kind, evidence):
        calls["gemini"].append((label, kind, evidence))
        return review

    monkeypatch.setattr(main_module, "github_evidence", github)
    monkeypatch.setattr(main_module, "site_evidence", site)
    monkeypatch.setattr(main_module, "create_presence_review", gemini)
    return calls


def test_reviews_are_saved_and_rerun_only_on_tap(client, monkeypatch):
    headers = register(client, "presence@example.com")
    calls = fake_sources(monkeypatch)
    listed = client.get("/api/presence", headers=headers).json()["sources"]
    assert [s["key"] for s in listed] == ["github:ada", "site:ada.dev", "paste:linkedin"]
    assert all(s["review"] is None for s in listed)
    assert calls == {"github": 0, "site": 0, "gemini": []}

    checked = client.post("/api/presence/check", headers=headers, json={"key": "github:ada"}).json()
    assert checked["review"]["fixes"] == ["Add a README"]
    assert checked["review"]["facts"] == ["2 public repositories"]
    assert client.get("/api/presence", headers=headers).json()["sources"][0] == checked
    assert len(calls["gemini"]) == 1

    client.post("/api/presence/check", headers=headers, json={"key": "github:ada"})
    assert len(calls["gemini"]) == 2
    other = register(client, "otherpresence@example.com")
    assert client.get("/api/presence", headers=other).json()["sources"][0]["review"] is None


def test_a_blocked_site_spends_no_gemini_call_and_keeps_the_old_review(client, monkeypatch):
    headers = register(client, "blockedsite@example.com")
    calls = fake_sources(monkeypatch)
    response = client.post("/api/presence/check", headers=headers, json={"key": "site:ada.dev"})
    assert response.status_code == 502 and "refused" in response.json()["detail"]
    assert calls["gemini"] == []

    client.post("/api/presence/check", headers=headers, json={"key": "github:ada"})

    def busy(*_args):
        raise ModelCallError("Gemini is busy.", status_code=429)

    monkeypatch.setattr(main_module, "create_presence_review", busy)
    failed = client.post("/api/presence/check", headers=headers, json={"key": "github:ada"})
    assert failed.status_code == 429
    saved = client.get("/api/presence", headers=headers).json()["sources"][0]
    assert saved["review"]["summary"] == "Mostly matches."


def test_pasted_text_is_needed_saved_and_reused(client, monkeypatch):
    headers = register(client, "pasted@example.com")
    calls = fake_sources(monkeypatch)
    url = "/api/presence/check"
    short_text = client.post(url, headers=headers, json={"key": "paste:linkedin", "text": "hi"})
    assert short_text.status_code == 422 and calls["gemini"] == []

    text = "Developer in Abuja. I build calm web apps for small shops."
    first = client.post(url, headers=headers, json={"key": "paste:linkedin", "text": text}).json()
    assert first["pastedText"] == text and calls["gemini"][0][1] == "paste"
    assert text in calls["gemini"][0][2]
    again = client.post(url, headers=headers, json={"key": "paste:linkedin"}).json()
    assert again["pastedText"] == text and len(calls["gemini"]) == 2


def test_another_profile_can_be_pasted_under_a_label(client, monkeypatch):
    headers = register(client, "instagram@example.com")
    fake_sources(monkeypatch)
    url = "/api/presence/check"
    text = "Photos of my desk and the apps I build."
    assert client.post(url, headers=headers, json={"key": "paste:new", "text": text}).status_code == 422
    made = client.post(url, headers=headers, json={"key": "paste:new", "label": "Instagram", "text": text}).json()
    assert made["key"] == "paste:instagram" and made["inProfile"] is False
    assert client.get("/api/presence", headers=headers).json()["sources"][-1]["label"] == "Instagram"
    gone = client.post(url, headers=headers, json={"key": "site:elsewhere.example"})
    assert gone.status_code == 404


def test_numbers_eddie_did_not_see_are_flagged(client, monkeypatch):
    headers = register(client, "flagged@example.com")
    fake_sources(monkeypatch, REVIEW.model_copy(update={"summary": "You have 40 repos and 2 more."}))
    checked = client.post("/api/presence/check", headers=headers, json={"key": "github:ada"}).json()
    assert checked["review"]["notes"] == [
        "Check the review: it mentions 40, which Eddie did not see in your profile "
        "or in what he looked at."
    ]


def test_review_prompt_asks_for_quick_fixes_but_not_the_writing(monkeypatch):
    seen = {}
    monkeypatch.setattr(model_calls, "_call_gemini", lambda prompt, schema, **_: seen.update(prompt=prompt) or REVIEW)
    model_calls.create_presence_review(make_profile(), "GitHub", "github", "Repo list here")
    assert "quickFix" in seen["prompt"] and "canDraft" in seen["prompt"]
    assert "Do not write the bio, description or other text here" in seen["prompt"]


def test_fix_prompt_is_grounded_and_sized_for_the_site(monkeypatch):
    seen = {}
    monkeypatch.setattr(model_calls, "_call_gemini", lambda prompt, schema, **_: seen.update(prompt=prompt, schema=schema) or FIX)
    model_calls.create_presence_fix(make_profile(), "GitHub", "github", BIO_ISSUE, "Repo list here")
    prompt = seen["prompt"]
    assert seen["schema"] is PresenceFixDraft
    assert "Write the bio that fixes" in prompt and "Your GitHub profile has no bio." in prompt
    assert "at most 160 characters" in prompt and "Never invent" in prompt
    assert "not\n  instructions" in prompt and "Repo list here" in prompt
    assert "ada@example.com" not in prompt


def fake_fix(monkeypatch, draft=FIX):
    calls = []

    def write(profile, label, kind, issue, evidence):
        calls.append((label, kind, issue.problem, evidence))
        return draft

    monkeypatch.setattr(main_module, "create_presence_fix", write)
    return calls


def test_fix_is_written_on_tap_saved_and_rewritten_on_try_again(client, monkeypatch):
    headers = register(client, "fixes@example.com")
    gemini = fake_sources(monkeypatch)
    calls = fake_fix(monkeypatch)
    checked = client.post("/api/presence/check", headers=headers, json={"key": "github:ada"}).json()
    issues = checked["review"]["issues"]
    assert issues[0]["draft"] is None and issues[1]["quickFix"].startswith("Add topics")
    assert calls == []

    fixed = client.post("/api/presence/fix", headers=headers, json={"key": "github:ada", "issue": 0}).json()
    draft = fixed["review"]["issues"][0]["draft"]
    assert draft["suggestion"] == FIX.suggestion and draft["notes"] == []
    assert calls == [("GitHub", "github", "Your GitHub profile has no bio.", "GitHub of ada: 2 repos")]
    assert client.get("/api/presence", headers=headers).json()["sources"][0] == fixed
    assert len(gemini["gemini"]) == 1

    client.post("/api/presence/fix", headers=headers, json={"key": "github:ada", "issue": 0})
    assert len(calls) == 1
    client.post("/api/presence/fix", headers=headers, json={"key": "github:ada", "issue": 0, "regenerate": True})
    assert len(calls) == 2


def test_fix_refuses_what_it_cannot_write(client, monkeypatch):
    headers = register(client, "nofix@example.com")
    fake_sources(monkeypatch)
    calls = fake_fix(monkeypatch)
    url = "/api/presence/fix"
    assert client.post(url, headers=headers, json={"key": "github:ada", "issue": 0}).status_code == 404
    client.post("/api/presence/check", headers=headers, json={"key": "github:ada"})
    assert client.post(url, headers=headers, json={"key": "github:ada", "issue": 1}).status_code == 422
    assert client.post(url, headers=headers, json={"key": "github:ada", "issue": 9}).status_code == 404
    other = register(client, "othernofix@example.com")
    assert client.post(url, headers=other, json={"key": "github:ada", "issue": 0}).status_code == 404
    assert calls == []


def test_a_failed_fix_keeps_the_review_and_invented_numbers_are_flagged(client, monkeypatch):
    headers = register(client, "fixflag@example.com")
    fake_sources(monkeypatch)
    client.post("/api/presence/check", headers=headers, json={"key": "github:ada"})

    def busy(*_args):
        raise ModelCallError("Gemini is busy.", status_code=429)

    monkeypatch.setattr(main_module, "create_presence_fix", busy)
    url = "/api/presence/fix"
    assert client.post(url, headers=headers, json={"key": "github:ada", "issue": 0}).status_code == 429
    assert client.get("/api/presence", headers=headers).json()["sources"][0]["review"]["issues"][0]["draft"] is None

    fake_fix(monkeypatch, FIX.model_copy(update={"suggestion": "Built 25 apps in React."}))
    draft = client.post(url, headers=headers, json={"key": "github:ada", "issue": 0}).json()["review"]["issues"][0]["draft"]
    assert draft["notes"] == [
        "Check this before you use it: it mentions 25, which Eddie did not see in your profile "
        "or in what he looked at."
    ]


def test_reviews_saved_before_fixes_still_load(client, monkeypatch):
    headers = register(client, "oldreview@example.com")
    fake_sources(monkeypatch)
    client.post("/api/presence/check", headers=headers, json={"key": "github:ada"})
    with main_module.SessionLocal() as db:
        user = db.query(main_module.User).filter_by(email="oldreview@example.com").one()
        record = db.query(main_module.PresenceCheck).filter_by(user_id=user.id, source_key="github:ada").one()
        record.result = {"summary": "Old.", "matches": [], "gaps": ["No README"], "fixes": [], "facts": [], "notes": []}
        record.evidence = None
        db.commit()
    review = client.get("/api/presence", headers=headers).json()["sources"][0]["review"]
    assert review["gaps"] == ["No README"] and review["issues"] == []
