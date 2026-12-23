"""Cheap checks that a generated pack only uses facts from the Master Profile.

These run after Gemini answers. Structured parts (skills, CV entry titles,
bullets carrying numbers or links) are dropped when they cannot be traced to
the profile. Free prose (summary, cover letter) is only flagged, because a
rewrite cannot be checked word by word.
"""

import re

from .schemas import ApplicationPack, MasterProfile, PackCvItem, PackCvSection


CONNECTOR_WORDS = {
    "a", "an", "and", "at", "for", "in", "of", "on", "the", "to", "with",
    "present", "current", "now", "remote", "hybrid", "onsite",
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "sept",
    "oct", "nov", "dec", "january", "february", "march", "april", "june",
    "july", "august", "september", "october", "november", "december",
}

URL_PATTERN = re.compile(r"(?:https?://|www\.)[^\s)>\]\"'<]+", re.IGNORECASE)
NUMBER_PATTERN = re.compile(r"\d+(?:[.,]\d+)*")


def _tokens(text: str) -> set[str]:
    return {
        token.rstrip(".")
        for token in re.findall(r"[a-z0-9][a-z0-9+#.]*", text.lower())
        if token.rstrip(".")
    }


def _normalize_skill(text: str) -> str:
    return " ".join(text.lower().split())


def _numbers(text: str) -> set[str]:
    without_urls = URL_PATTERN.sub(" ", text)
    return {match.replace(",", "") for match in NUMBER_PATTERN.findall(without_urls)}


def _urls(text: str) -> set[str]:
    return {
        url.rstrip(".,;:").lower().removeprefix("https://").removeprefix("http://")
        .removeprefix("www.").rstrip("/")
        for url in URL_PATTERN.findall(text)
    }


def _strings(value: object) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [text for item in value.values() for text in _strings(item)]
    if isinstance(value, list):
        return [text for item in value for text in _strings(item)]
    return []


def _profile_text(profile: MasterProfile) -> str:
    return "\n".join(_strings(profile.model_dump(mode="json", exclude={"avatarUrl"})))


def _entry_vocabulary(profile: MasterProfile) -> set[str]:
    parts: list[str] = [profile.fullName, profile.headline, profile.location]
    for item in profile.basics.workExperience:
        parts += [item.role, item.company, item.period]
    for item in profile.basics.education:
        parts += [item.institution, item.degree, item.period]
    for item in profile.onlinePresence.projects:
        parts += [item.name, item.stack, item.period]
    parts += profile.basics.skills
    parts += [story.title for story in profile.personal.stories]
    vocabulary: set[str] = set()
    for part in parts:
        vocabulary |= _tokens(part)
    return vocabulary | CONNECTOR_WORDS


def _ungrounded_bits(text: str, numbers: set[str], urls: set[str]) -> list[str]:
    bits = sorted(_numbers(text) - numbers)
    bits += sorted(url for url in _urls(text) if url not in urls)
    return bits


def ungrounded_bits(text: str, profile: MasterProfile, also_known: str = "") -> list[str]:
    """Numbers and links in the text that neither the profile nor also_known contains."""
    known = f"{_profile_text(profile)}\n{also_known}"
    return _ungrounded_bits(text, _numbers(known), _urls(known))


def check_pack_grounding(
    pack: ApplicationPack,
    profile: MasterProfile,
    job_text: str = "",
) -> tuple[ApplicationPack, list[str]]:
    notes: list[str] = []
    profile_text = _profile_text(profile)
    profile_numbers = _numbers(profile_text)
    profile_urls = _urls(profile_text)

    known_skills = {_normalize_skill(skill) for skill in profile.basics.skills}
    kept_skills = [
        skill for skill in pack.tailoredCv.skillsOrder
        if _normalize_skill(skill) in known_skills
    ]
    dropped_skills = [
        skill for skill in pack.tailoredCv.skillsOrder if skill not in kept_skills
    ]
    if dropped_skills:
        notes.append(
            "Removed skills that are not in your Master Profile: "
            f"{', '.join(dropped_skills)}."
        )

    vocabulary = _entry_vocabulary(profile)
    sections: list[PackCvSection] = []
    for section in pack.tailoredCv.sections:
        items: list[PackCvItem] = []
        for item in section.items:
            unknown = (_tokens(item.title) | _tokens(item.subtitle)) - vocabulary
            if unknown:
                notes.append(
                    f"Removed the CV entry “{item.title}” because "
                    f"“{', '.join(sorted(unknown))}” is not in your Master Profile."
                )
                continue
            bullets = []
            for bullet in item.bullets:
                bits = _ungrounded_bits(bullet, profile_numbers, profile_urls)
                if bits:
                    notes.append(
                        f"Removed a bullet under “{item.title}” that mentions "
                        f"{', '.join(bits)}, which is not in your Master Profile."
                    )
                    continue
                bullets.append(bullet)
            items.append(item.model_copy(update={"bullets": bullets}))
        if items:
            sections.append(section.model_copy(update={"items": items}))

    summary_bits = _ungrounded_bits(
        pack.tailoredCv.summary, profile_numbers, profile_urls
    )
    if summary_bits:
        notes.append(
            f"Check the CV summary: it mentions {', '.join(summary_bits)}, "
            "which is not in your Master Profile."
        )

    if pack.coverLetter:
        letter_bits = _ungrounded_bits(
            pack.coverLetter,
            profile_numbers | _numbers(job_text),
            profile_urls | _urls(job_text),
        )
        if letter_bits:
            notes.append(
                f"Check the cover letter: it mentions {', '.join(letter_bits)}, "
                "which is not in your Master Profile or the job description."
            )

    if pack.emailBody or pack.emailSubject:
        email_bits = _ungrounded_bits(
            f"{pack.emailSubject}\n{pack.emailBody}",
            profile_numbers | _numbers(job_text),
            profile_urls | _urls(job_text),
        )
        if email_bits:
            notes.append(
                f"Check the email: it mentions {', '.join(email_bits)}, "
                "which is not in your Master Profile or the job description."
            )

    checked = pack.model_copy(
        update={
            "tailoredCv": pack.tailoredCv.model_copy(
                update={"skillsOrder": kept_skills, "sections": sections}
            )
        }
    )
    return checked, notes


def check_cover_letter_grounding(
    letter: str,
    profile: MasterProfile,
    job_text: str = "",
) -> list[str]:
    profile_text = _profile_text(profile)
    bits = _ungrounded_bits(
        letter,
        _numbers(profile_text) | _numbers(job_text),
        _urls(profile_text) | _urls(job_text),
    )
    if not bits:
        return []
    return [
        f"Check the cover letter: it mentions {', '.join(bits)}, "
        "which is not in your Master Profile or the job description."
    ]
