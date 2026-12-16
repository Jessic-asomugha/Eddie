from uuid import uuid4

from .schemas import CvProfileExtraction, MasterProfile, OtherLink


def _key(*parts: str) -> str:
    return "|".join(" ".join(part.lower().split()) for part in parts)


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid4().hex[:8]}"


def _plural(count: int, word: str) -> str:
    return f"{count} {word}{'' if count == 1 else 's'}"


def _merge_items(existing, extracted, key_of, prefix: str):
    """Keep every existing item, refresh ones the CV also lists, append new ones."""
    merged = list(existing)
    index_by_key = {key_of(item): position for position, item in enumerate(merged)}
    added = updated = 0
    for item in extracted:
        item_key = key_of(item)
        if not item_key.strip("|"):
            continue
        if item_key in index_by_key:
            position = index_by_key[item_key]
            current = merged[position]
            refreshed = item.model_copy(update={"id": current.id})
            if refreshed != current:
                merged[position] = refreshed
                updated += 1
        else:
            merged.append(item.model_copy(update={"id": _new_id(prefix)}))
            index_by_key[item_key] = len(merged) - 1
            added += 1
    return merged, added, updated


def merge_cv_extraction(
    current: MasterProfile,
    extraction: CvProfileExtraction,
) -> tuple[MasterProfile, list[str]]:
    """Merge a CV extraction into the profile field by field.

    A field only changes when the CV has a non-empty value for it. Direction,
    personal stories and writing voice are never touched.
    """
    notes: list[str] = []
    changed_fields: list[str] = []
    updates: dict = {}

    for field, label in (
        ("fullName", "name"),
        ("headline", "headline"),
        ("location", "location"),
    ):
        value = getattr(extraction, field).strip()
        if value and value != getattr(current, field):
            updates[field] = value
            changed_fields.append(label)

    basics = current.basics
    bio = extraction.basics.bio.strip()
    if bio and bio != basics.bio:
        basics = basics.model_copy(update={"bio": bio})
        changed_fields.append("bio")

    work, work_added, work_updated = _merge_items(
        basics.workExperience,
        extraction.basics.workExperience,
        lambda item: _key(item.role, item.company),
        "exp",
    )
    education, edu_added, edu_updated = _merge_items(
        basics.education,
        extraction.basics.education,
        lambda item: _key(item.institution, item.degree),
        "edu",
    )

    known_skills = {_key(skill) for skill in basics.skills}
    new_skills = []
    for skill in extraction.basics.skills:
        skill = skill.strip()
        if skill and _key(skill) not in known_skills:
            known_skills.add(_key(skill))
            new_skills.append(skill)

    basics = basics.model_copy(
        update={
            "workExperience": work,
            "education": education,
            "skills": [*basics.skills, *new_skills],
        }
    )
    updates["basics"] = basics

    presence = current.onlinePresence
    presence_updates: dict = {}
    for field, label in (("github", "GitHub link"), ("portfolio", "portfolio link")):
        value = getattr(extraction.onlinePresence, field).strip()
        if value and value != getattr(presence, field):
            presence_updates[field] = value
            changed_fields.append(label)

    known_urls = {_key(link.url) for link in presence.otherLinks}
    new_links: list[OtherLink] = []
    for link in extraction.onlinePresence.otherLinks:
        if link.url.strip() and _key(link.url) not in known_urls:
            known_urls.add(_key(link.url))
            new_links.append(link.model_copy(update={"id": _new_id("link")}))
    presence_updates["otherLinks"] = [*presence.otherLinks, *new_links]

    projects, projects_added, projects_updated = _merge_items(
        presence.projects,
        extraction.onlinePresence.projects,
        lambda item: _key(item.name),
        "proj",
    )
    presence_updates["projects"] = projects
    updates["onlinePresence"] = presence.model_copy(update=presence_updates)

    proposed = current.model_copy(update=updates)

    if changed_fields:
        notes.append(f"Updated your {', '.join(changed_fields)} from the CV.")
    if work_added or work_updated:
        notes.append(
            f"Work experience: added {_plural(work_added, 'role')}, "
            f"refreshed {_plural(work_updated, 'role')}."
        )
    if edu_added or edu_updated:
        notes.append(
            f"Education: added {_plural(edu_added, 'entry')}, "
            f"refreshed {_plural(edu_updated, 'entry')}."
        )
    if new_skills:
        notes.append(f"Added {_plural(len(new_skills), 'new skill')}: {', '.join(new_skills)}.")
    if new_links:
        notes.append(f"Added {_plural(len(new_links), 'link')}.")
    if projects_added or projects_updated:
        notes.append(
            f"Projects: added {_plural(projects_added, 'project')}, "
            f"refreshed {_plural(projects_updated, 'project')}."
        )
    if not notes:
        notes.append("Your profile already holds everything Eddie found in this CV.")
    notes.append(
        "Kept everything already in your profile, plus “Where you’re headed”, "
        "your personal stories and your writing voice, unchanged."
    )
    return proposed, notes

