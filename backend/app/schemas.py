import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


PERIOD_SEPARATOR = re.compile(r"\s*(?:–|—|-|\bto\b|\buntil\b)\s*", re.IGNORECASE)


def split_period(period: str) -> tuple[str, str]:
    """Split a legacy "2019 – 2023" style period into start and end."""
    period = " ".join(period.split())
    if not period:
        return "", ""
    parts = PERIOD_SEPARATOR.split(period, maxsplit=1)
    if len(parts) == 2:
        return parts[0].strip(), parts[1].strip()
    return period, ""


def format_period(start: str, end: str) -> str:
    start, end = start.strip(), end.strip()
    if start and end:
        return f"{start} – {end}"
    return start or end


class DatedItem(StrictModel):
    startDate: str = ""
    endDate: str = ""

    @model_validator(mode="before")
    @classmethod
    def accept_legacy_period(cls, data: Any) -> Any:
        if isinstance(data, dict) and "period" in data:
            data = dict(data)
            period = data.pop("period") or ""
            if not data.get("startDate") and not data.get("endDate"):
                data["startDate"], data["endDate"] = split_period(str(period))
        return data

    @property
    def period(self) -> str:
        return format_period(self.startDate, self.endDate)


class RegisterRequest(StrictModel):
    full_name: str = Field(min_length=1, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def strip_full_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Your name is required.")
        return value


class LoginRequest(StrictModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(StrictModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"


class EducationItem(DatedItem):
    id: str
    institution: str
    degree: str
    details: str = ""


class ExperienceItem(DatedItem):
    id: str
    role: str
    company: str
    highlights: list[str] = Field(default_factory=list)


class ProjectItem(DatedItem):
    id: str
    name: str
    summary: str = ""
    url: str = ""
    stack: str = ""


class PersonalStory(StrictModel):
    id: str
    title: str
    story: str


class OtherLink(StrictModel):
    id: str
    label: str
    url: str


class ProfileBasics(StrictModel):
    bio: str
    education: list[EducationItem]
    workExperience: list[ExperienceItem]
    skills: list[str]


class OnlinePresence(StrictModel):
    github: str
    portfolio: str
    otherLinks: list[OtherLink]
    projects: list[ProjectItem]


class Direction(StrictModel):
    learning: str
    aspirations: str


class PersonalDetails(StrictModel):
    stories: list[PersonalStory]
    writingVoice: str


class MasterProfile(StrictModel):
    fullName: str
    headline: str
    location: str
    email: EmailStr
    avatarUrl: str
    basics: ProfileBasics
    onlinePresence: OnlinePresence
    direction: Direction
    personal: PersonalDetails


class CvProfileExtraction(StrictModel):
    fullName: str
    headline: str
    location: str
    basics: ProfileBasics
    onlinePresence: OnlinePresence
    direction: Direction


class CvParseDiff(StrictModel):
    fileName: str
    detectedItemsCount: int = Field(ge=0)
    notes: list[str]
    proposedProfile: MasterProfile


class ApplicationLimit(StrictModel):
    count: int = Field(ge=1, le=25)
    period: Literal["day", "hour"]


class SearchLimit(StrictModel):
    count: int = Field(ge=1, le=25)
    period: Literal["day", "hour"]


EmploymentType = Literal["FULLTIME", "PARTTIME", "CONTRACTOR", "INTERN"]
ExperienceRequirement = Literal[
    "under_3_years_experience", "more_than_3_years_experience", "no_experience", "no_degree"
]


class SearchFilters(StrictModel):
    """JSearch search-v2 filters, passed straight through as request parameters."""

    workMode: Literal["any", "remote", "onsite"] = "any"
    employmentTypes: list[EmploymentType] = Field(default_factory=list)
    datePosted: Literal["all", "today", "3days", "week", "month"] = "month"
    country: str = ""
    radiusKm: int | None = Field(default=None, ge=1, le=500)
    excludedPublishers: list[str] = Field(default_factory=list)
    experience: list[ExperienceRequirement] = Field(default_factory=list)

    @field_validator("country")
    @classmethod
    def country_code(cls, value: str) -> str:
        value = value.strip().lower()
        if value and not re.fullmatch(r"[a-z]{2}", value):
            raise ValueError("Use a two-letter country code, such as ng or gb.")
        return value

    @field_validator("excludedPublishers")
    @classmethod
    def clean_publishers(cls, value: list[str]) -> list[str]:
        return list(dict.fromkeys(name.strip() for name in value if name.strip()))


class WorkPreferences(StrictModel):
    rolesWanted: list[str]
    rolesAvoided: list[str]
    into: list[str]
    notInto: list[str]
    preferredSources: list[str]
    applicationLimit: ApplicationLimit
    searchLimit: SearchLimit = Field(
        default_factory=lambda: SearchLimit(count=10, period="hour")
    )
    searchFilters: SearchFilters = Field(default_factory=SearchFilters)
    reviewBeforeSend: bool


class WorkspaceResponse(StrictModel):
    profile: MasterProfile
    preferences: WorkPreferences


class WorkspaceUpdate(WorkspaceResponse):
    pass


class UserResponse(StrictModel):
    email: EmailStr
    full_name: str


class JobSearchResult(StrictModel):
    id: str
    roleTitle: str
    company: str
    location: str
    source: str
    compensation: str
    foundAt: str
    jobSummary: str
    applyUrl: str
    sourceMatched: bool = True


class StoredJob(JobSearchResult):
    description: str = ""
    # Set when scoring finds the job is in another line of work. Such jobs are
    # kept, so they are not scored again, but never shown.
    unrelated: bool = False

    def public(self) -> JobSearchResult:
        return JobSearchResult.model_validate(
            self.model_dump(mode="json", exclude={"description", "unrelated"})
        )

    def full_description(self) -> str:
        return self.description.strip() or self.jobSummary


class JobSearchResponse(StrictModel):
    jobs: list[JobSearchResult]
    newCount: int = Field(default=0, ge=0)
    searchedSources: list[str]
    searchesUsed: int = Field(ge=0)
    searchesLimit: int = Field(ge=1)
    notice: str | None = None


class FitScore(StrictModel):
    score: int = Field(ge=0, le=100)
    reason: str = Field(min_length=1, max_length=240)
    sameField: bool = True

    @field_validator("reason")
    @classmethod
    def make_reason_one_line(cls, value: str) -> str:
        reason = " ".join(value.split())
        if not reason:
            raise ValueError("A fit reason is required.")
        return reason


class PackCvItem(StrictModel):
    title: str
    subtitle: str = ""
    bullets: list[str]


class PackCvSection(StrictModel):
    heading: str
    items: list[PackCvItem]


class PackTailoredCv(StrictModel):
    summary: str
    skillsOrder: list[str]
    sections: list[PackCvSection]


class PackFitSummary(StrictModel):
    matches: list[str]
    skillGaps: list[str]


class ApplicationPack(StrictModel):
    overview: str
    fitSummary: PackFitSummary
    whatToExpect: list[str]
    tailoredCv: PackTailoredCv
    coverLetter: str = ""
    emailTo: str = ""
    emailSubject: str = ""
    emailBody: str = ""


class PackExperiencePick(StrictModel):
    id: str
    highlightIndexes: list[int] = Field(default_factory=list)


class PackDraft(StrictModel):
    """What Gemini returns. Profile entries are picked by id, not rewritten;
    the backend builds the CV sections from the profile itself."""

    overview: str
    fitSummary: PackFitSummary
    whatToExpect: list[str]
    summary: str
    skillsOrder: list[str]
    sectionOrder: list[Literal["experience", "projects", "education"]] = Field(
        default_factory=lambda: ["experience", "projects", "education"]
    )
    experience: list[PackExperiencePick]
    projectIds: list[str]
    educationIds: list[str]
    coverLetter: str = ""
    emailSubject: str = ""
    emailBody: str = ""


class CoverLetterDraft(StrictModel):
    coverLetter: str


class PackGenerateRequest(StrictModel):
    includeCoverLetter: bool = False
    regenerate: bool = False


class ApplicationPackResponse(StrictModel):
    jobId: str
    includeCoverLetter: bool
    generatedAt: int = Field(ge=0)
    pack: ApplicationPack
    cvPdfUrl: str
    coverLetterPdfUrl: str | None = None
    reviewNotes: list[str] = Field(default_factory=list)
    notice: str | None = None


class ScoredJob(JobSearchResult):
    fitScore: int = Field(ge=0, le=100)
    fitReason: str
    passes: bool
    packReady: bool = False
    applicationPack: ApplicationPack | None = None
    cvPdfUrl: str | None = None
    coverLetterPdfUrl: str | None = None
    reviewNotes: list[str] = Field(default_factory=list)


class JobFeedResponse(StrictModel):
    applications: list[ScoredJob]
    secondLook: list[ScoredJob]
    unrelatedCount: int = Field(default=0, ge=0)
    scoredNow: int = Field(default=0, ge=0)
    remainingToScore: int = Field(default=0, ge=0)
    notice: str | None = None


class PortfolioAnswers(StrictModel):
    audience: Literal["recruiters", "clients", "both"]
    vibe: str = Field(min_length=1, max_length=300)
    projectIds: list[str] = Field(default_factory=list, max_length=3)
    colors: str = Field(default="", max_length=300)
    fonts: str = Field(default="", max_length=300)
    referenceSites: str = Field(default="", max_length=600)
    leaveOut: str = Field(default="", max_length=600)

    @field_validator("vibe", "colors", "fonts", "referenceSites", "leaveOut", mode="before")
    @classmethod
    def tidy(cls, value: Any) -> Any:
        return " ".join(value.split()) if isinstance(value, str) else value

    @field_validator("projectIds")
    @classmethod
    def unique_projects(cls, value: list[str]) -> list[str]:
        return list(dict.fromkeys(value))


class PortfolioPage(StrictModel):
    name: str
    sections: list[str]


class PortfolioDraft(StrictModel):
    """The parts of context.md that Gemini writes. Facts are added by code."""

    purpose: str = Field(min_length=1)
    designDirection: list[str]
    pages: list[PortfolioPage]
    about: str = Field(min_length=1)
    leftOutSections: list[Literal["skills", "experience", "education"]] = Field(
        default_factory=list
    )
    leftOutIds: list[str] = Field(default_factory=list)
    leftOutSkills: list[str] = Field(default_factory=list)


class PortfolioGenerateRequest(StrictModel):
    regenerate: bool = False


class PortfolioResponse(StrictModel):
    answers: PortfolioAnswers | None = None
    content: str = ""
    notes: list[str] = Field(default_factory=list)
    generatedAt: int | None = None


class PresenceIssueFound(StrictModel):
    """One problem found in a review, with any quick fix filled in already."""

    problem: str = Field(min_length=1)
    quickFix: str
    canDraft: bool
    draftKind: str
    draftTarget: str


class PresenceReview(StrictModel):
    """What Gemini returns for one source."""

    summary: str = Field(min_length=1)
    matches: list[str]
    issues: list[PresenceIssueFound]
    fixes: list[str]


class PresenceFixDraft(StrictModel):
    """What Gemini returns when the user taps Fix on one problem."""

    suggestion: str = Field(min_length=1)
    extras: list[str]
    tip: str


class PresenceFix(PresenceFixDraft):
    notes: list[str] = Field(default_factory=list)
    generatedAt: int


class PresenceIssue(PresenceIssueFound):
    draft: PresenceFix | None = None


class PresenceResult(StrictModel):
    summary: str
    matches: list[str]
    # Reviews saved before problems came with fixes only have plain gaps.
    gaps: list[str] = Field(default_factory=list)
    issues: list[PresenceIssue] = Field(default_factory=list)
    fixes: list[str]
    facts: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class PresenceFixRequest(StrictModel):
    key: str = Field(min_length=1, max_length=300)
    issue: int = Field(ge=0)
    regenerate: bool = False


class PresenceCheckRequest(StrictModel):
    key: str = Field(min_length=1, max_length=300)
    label: str = Field(default="", max_length=60)
    text: str = Field(default="", max_length=6_000)


class PresenceSource(StrictModel):
    key: str
    kind: Literal["github", "site", "paste"]
    label: str
    target: str = ""
    pastedText: str = ""
    inProfile: bool = True
    review: PresenceResult | None = None
    checkedAt: int | None = None


class PresenceResponse(StrictModel):
    sources: list[PresenceSource]


CheckInFrequency = Literal["day", "week", "two-weeks", "off"]


class JourneyNoteInput(StrictModel):
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    text: str = Field(max_length=1_000)
    tag: str = Field(default="", max_length=40)

    @field_validator("text", "tag")
    @classmethod
    def tidy_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("text")
    @classmethod
    def needs_text(cls, value: str) -> str:
        if not value:
            raise ValueError("Write a few words about what you did.")
        return value


class JourneyNote(JourneyNoteInput):
    id: int
    fromCheckIn: bool = False
    createdAt: int


class JourneyNotes(StrictModel):
    notes: list[JourneyNote]


class JourneyRecord(StrictModel):
    at: int
    kind: Literal["search", "pack", "presence", "portfolio"]
    text: str


class GithubSnapshot(StrictModel):
    username: str
    facts: list[str]
    checkedAt: int


class RoadmapStep(StrictModel):
    title: str = Field(min_length=1)
    why: str
    basedOn: str


class RoadmapDraft(StrictModel):
    """What Gemini returns for "suggest next steps"."""

    summary: str = Field(min_length=1)
    steps: list[RoadmapStep]


class Roadmap(RoadmapDraft):
    notes: list[str] = Field(default_factory=list)
    generatedAt: int


class RoadmapRequest(StrictModel):
    regenerate: bool = False


class CheckInStatus(StrictModel):
    frequency: CheckInFrequency
    due: bool
    nextAt: int | None


class CheckInSetting(StrictModel):
    frequency: CheckInFrequency
    utcOffset: int = 0


class CheckInAnswer(StrictModel):
    action: Literal["note", "skip", "snooze"]
    text: str = Field(default="", max_length=1_000)
    utcOffset: int = 0


class JourneyResponse(StrictModel):
    notes: list[JourneyNote]
    records: list[JourneyRecord]
    github: GithubSnapshot | None
    roadmap: Roadmap | None
    checkIn: CheckInStatus


def empty_profile(full_name: str, email: str) -> MasterProfile:
    return MasterProfile(
        fullName=full_name,
        headline="",
        location="",
        email=email,
        avatarUrl="",
        basics=ProfileBasics(bio="", education=[], workExperience=[], skills=[]),
        onlinePresence=OnlinePresence(github="", portfolio="", otherLinks=[], projects=[]),
        direction=Direction(learning="", aspirations=""),
        personal=PersonalDetails(stories=[], writingVoice=""),
    )


def empty_preferences() -> WorkPreferences:
    return WorkPreferences(
        rolesWanted=[],
        rolesAvoided=[],
        into=[],
        notInto=[],
        preferredSources=[],
        applicationLimit=ApplicationLimit(count=5, period="day"),
        searchLimit=SearchLimit(count=10, period="hour"),
        reviewBeforeSend=True,
    )
