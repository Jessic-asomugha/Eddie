"""What Presence Check reviews, and the evidence it gathers for each source.

Evidence is gathered by code and shown to the user as plain facts, so the
review can be checked against what Eddie actually saw.
"""

import os
import re
from collections import Counter
from dataclasses import dataclass
from urllib.parse import urlsplit

import httpx

from .logging_setup import get_logger, short
from .safe_fetch import Page, fetch_page
from .schemas import MasterProfile

GITHUB_API = "https://api.github.com"
GITHUB_NAME = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$")
README_CHECKS = 6
REPOS_FOR_REVIEW = 30
MAX_PASTED_CHARS = 6_000
# Sites that show little or nothing without a login. Their text is pasted in.
CLOSED_HOSTS = {
    "linkedin.com": "LinkedIn", "instagram.com": "Instagram", "facebook.com": "Facebook",
    "x.com": "X", "twitter.com": "X", "tiktok.com": "TikTok", "threads.net": "Threads",
}

log = get_logger("providers")


class SourceError(Exception):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class Source:
    key: str
    kind: str  # "github", "site" or "paste"
    label: str
    target: str


@dataclass
class Evidence:
    facts: list[str]
    details: str


def _host(url: str) -> str:
    try:
        host = (urlsplit(url.strip() if "//" in url else f"https://{url.strip()}").hostname or "")
    except ValueError:
        return ""
    return host.lower().removeprefix("www.").removeprefix("m.")


def github_username(value: str) -> str | None:
    value = value.strip().rstrip("/")
    if not value:
        return None
    if "/" in value or "." in value:
        if _host(value) != "github.com":
            return None
        path = urlsplit(value if "//" in value else f"https://{value}").path
        value = path.strip("/").split("/")[0] if path.strip("/") else ""
    value = value.removeprefix("@")
    return value if GITHUB_NAME.match(value) else None


def paste_key(label: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
    return f"paste:{slug or 'profile'}"


def profile_sources(profile: MasterProfile) -> list[Source]:
    presence = profile.onlinePresence
    sources: list[Source] = []
    seen: set[str] = set()

    def add(source: Source) -> None:
        if source.key not in seen:
            seen.add(source.key)
            sources.append(source)

    def add_link(label: str, url: str) -> None:
        host = _host(url)
        if not host:
            return
        username = github_username(url) if host == "github.com" else None
        closed = next((name for domain, name in CLOSED_HOSTS.items()
                       if host == domain or host.endswith(f".{domain}")), None)
        if username:
            add(Source(f"github:{username.lower()}", "github", "GitHub", f"https://github.com/{username}"))
        elif closed:
            add(Source(paste_key(closed), "paste", closed, url.strip()))
        elif host != "github.com":
            add(Source(f"site:{host}{urlsplit(url.strip()).path.rstrip('/').lower()}",
                       "site", label, url.strip()))

    username = github_username(presence.github)
    if username:
        add(Source(f"github:{username.lower()}", "github", "GitHub", f"https://github.com/{username}"))
    if presence.portfolio.strip():
        add_link("Portfolio site", presence.portfolio)
    for link in presence.otherLinks:
        add_link(link.label.strip() or _host(link.url), link.url)
    return sources


def _github_client() -> httpx.Client:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Eddie-profile-check",
    }
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return httpx.Client(base_url=GITHUB_API, headers=headers, timeout=10.0)


def _rate_limited(response: httpx.Response) -> bool:
    return response.status_code == 429 or (
        response.status_code == 403 and response.headers.get("x-ratelimit-remaining") == "0"
    )


def _github_get(client: httpx.Client, path: str, **params) -> httpx.Response:
    try:
        response = client.get(path, params=params or None)
    except httpx.RequestError as exc:
        log.warning("GitHub %s could not connect: %s: %s", path, type(exc).__name__, short(exc))
        raise SourceError("GitHub could not be reached. Please try again.", 502) from exc
    log.info("GitHub %s: HTTP %s", path, response.status_code)
    if _rate_limited(response):
        raise SourceError(
            "GitHub’s hourly limit for checks without a token is used up. Try again in an hour, "
            "or set GITHUB_TOKEN in the backend settings to raise it.",
            429,
        )
    if response.status_code == 401:
        raise SourceError("GitHub rejected the token. Check GITHUB_TOKEN in the backend settings.", 502)
    return response


def _has_readme(client: httpx.Client, owner: str, repo: str) -> bool | None:
    try:
        response = _github_get(client, f"/repos/{owner}/{repo}/readme")
    except SourceError:
        return None
    return {200: True, 404: False}.get(response.status_code)


