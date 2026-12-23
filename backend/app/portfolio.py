"""Build the context.md brief for the user's personal site.

Gemini writes only the parts that need writing. Skills, work, education and
projects are copied from the profile here, so they cannot be invented, and
personal details are replaced by placeholders before Gemini sees the profile
and again in the finished file.
"""

import re

from .grounding import ungrounded_bits
from .schemas import MasterProfile, PortfolioAnswers, PortfolioDraft


FULL_NAME = "[FULL_NAME]"
EMAIL = "[EMAIL]"
PHONE = "[PHONE]"
ADDRESS = "[ADDRESS]"
PROFILE_PHOTO = "[PROFILE_PHOTO]"

EMAIL_PATTERN = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE_PATTERN = re.compile(r"(?<![\w/])\+?\(?\d[\d ().-]{8,}\d(?!\w)")
INTRODUCTIONS = r"(I['’]m|I am|[Nn]ame is|[Nn]ame['’]s|[Cc]alled|[Cc]all me|[Mm]eet)"

AUDIENCES = {
    "recruiters": "recruiters and hiring managers",
    "clients": "potential clients",
    "both": "both recruiters and potential clients",
}


def has_enough_to_go_on(profile: MasterProfile) -> bool:
    basics = profile.basics
    return bool(
        basics.bio.strip()
        or basics.skills
        or basics.workExperience
        or profile.onlinePresence.projects
    )


def link_placeholders(profile: MasterProfile) -> list[tuple[str, str, str]]:
    """Each personal link as (label, placeholder, real url)."""
    presence = profile.onlinePresence
    links = []
    if presence.github.strip():
        links.append(("GitHub", "[GITHUB_URL]", presence.github))
    if presence.portfolio.strip():
        links.append(("Current portfolio", "[PORTFOLIO_URL]", presence.portfolio))
    for number, link in enumerate(presence.otherLinks, start=1):
        if link.url.strip():
            slug = re.sub(r"[^A-Z0-9]+", "_", link.label.upper()).strip("_")
            placeholder = f"[{slug}_URL]" if slug else f"[OTHER_LINK_{number}_URL]"
            links.append((link.label.strip() or "Link", placeholder, link.url))
    return links


def _hide_phone(match: re.Match[str]) -> str:
    digits = sum(character.isdigit() for character in match.group())
    return PHONE if 10 <= digits <= 15 else match.group()


def hide_personal_details(text: str, profile: MasterProfile) -> str:
    for _label, placeholder, url in link_placeholders(profile):
        bare = re.sub(r"^https?://(?:www\.)?", "", url.strip(), flags=re.IGNORECASE).rstrip("/")
        if bare:
            # A longer address, such as one repository on the user's GitHub, is
            # a different link and stays.
            text = re.sub(
                rf"(?<![\w.@/-])(?:https?://)?(?:www\.)?{re.escape(bare)}/?(?![\w/?#-]|\.\w)",
                lambda _match, value=placeholder: value,
                text,
                flags=re.IGNORECASE,
            )
    text = EMAIL_PATTERN.sub(EMAIL, text)
    text = PHONE_PATTERN.sub(_hide_phone, text)
    names = profile.fullName.split()
    if len(names) > 1:
        full = r"\s+".join(re.escape(name) for name in names)
        text = re.sub(rf"(?<!\w){full}(?!\w)", FULL_NAME, text, flags=re.IGNORECASE)
    if names:
        # A first name can also be an ordinary word or part of a project name,
        # so it is only replaced where the person is being introduced.
        text = re.sub(
            rf"\b{INTRODUCTIONS}\s+{re.escape(names[0])}(?!\w)", rf"\1 {FULL_NAME}", text
        )
    return text


def _hide_in(value: object, profile: MasterProfile) -> object:
    if isinstance(value, str):
        return hide_personal_details(value, profile)
    if isinstance(value, list):
        return [_hide_in(item, profile) for item in value]
    if isinstance(value, dict):
        return {
            # Project links are shown on the site, so they are not personal.
            key: item if key in ("id", "url") else _hide_in(item, profile)
            for key, item in value.items()
        }
    return value


def profile_without_personal_details(profile: MasterProfile) -> dict:
    data = profile.model_dump(
        mode="json",
        exclude={
            "fullName": True,
            "email": True,
            "avatarUrl": True,
            "location": True,
            "onlinePresence": {"github", "portfolio", "otherLinks"},
        },
    )
    return _hide_in(data, profile)


def _line(text: str) -> str:
    return " ".join(text.split()).lstrip("#").strip()


def _paragraphs(text: str) -> str:
    return "\n\n".join(line for line in map(_line, text.splitlines()) if line)


def _bullets(lines: list[str]) -> str:
    return "\n".join(f"- {_line(line)}" for line in lines if _line(line))


def _entry(title: str, subtitle: list[str], lines: list[str]) -> str:
    parts = [f"### {_line(title)}"]
    details = " · ".join(_line(part) for part in subtitle if part.strip())
    if details:
        parts.append(details)
    if _bullets(lines):
        parts.append(_bullets(lines))
    return "\n\n".join(parts)


