from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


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


class EducationItem(StrictModel):
    id: str
    institution: str
    degree: str
    period: str
    details: str


class ExperienceItem(StrictModel):
    id: str
    role: str
    company: str
    period: str
    highlights: list[str]


class ProjectItem(StrictModel):
    id: str
    name: str
    summary: str
    url: str
    stack: str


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


class JobSearchResponse(StrictModel):
    jobs: list[JobSearchResult]
    searchedSources: list[str]
    searchesUsed: int = Field(ge=0)
    searchesLimit: int = Field(ge=1)


class FitScore(StrictModel):
    score: int = Field(ge=0, le=100)
    reason: str = Field(min_length=1, max_length=240)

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


class PackGenerateRequest(StrictModel):
    includeCoverLetter: bool = False


class ApplicationPackResponse(StrictModel):
    jobId: str
    includeCoverLetter: bool
    generatedAt: int = Field(ge=0)
    pack: ApplicationPack
    cvPdfUrl: str
    coverLetterPdfUrl: str | None = None


class ScoredJob(JobSearchResult):
    fitScore: int = Field(ge=0, le=100)
    fitReason: str
    passes: bool
    packReady: bool = False
    applicationPack: ApplicationPack | None = None


class JobFeedResponse(StrictModel):
    applications: list[ScoredJob]
    secondLook: list[ScoredJob]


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