def github_evidence(username: str) -> Evidence:
    with _github_client() as client:
        user_response = _github_get(client, f"/users/{username}")
        if user_response.status_code == 404:
            raise SourceError(f"There is no GitHub account called “{username}”. "
                              "Check the GitHub link in your Master Profile.")
        if user_response.status_code >= 400:
            log.warning("GitHub user lookup failed: HTTP %s: %s",
                        user_response.status_code, short(user_response.text))
            raise SourceError("GitHub could not show this account right now. Please try again.", 502)
        user = user_response.json()
        repos_response = _github_get(
            client, f"/users/{username}/repos", per_page=100, sort="pushed", type="owner"
        )
        repos = repos_response.json() if repos_response.status_code == 200 else []
        owned = [repo for repo in repos if isinstance(repo, dict) and not repo.get("fork")]
        recent = owned[:README_CHECKS]
        readmes = {repo["name"]: _has_readme(client, username, repo["name"]) for repo in recent}
        profile_readme = _has_readme(client, username, username)

    def yes_no(value: bool | None) -> str:
        return {True: "yes", False: "no"}.get(value, "not checked")

    languages = Counter(repo.get("language") for repo in owned if repo.get("language"))
    facts = [
        f"Bio: {user.get('bio')}" if user.get("bio") else "No bio on the GitHub profile",
        f"{user.get('public_repos', len(repos))} public repositories, "
        f"{len(repos) - len(owned)} of them forks",
        f"Profile README: {yes_no(profile_readme)}",
        f"Followers: {user.get('followers', 0)}",
    ]
    if languages:
        facts.append("Main languages: " + ", ".join(
            f"{language} ({count})" for language, count in languages.most_common(5)))
    if owned:
        facts.append(f"Last push: {str(owned[0].get('pushed_at', ''))[:10]}")
        missing = [repo["name"] for repo in owned if not (repo.get("description") or "").strip()]
        facts.append(f"Repositories without a description: {len(missing)} of {len(owned)}")
    for repo in recent:
        facts.append(
            f"Recently updated: {repo['name']} ({repo.get('language') or 'no language'}, "
            f"README: {yes_no(readmes.get(repo['name']))}"
            f"{', live link set' if repo.get('homepage') else ''})"
        )

    lines = [
        f"Name on profile: {user.get('name') or 'not set'}",
        f"Blog or site link: {user.get('blog') or 'not set'}",
        f"Location: {user.get('location') or 'not set'}",
        *facts,
        "Public repositories, most recently updated first:",
    ]
    for repo in owned[:REPOS_FOR_REVIEW]:
        parts = [
            f"- {repo['name']}: {(repo.get('description') or 'no description').strip()}",
            f"language: {repo.get('language') or 'none'}",
            f"stars: {repo.get('stargazers_count', 0)}",
            f"updated: {str(repo.get('pushed_at', ''))[:10]}",
        ]
        if repo.get("topics"):
            parts.append("topics: " + ", ".join(repo["topics"]))
        if repo.get("homepage"):
            parts.append(f"live link: {repo['homepage']}")
        if repo["name"] in readmes:
            parts.append(f"README: {yes_no(readmes[repo['name']])}")
        lines.append(" | ".join(parts))
    lines.append("Pinned repositories and private work are not visible to Eddie.")
    return Evidence(facts=facts, details="\n".join(lines))


def site_evidence(url: str) -> Evidence:
    page: Page = fetch_page(url)
    facts = [
        f"Page title: {page.title}" if page.title else "The page has no title",
        f"Description for search results: {page.description}" if page.description
        else "No description for search results",
        f"About {page.words} words of text",
    ]
    if page.headings:
        facts.append("Headings: " + " · ".join(heading.split(": ", 1)[1] for heading in page.headings[:8]))
    if page.words < 60:
        facts.append("Very little text. The page may build its content with JavaScript, "
                     "so Eddie may have seen only part of it.")
    if page.truncated:
        facts.append("The page was very large, so Eddie read only the first part.")
    hosts = sorted({_host(link) for link in page.links if _host(link) and _host(link) != _host(page.url)})
    if hosts:
        facts.append("Links out to: " + ", ".join(hosts[:12]))
    details = "\n".join([
        f"Address: {page.url}", *facts, "Headings in order:",
        *page.headings, "Page text:", page.text,
    ])
    return Evidence(facts=facts, details=details)


def pasted_evidence(label: str, text: str) -> Evidence:
    words = len(text.split())
    return Evidence(
        facts=[f"Text you pasted from {label}: about {words} words"],
        details=f"Pasted from {label} by the user:\n{text}",
    )
