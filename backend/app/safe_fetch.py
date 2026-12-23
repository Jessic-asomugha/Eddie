"""Fetch a public web page that the user linked to, without trusting the link.

Only http and https on the usual ports. Every hostname is resolved and every
address checked before connecting, on every redirect, and the connection is
made to the checked address, so a hostname cannot switch to a private or local
address in between. Time and size are capped, no cookies are kept, and pages
that need a login are reported as such.
"""

import ipaddress
import re
import socket
import ssl
import time
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import certifi
import httpcore
import httpx

from .logging_setup import get_logger, short


MAX_BYTES = 1_500_000
MAX_SECONDS = 15.0
MAX_REDIRECTS = 4
MAX_TEXT_CHARS = 12_000
MAX_LINKS = 60
ALLOWED_PORTS = {None, 80, 443}
USER_AGENT = "Mozilla/5.0 (compatible; EddieProfileCheck/1.0)"
LOGIN_PATH = re.compile(
    r"/(?:login|log-in|signin|sign-in|sign_in|auth|authwall|accounts/login|session)(?:[/?.]|$)",
    re.IGNORECASE,
)
SKIPPED_TAGS = {"script", "style", "noscript", "svg", "template", "iframe"}

log = get_logger("providers")


class PageFetchError(Exception):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


class BlockedAddress(Exception):
    """Raised instead of connecting to an address that is not public."""


def _is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%", 1)[0])
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


def public_address(host: str, port: int) -> str:
    """The address to connect to, or BlockedAddress if any address is not public."""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise PageFetchError("Eddie couldn’t find this website. Check the link.") from exc
    addresses = list(dict.fromkeys(info[4][0] for info in infos))
    if not addresses or not all(_is_public(address) for address in addresses):
        raise BlockedAddress(host)
    return next((address for address in addresses if ":" not in address), addresses[0])


class GuardedBackend(httpcore.SyncBackend):
    def connect_tcp(self, host, port, timeout=None, local_address=None, socket_options=None):
        # TLS still checks the certificate against the hostname, because
        # httpcore passes the name separately from the address.
        return super().connect_tcp(
            public_address(host, port), port, timeout, local_address, socket_options
        )


class GuardedTransport(httpx.HTTPTransport):
    def __init__(self) -> None:
        super().__init__()
        self._pool = httpcore.ConnectionPool(
            ssl_context=ssl.create_default_context(cafile=certifi.where()),
            network_backend=GuardedBackend(),
            max_connections=2,
        )


def _client() -> httpx.Client:
    return httpx.Client(
        transport=GuardedTransport(),
        timeout=httpx.Timeout(8.0),
        follow_redirects=False,
    )


def check_link(url: str) -> tuple[str, int]:
    """Host and port of a link Eddie may open."""
    try:
        parts = urlsplit(url.strip())
        port = parts.port
    except ValueError as exc:
        raise PageFetchError("This link is not a valid web address.") from exc
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise PageFetchError("Eddie only opens web links that start with http:// or https://.")
    if parts.username or parts.password:
        raise PageFetchError("Links with a username or password in them are not checked.")
    if port not in ALLOWED_PORTS:
        raise PageFetchError("Eddie only opens websites on the usual web ports.")
    return parts.hostname, port or (443 if parts.scheme == "https" else 80)


class _PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.skipping = 0
        self.in_title = False
        self.heading: str | None = None
        self.title = ""
        self.description = ""
        self.headings: list[str] = []
        self.text: list[str] = []
        self.links: list[str] = []
        self.has_password_field = False
        self.current_heading: list[str] = []

    def handle_starttag(self, tag, attrs):
        values = {name: value or "" for name, value in attrs}
        if tag in SKIPPED_TAGS:
            self.skipping += 1
        elif tag == "title":
            self.in_title = True
        elif tag == "meta" and values.get("name", "").lower() == "description":
            self.description = " ".join(values.get("content", "").split())
        elif tag in ("h1", "h2", "h3"):
            self.heading = tag
            self.current_heading = []
        elif tag == "a" and values.get("href") and len(self.links) < MAX_LINKS:
            self.links.append(values["href"])
        elif tag == "input" and values.get("type", "").lower() == "password":
            self.has_password_field = True

    def handle_endtag(self, tag):
        if tag in SKIPPED_TAGS and self.skipping:
            self.skipping -= 1
        elif tag == "title":
            self.in_title = False
        elif tag == self.heading:
            text = " ".join(" ".join(self.current_heading).split())
            if text:
                self.headings.append(f"{tag.upper()}: {text}")
            self.heading = None

    def handle_data(self, data):
        if self.skipping:
            return
        if self.in_title:
            self.title += data
            return
        if self.heading:
            self.current_heading.append(data)
        if data.strip():
            self.text.append(data.strip())


