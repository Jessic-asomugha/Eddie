"""Turn Gemini's picks into the tailored CV.

Gemini chooses which skills, roles, projects and education entries matter for
the job and in what order. The CV sections are then built here from the
profile's own entries, so employers, titles, institutions and dates always
come from the profile. Only the summary and cover letter are written fresh.
"""

from .schemas import (
    ApplicationPack,
    MasterProfile,
    PackCvItem,
    PackCvSection,
    PackDraft,
    PackTailoredCv,
)


def _skills(draft: PackDraft, profile: MasterProfile, notes: list[str]) -> list[str]:
    by_key = {" ".join(skill.lower().split()): skill for skill in profile.basics.skills}
    picked: list[str] = []
    unknown: list[str] = []
    for skill in draft.skillsOrder:
        match = by_key.get(" ".join(skill.lower().split()))
        if match is None:
            unknown.append(skill)
        elif match not in picked:
            picked.append(match)
    if unknown:
        notes.append(
            "Left out skills that are not in your Master Profile: "
            f"{', '.join(unknown)}."
        )
    return picked or list(profile.basics.skills)


def _subtitle(*parts: str) -> str:
    return " · ".join(part for part in parts if part.strip())


def _experience(draft: PackDraft, profile: MasterProfile, notes: list[str]) -> list[PackCvItem]:
    by_id = {item.id: item for item in profile.basics.workExperience}
    items: list[PackCvItem] = []
    used: set[str] = set()
    for pick in draft.experience:
        role = by_id.get(pick.id)
        if role is None or pick.id in used:
            continue
        used.add(pick.id)
        indexes = [
            index for index in dict.fromkeys(pick.highlightIndexes)
            if 0 <= index < len(role.highlights)
        ]
        highlights = [role.highlights[index] for index in indexes] or list(role.highlights)
        items.append(
            PackCvItem(
                title=role.role,
                subtitle=_subtitle(role.company, role.period),
                bullets=[text for text in highlights if text.strip()],
            )
        )
    skipped = [pick.id for pick in draft.experience if pick.id not in by_id]
    if skipped:
        notes.append(
            f"Ignored {len(skipped)} work entr{'y' if len(skipped) == 1 else 'ies'} "
            "Gemini named that are not in your Master Profile."
        )
    return items


def _projects(draft: PackDraft, profile: MasterProfile) -> list[PackCvItem]:
    by_id = {item.id: item for item in profile.onlinePresence.projects}
    items: list[PackCvItem] = []
    for project_id in dict.fromkeys(draft.projectIds):
        project = by_id.get(project_id)
        if project is None:
            continue
        bullets = [text for text in (project.summary, project.url) if text.strip()]
        items.append(
            PackCvItem(
                title=project.name,
                subtitle=_subtitle(project.stack, project.period),
                bullets=bullets,
            )
        )
    return items


def _education(draft: PackDraft, profile: MasterProfile) -> list[PackCvItem]:
    by_id = {item.id: item for item in profile.basics.education}
    items: list[PackCvItem] = []
    for education_id in dict.fromkeys(draft.educationIds):
        entry = by_id.get(education_id)
        if entry is None:
            continue
        items.append(
            PackCvItem(
                title=entry.degree,
                subtitle=_subtitle(entry.institution, entry.period),
                bullets=[entry.details] if entry.details.strip() else [],
            )
        )
    return items


SECTION_HEADINGS = {
    "experience": "Experience",
    "projects": "Projects",
    "education": "Education",
}


def build_pack(draft: PackDraft, profile: MasterProfile) -> tuple[ApplicationPack, list[str]]:
    notes: list[str] = []
    built = {
        "experience": _experience(draft, profile, notes),
        "projects": _projects(draft, profile),
        "education": _education(draft, profile),
    }
    order = list(dict.fromkeys([*draft.sectionOrder, "experience", "projects", "education"]))
    sections = [
        PackCvSection(heading=SECTION_HEADINGS[key], items=built[key])
        for key in order
        if built[key]
    ]
    pack = ApplicationPack(
        overview=draft.overview,
        fitSummary=draft.fitSummary,
        whatToExpect=draft.whatToExpect,
        tailoredCv=PackTailoredCv(
            summary=draft.summary.strip(),
            skillsOrder=_skills(draft, profile, notes),
            sections=sections,
        ),
        coverLetter=draft.coverLetter.strip(),
    )
    return pack, notes
