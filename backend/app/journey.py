"""Digital Journey: check-in timing, Eddie's own records, and the trail text
the roadmap is built from. Nothing here runs unless the user opens the screen
or taps a button."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import ApplicationPackRecord, JobRecord, PortfolioBrief, PresenceCheck, SearchUsage
from .schemas import JourneyNote, JourneyRecord, MasterProfile

CHECK_IN_HOUR = 18
FRIDAY = 4
SNOOZE_SECONDS = 3 * 60 * 60
RECORD_LIMIT = 40
MAX_OFFSET_MINUTES = 14 * 60


def clamp_offset(utc_offset_minutes: int) -> int:
    return max(-MAX_OFFSET_MINUTES, min(MAX_OFFSET_MINUTES, utc_offset_minutes))


def next_check_in(frequency: str, anchor: int, utc_offset_minutes: int) -> int | None:
    """When the next check-in is due, in the user's own time.

    End of day is 6 pm. End of week is Friday at 6 pm. Every two weeks is the
    first Friday at 6 pm that is at least a week after the last check-in.
    """
    if frequency == "off":
        return None
    zone = timezone(timedelta(minutes=clamp_offset(utc_offset_minutes)))
    start = datetime.fromtimestamp(anchor, zone)
    if frequency == "two-weeks":
        start += timedelta(days=7)
    due = start.replace(hour=CHECK_IN_HOUR, minute=0, second=0, microsecond=0)
    if due <= start:
        due += timedelta(days=1)
    if frequency in ("week", "two-weeks"):
        due += timedelta(days=(FRIDAY - due.weekday()) % 7)
    return int(due.timestamp())


def check_in_due(
    frequency: str, anchor: int, snooze_until: int | None, now: int, utc_offset_minutes: int
) -> bool:
    due_at = next_check_in(frequency, anchor, utc_offset_minutes)
    return due_at is not None and now >= due_at and now >= (snooze_until or 0)


def local_date(now: int, utc_offset_minutes: int) -> str:
    zone = timezone(timedelta(minutes=clamp_offset(utc_offset_minutes)))
    return datetime.fromtimestamp(now, zone).date().isoformat()


def eddie_records(db: Session, user_id: str) -> list[JourneyRecord]:
    """What Eddie has recorded doing for the user, newest first."""
    records: list[JourneyRecord] = []
    searches = db.execute(
        select(SearchUsage.searched_at, func.count())
        .where(SearchUsage.user_id == user_id)
        .group_by(SearchUsage.searched_at)
        .order_by(SearchUsage.searched_at.desc())
        .limit(RECORD_LIMIT)
    ).all()
    for searched_at, requests in searches:
        noun = "request" if requests == 1 else "requests"
        records.append(JourneyRecord(at=searched_at, kind="search",
                                     text=f"Searched for jobs ({requests} JSearch {noun})"))

    packs = db.execute(
        select(ApplicationPackRecord.job_id, ApplicationPackRecord.generated_at)
        .where(ApplicationPackRecord.user_id == user_id)
        .order_by(ApplicationPackRecord.generated_at.desc())
        .limit(RECORD_LIMIT)
    ).all()
    jobs = {
        job.external_id: job.data
        for job in db.scalars(
            select(JobRecord).where(
                JobRecord.user_id == user_id,
                JobRecord.external_id.in_([job_id for job_id, _ in packs]),
            )
        )
    }
    for job_id, generated_at in packs:
        job = jobs.get(job_id, {})
        title = job.get("roleTitle") or "a job"
        company = f" at {job['company']}" if job.get("company") else ""
        records.append(JourneyRecord(at=generated_at, kind="pack",
                                     text=f"Application pack prepared for {title}{company}"))

    for check in db.scalars(select(PresenceCheck).where(PresenceCheck.user_id == user_id)):
        records.append(JourneyRecord(at=check.checked_at, kind="presence",
                                     text=f"Presence Check of {check.label}"))
    brief = db.get(PortfolioBrief, user_id)
    if brief and brief.generated_at:
        records.append(JourneyRecord(at=brief.generated_at, kind="portfolio",
                                     text="Portfolio context.md written"))
    records.sort(key=lambda record: record.at, reverse=True)
    return records[:RECORD_LIMIT]


def _when(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, timezone.utc).date().isoformat()


def trail_for_prompt(
    profile: MasterProfile,
    notes: list[JourneyNote],
    records: list[JourneyRecord],
    github_facts: list[str],
) -> str:
    """The recorded trail as plain text. The roadmap may only build on this."""
    basics = profile.basics
    lines = ["WHERE THEY HAVE BEEN"]
    for job in basics.workExperience:
        lines.append(f"- Work: {job.role} at {job.company} ({job.period or 'no dates'})")
    for item in basics.education:
        lines.append(f"- Education: {item.degree} at {item.institution} ({item.period or 'no dates'})")
    for project in profile.onlinePresence.projects:
        stack = f", built with {project.stack}" if project.stack else ""
        lines.append(f"- Project: {project.name}{stack}: {project.summary or 'no description'}")
    if basics.skills:
        lines.append("- Skills: " + ", ".join(basics.skills))
    if github_facts:
        lines.append("- GitHub snapshot:")
        lines += [f"  - {fact}" for fact in github_facts]

    lines.append("\nWHAT THEY HAVE DONE ABOUT IT")
    if not notes and not records:
        lines.append("- Nothing recorded yet.")
    for note in notes:
        tag = f" [{note.tag}]" if note.tag else ""
        lines.append(f"- {note.date}{tag}: {note.text}")
    for record in records:
        lines.append(f"- {_when(record.at)}: {record.text}")

    lines.append("\nWHERE THEY ARE HEADED")
    lines.append(f"- Learning: {profile.direction.learning.strip() or 'not written yet'}")
    lines.append(f"- Aspirations: {profile.direction.aspirations.strip() or 'not written yet'}")
    return "\n".join(lines)