@dataclass
class Page:
    url: str
    title: str
    description: str
    headings: list[str]
    text: str
    links: list[str] = field(default_factory=list)
    truncated: bool = False

    @property
    def words(self) -> int:
        return len(self.text.split())


def _read_body(response: httpx.Response, started: float) -> tuple[bytes, bool]:
    body = bytearray()
    for chunk in response.iter_bytes():
        body.extend(chunk)
        if len(body) > MAX_BYTES or time.monotonic() - started > MAX_SECONDS:
            return bytes(body[:MAX_BYTES]), True
    return bytes(body), False


def _raise_for_status(response: httpx.Response) -> None:
    status = response.status_code
    if status in (401, 407):
        raise PageFetchError("This page needs a login, so Eddie can’t read it. "
                             "Paste its text into the box instead.")
    if status in (403, 429, 451, 999):
        raise PageFetchError("This site refused Eddie’s visit. Some sites block automated "
                             "visits; paste the page text into the box instead.", 502)
    if status in (404, 410):
        raise PageFetchError("This page was not found. Check the link in your Master Profile.")
    if status >= 400:
        raise PageFetchError("This site could not load the page right now. Please try again.", 502)


def fetch_page(url: str) -> Page:
    started = time.monotonic()
    current = url.strip()
    try:
        with _client() as client:
            for _hop in range(MAX_REDIRECTS + 1):
                host, port = check_link(current)
                public_address(host, port)
                client.cookies.clear()
                with client.stream(
                    "GET", current,
                    headers={"User-Agent": USER_AGENT, "Accept": "text/html,text/plain;q=0.8"},
                ) as response:
                    if response.is_redirect and "location" in response.headers:
                        current = urljoin(current, response.headers["location"])
                        continue
                    _raise_for_status(response)
                    kind = response.headers.get("content-type", "text/html").lower()
                    if "html" not in kind and "text/plain" not in kind:
                        raise PageFetchError("This link is not a web page Eddie can read.")
                    body, truncated = _read_body(response, started)
                    encoding = response.encoding or "utf-8"
                    break
            else:
                raise PageFetchError("This link redirects too many times.", 502)
    except BlockedAddress as exc:
        log.warning("Page check blocked a private or local address: %s", short(exc))
        raise PageFetchError(
            "Eddie only checks public websites, and this link leads to a private or local address."
        ) from exc
    except httpx.TimeoutException as exc:
        raise PageFetchError("This site took too long to answer. Please try again later.", 502) from exc
    except (httpx.HTTPError, OSError) as exc:
        log.warning("Page check could not connect: %s: %s", type(exc).__name__, short(exc))
        raise PageFetchError("Eddie couldn’t reach this site. Check the link and try again.", 502) from exc

    parser = _PageParser()
    parser.feed(body.decode(encoding, errors="replace"))
    if LOGIN_PATH.search(urlsplit(current).path) or parser.has_password_field:
        raise PageFetchError("This page asks for a login, so Eddie can’t read it. "
                             "Paste its text into the box instead.")
    text = " ".join(" ".join(parser.text).split())
    log.info(
        "Page check ok: %s, %d words%s",
        urlsplit(current).hostname, len(text.split()), " (cut short)" if truncated else "",
    )
    return Page(
        url=current,
        title=" ".join(parser.title.split()),
        description=parser.description,
        headings=parser.headings[:40],
        text=text[:MAX_TEXT_CHARS],
        links=[urljoin(current, link) for link in parser.links],
        truncated=truncated,
    )