def build_context(
    profile: MasterProfile,
    answers: PortfolioAnswers,
    draft: PortfolioDraft,
) -> tuple[str, list[str]]:
    """The finished markdown, and notes on anything the user should check."""

    def hide(text: str) -> str:
        return hide_personal_details(text, profile)

    # Gemini matches the user's "leave out" words to profile entries. Without
    # any such words nothing may be dropped.
    asked = bool(answers.leaveOut.strip())
    left_sections = set(draft.leftOutSections) if asked else set()
    left_ids = set(draft.leftOutIds) if asked else set()
    left_skills = {_line(skill).lower() for skill in draft.leftOutSkills} if asked else set()
    left_out: list[str] = []

    def keep(item_id: str, name: str) -> bool:
        if item_id in left_ids:
            left_out.append(name)
            return False
        return True

    sections: list[tuple[str, str]] = [
        (
            "Purpose and audience",
            f"A personal site for {AUDIENCES[answers.audience]}.\n\n"
            f"{_paragraphs(hide(draft.purpose))}",
        )
    ]

    wishes = [f"Vibe: {answers.vibe}"]
    for label, value in (
        ("Colors", answers.colors),
        ("Fonts", answers.fonts),
        ("Reference sites", answers.referenceSites),
    ):
        if value.strip():
            wishes.append(f"{label}: {value}")
    design = _bullets(wishes + [hide(line) for line in draft.designDirection])
    sections.append(("Design direction", design))

    pages = "\n\n".join(
        f"### {_line(hide(page.name))}\n\n{_bullets([hide(line) for line in page.sections])}"
        for page in draft.pages
    )
    sections.append(("Suggested pages and sections", pages))
    sections.append(("About text", _paragraphs(hide(draft.about))))

    if "skills" in left_sections:
        left_out.append("the skills section")
    else:
        skills = []
        for skill in profile.basics.skills:
            if _line(skill).lower() in left_skills:
                left_out.append(_line(skill))
            else:
                skills.append(skill)
        sections.append(("Skills", _bullets(skills)))

    if "experience" in left_sections:
        left_out.append("the work experience section")
    else:
        work = [
            _entry(item.role, [item.company, item.period], [hide(x) for x in item.highlights])
            for item in profile.basics.workExperience
            if keep(item.id, item.role)
        ]
        sections.append(("Work experience", "\n\n".join(work)))

    if "education" in left_sections:
        left_out.append("the education section")
    else:
        education = [
            _entry(item.degree, [item.institution, item.period], [hide(item.details)])
            for item in profile.basics.education
            if keep(item.id, item.degree)
        ]
        sections.append(("Education", "\n\n".join(education)))

    # The user picked these by hand, so they are never dropped.
    by_id = {project.id: project for project in profile.onlinePresence.projects}
    featured = [
        _entry(
            project.name,
            [project.stack, project.period],
            [hide(project.summary), f"Live link: {project.url}" if project.url.strip() else ""],
        )
        for project in (by_id[item_id] for item_id in answers.projectIds if item_id in by_id)
    ]
    sections.append(("Featured projects", "\n\n".join(featured)))

    contact = [
        f"Name: {FULL_NAME}",
        f"Email: {EMAIL}",
        f"Phone: {PHONE}",
        f"Address: {ADDRESS}",
        f"Photo: {PROFILE_PHOTO}",
    ]
    contact += [f"{label}: {placeholder}" for label, placeholder, _ in link_placeholders(profile)]
    sections.append(("Contact section", _bullets(contact)))

    sections.append(("Technical suggestions", _bullets([
        "Plain HTML, CSS and JavaScript is enough for a small site. Use React only if "
        "the owner wants to keep adding to it.",
        "Make it work well on phones first, then larger screens.",
        "Use readable text sizes, strong color contrast, alt text on images, and links "
        "and buttons that work with a keyboard.",
        "It should run on any free static host, with no backend.",
    ])))
    sections.append(("Rules for the builder", _bullets([
        "Use only the facts in this file. Never invent projects, jobs, skills, dates, "
        "numbers, testimonials, client names or links.",
        "Leave every placeholder in square brackets exactly as written. The owner fills "
        "them in after the site is built.",
        "If something is missing, leave it out. Do not add filler text.",
        "Keep the about text in the owner's voice. Light edits for length are fine.",
    ])))

    content = "\n\n".join(
        [f"# Personal site brief for {FULL_NAME}"]
        + [f"## {heading}\n\n{body}" for heading, body in sections if body.strip()]
    ) + "\n"

    notes = []
    if left_out:
        notes.append(f"Left out, as you asked: {', '.join(left_out)}.")
    bits = ungrounded_bits(f"{draft.purpose}\n{draft.about}", profile)
    if bits:
        notes.append(
            f"Check the text: it mentions {', '.join(bits)}, "
            "which is not in your Master Profile."
        )
    return content, notes
