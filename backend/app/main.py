import os
import time
import re
from io import BytesIO
from collections.abc import Iterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, File, HTTPException, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from .database import Base, SessionLocal, engine
from .models import (
    ApplicationPackRecord,
    JobRecord,
    SearchUsage,
    User,
    UserPreferences,
    UserProfile,
)
from .schemas import (
    ApplicationPack,
    ApplicationPackResponse,
    LoginRequest,
    CvParseDiff,
    CvProfileExtraction,
    JobFeedResponse,
    JobSearchResponse,
    JobSearchResult,
    MasterProfile,
    PackGenerateRequest,
    RegisterRequest,
    ScoredJob,
    TokenResponse,
    UserResponse,
    WorkPreferences,
    WorkspaceResponse,
    WorkspaceUpdate,
    empty_preferences,
    empty_profile,
)
from .job_search import JobSearchError, search_jsearch_jobs
from .model_calls import (
    ModelCallError,
    create_application_pack,
    extract_cv_profile,
    score_job_fit,
)
from .pdfs import create_cover_letter_pdf, create_cv_pdf
from .security import (
    create_access_token,
    decode_access_token,
    ensure_auth_configured,
    hash_password,
    verify_password,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title="Eddie API", version="1.0.0", lifespan=lifespan)
cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://localhost:5173"
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "PUT", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

bearer_scheme = HTTPBearer(auto_error=False)
MAX_CV_BYTES = 5 * 1024 * 1024
MAX_CV_PAGES = 25
MAX_CV_TEXT_CHARS = 60_000
FIT_SCORE_PASS_THRESHOLD = 70


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    credentials: Annotated[
        HTTPAuthorizationCredentials | None, Depends(bearer_scheme)
    ],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user_id = decode_access_token(credentials.credentials)
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session is invalid or has expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
DatabaseSession = Annotated[Session, Depends(get_db)]


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.post(
    "/api/auth/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(payload: RegisterRequest, db: DatabaseSession) -> TokenResponse:
    ensure_auth_configured()
    email = str(payload.email).strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    user = User(
        email=email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
    )
    profile = empty_profile(payload.full_name, email)
    user.profile = UserProfile(data=profile.model_dump(mode="json"))
    user.preferences = UserPreferences(data=empty_preferences().model_dump(mode="json"))
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc
    db.refresh(user)
    return TokenResponse(access_token=create_access_token(user.id))


@app.post("/api/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: DatabaseSession) -> TokenResponse:
    email = str(payload.email).strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email or password is incorrect.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return TokenResponse(access_token=create_access_token(user.id))


@app.get("/api/auth/me", response_model=UserResponse)
def read_current_user(user: CurrentUser) -> UserResponse:
    return UserResponse(email=user.email, full_name=user.full_name)


@app.get("/api/workspace", response_model=WorkspaceResponse)
def read_workspace(user: CurrentUser) -> WorkspaceResponse:
    return WorkspaceResponse(
        profile=MasterProfile.model_validate(user.profile.data),
        preferences=WorkPreferences.model_validate(user.preferences.data),
    )


@app.put("/api/workspace", response_model=WorkspaceResponse)
def save_workspace(
    payload: WorkspaceUpdate,
    user: CurrentUser,
    db: DatabaseSession,
) -> WorkspaceResponse:
    profile_data = payload.profile.model_dump(mode="json")
    profile_data["email"] = user.email
    profile_record = db.get(UserProfile, user.id)
    preferences_record = db.get(UserPreferences, user.id)
    if profile_record is None or preferences_record is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Your profile storage is unavailable. Please contact support.",
        )

    profile_record.data = profile_data
    preferences_record.data = payload.preferences.model_dump(mode="json")
    user.full_name = payload.profile.fullName
    db.commit()
    return WorkspaceResponse(
        profile=MasterProfile.model_validate(profile_data),
        preferences=payload.preferences,
    )


@app.get("/api/profile", response_model=MasterProfile)
def read_profile(user: CurrentUser) -> MasterProfile:
    return MasterProfile.model_validate(user.profile.data)


@app.put("/api/profile", response_model=MasterProfile)
def save_profile(
    payload: MasterProfile,
    user: CurrentUser,
    db: DatabaseSession,
) -> MasterProfile:
    data = payload.model_dump(mode="json")
    data["email"] = user.email
    profile_record = db.get(UserProfile, user.id)
    if profile_record is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Your profile storage is unavailable. Please contact support.",
        )
    profile_record.data = data
    user.full_name = payload.fullName
    db.commit()
    return MasterProfile.model_validate(data)


@app.get("/api/preferences", response_model=WorkPreferences)
def read_preferences(user: CurrentUser) -> WorkPreferences:
    return WorkPreferences.model_validate(user.preferences.data)


@app.put("/api/preferences", response_model=WorkPreferences)
def save_preferences(
    payload: WorkPreferences,
    user: CurrentUser,
    db: DatabaseSession,
) -> WorkPreferences:
    preferences_record = db.get(UserPreferences, user.id)
    if preferences_record is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Your preference storage is unavailable. Please contact support.",
        )
    preferences_record.data = payload.model_dump(mode="json")
    db.commit()
    return payload


@app.post("/api/jobs/search", response_model=JobSearchResponse)
def search_jobs(
    user: CurrentUser,
    db: DatabaseSession,
) -> JobSearchResponse:
    profile = MasterProfile.model_validate(user.profile.data)
    preferences = WorkPreferences.model_validate(user.preferences.data)

    if not preferences.rolesWanted:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Add at least one role you want before Eddie searches.",
        )
    if not preferences.preferredSources:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Choose at least one job source before Eddie searches.",
        )

    period_seconds = (
        3600 if preferences.searchLimit.period == "hour" else 86400
    )
    now = int(time.time())
    searches_used = db.scalar(
        select(func.count())
        .select_from(SearchUsage)
        .where(
            SearchUsage.user_id == user.id,
            SearchUsage.searched_at >= now - period_seconds,
        )
    ) or 0
    if searches_used >= preferences.searchLimit.count:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Your search limit is {preferences.searchLimit.count} per "
            f"{preferences.searchLimit.period}. Try again when the period resets.",
        )

    try:
        jobs = search_jsearch_jobs(
            roles=preferences.rolesWanted,
            profile_location=profile.location,
            preferred_sources=preferences.preferredSources,
        )
    except JobSearchError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    if jobs:
        external_ids = [job.id for job in jobs]
        existing_records = db.scalars(
            select(JobRecord).where(
                JobRecord.user_id == user.id,
                JobRecord.external_id.in_(external_ids),
            )
        ).all()
        existing_ids = {record.external_id for record in existing_records}
        db.add_all(
            [
                JobRecord(
                    user_id=user.id,
                    external_id=job.id,
                    data=job.model_dump(mode="json"),
                )
                for job in jobs
                if job.id not in existing_ids
            ]
        )

    db.add(SearchUsage(user_id=user.id, searched_at=now))
    db.commit()
    return JobSearchResponse(
        jobs=jobs,
        searchedSources=preferences.preferredSources,
        searchesUsed=searches_used + 1,
        searchesLimit=preferences.searchLimit.count,
    )


def _to_scored_job(
    record: JobRecord,
    pack_record: ApplicationPackRecord | None,
) -> ScoredJob:
    if (
        record.fit_score is None
        or record.fit_reason is None
        or record.passes is None
    ):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="A scored job is missing its fit result. Please try again.",
        )
    job = JobSearchResult.model_validate(record.data)
    application_pack = (
        ApplicationPack.model_validate(pack_record.data)
        if pack_record is not None
        else None
    )
    return ScoredJob(
        **job.model_dump(mode="json"),
        fitScore=record.fit_score,
        fitReason=record.fit_reason,
        passes=record.passes,
        packReady=pack_record is not None,
        applicationPack=application_pack,
    )


def _read_job_feed(user_id: str, db: Session) -> JobFeedResponse:
    records = db.scalars(
        select(JobRecord)
        .where(
            JobRecord.user_id == user_id,
            JobRecord.scored_at.is_not(None),
        )
        .order_by(JobRecord.scored_at.desc(), JobRecord.id.desc())
    ).all()
    pack_records = db.scalars(
        select(ApplicationPackRecord).where(
            ApplicationPackRecord.user_id == user_id
        )
    ).all()
    pack_by_job = {pack.job_id: pack for pack in pack_records}
    scored_jobs = [
        _to_scored_job(record, pack_by_job.get(record.external_id))
        for record in records
    ]
    return JobFeedResponse(
        applications=[job for job in scored_jobs if job.passes],
        secondLook=[job for job in scored_jobs if not job.passes],
    )


@app.get("/api/jobs/feed", response_model=JobFeedResponse)
def read_job_feed(
    user: CurrentUser,
    db: DatabaseSession,
) -> JobFeedResponse:
    return _read_job_feed(user.id, db)


@app.post("/api/jobs/score", response_model=JobFeedResponse)
def score_jobs(
    user: CurrentUser,
    db: DatabaseSession,
) -> JobFeedResponse:
    profile = MasterProfile.model_validate(user.profile.data)
    preferences = WorkPreferences.model_validate(user.preferences.data)
    records = db.scalars(
        select(JobRecord)
        .where(
            JobRecord.user_id == user.id,
            JobRecord.scored_at.is_(None),
        )
        .order_by(JobRecord.id)
    ).all()

    for record in records:
        job = JobSearchResult.model_validate(record.data)
        try:
            result = score_job_fit(profile, preferences, job)
        except ModelCallError as exc:
            raise HTTPException(
                status_code=exc.status_code,
                detail=str(exc),
            ) from exc

        record.fit_score = result.score
        record.fit_reason = result.reason
        record.passes = result.score >= FIT_SCORE_PASS_THRESHOLD
        record.scored_at = int(time.time())
        db.commit()

    return _read_job_feed(user.id, db)


def _pack_response(
    job_id: str,
    record: ApplicationPackRecord,
) -> ApplicationPackResponse:
    safe_job_id = re.sub(r"[^a-zA-Z0-9_-]", "_", job_id)
    return ApplicationPackResponse(
        jobId=job_id,
        includeCoverLetter=record.include_cover_letter,
        generatedAt=record.generated_at,
        pack=ApplicationPack.model_validate(record.data),
        cvPdfUrl=f"/api/jobs/{safe_job_id}/cv.pdf",
        coverLetterPdfUrl=(
            f"/api/jobs/{safe_job_id}/cover-letter.pdf"
            if record.include_cover_letter
            else None
        ),
    )


def _get_owned_job_record(
    job_id: str,
    user_id: str,
    db: Session,
) -> JobRecord:
    record = db.scalar(
        select(JobRecord).where(
            JobRecord.user_id == user_id,
            JobRecord.external_id == job_id,
        )
    )
    if record is None or not record.passes:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This fitting job could not be found.",
        )
    return record


def _get_owned_pack_record(
    job_id: str,
    user_id: str,
    db: Session,
) -> ApplicationPackRecord:
    record = db.scalar(
        select(ApplicationPackRecord).where(
            ApplicationPackRecord.user_id == user_id,
            ApplicationPackRecord.job_id == job_id,
        )
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No application pack has been generated for this job yet.",
        )
    return record


@app.post("/api/jobs/{job_id}/pack", response_model=ApplicationPackResponse)
def generate_application_pack(
    job_id: str,
    payload: PackGenerateRequest,
    user: CurrentUser,
    db: DatabaseSession,
) -> ApplicationPackResponse:
    existing = db.scalar(
        select(ApplicationPackRecord).where(
            ApplicationPackRecord.user_id == user.id,
            ApplicationPackRecord.job_id == job_id,
        )
    )
    if existing is not None:
        return _pack_response(job_id, existing)

    job_record = _get_owned_job_record(job_id, user.id, db)
    profile = MasterProfile.model_validate(user.profile.data)
    preferences = WorkPreferences.model_validate(user.preferences.data)
    job = JobSearchResult.model_validate(job_record.data)
    if job_record.fit_score is None or job_record.fit_reason is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This job has not been scored yet.",
        )

    try:
        pack = create_application_pack(
            profile=profile,
            preferences=preferences,
            job=job,
            fit_score=job_record.fit_score,
            fit_reason=job_record.fit_reason,
            include_cover_letter=payload.includeCoverLetter,
        )
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    cv_pdf = create_cv_pdf(profile, job, pack)
    cover_letter_pdf = (
        create_cover_letter_pdf(profile, job, pack)
        if payload.includeCoverLetter and pack.coverLetter
        else None
    )
    record = ApplicationPackRecord(
        user_id=user.id,
        job_id=job_id,
        data=pack.model_dump(mode="json"),
        include_cover_letter=payload.includeCoverLetter,
        cv_pdf=cv_pdf,
        cover_letter_pdf=cover_letter_pdf,
        generated_at=int(time.time()),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return _pack_response(job_id, record)


@app.get("/api/jobs/{job_id}/pack", response_model=ApplicationPackResponse)
def read_application_pack(
    job_id: str,
    user: CurrentUser,
    db: DatabaseSession,
) -> ApplicationPackResponse:
    record = _get_owned_pack_record(job_id, user.id, db)
    return _pack_response(job_id, record)


@app.put("/api/jobs/{job_id}/pack", response_model=ApplicationPackResponse)
def save_application_pack(
    job_id: str,
    payload: ApplicationPack,
    user: CurrentUser,
    db: DatabaseSession,
) -> ApplicationPackResponse:
    job_record = _get_owned_job_record(job_id, user.id, db)
    record = _get_owned_pack_record(job_id, user.id, db)
    profile = MasterProfile.model_validate(user.profile.data)
    job = JobSearchResult.model_validate(job_record.data)

    record.data = payload.model_dump(mode="json")
    record.cv_pdf = create_cv_pdf(profile, job, payload)
    record.cover_letter_pdf = (
        create_cover_letter_pdf(profile, job, payload)
        if record.include_cover_letter and payload.coverLetter
        else None
    )
    db.commit()
    db.refresh(record)
    return _pack_response(job_id, record)


@app.get("/api/jobs/{job_id}/cv.pdf")
def download_cv_pdf(
    job_id: str,
    user: CurrentUser,
    db: DatabaseSession,
) -> Response:
    record = _get_owned_pack_record(job_id, user.id, db)
    safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", job_id)
    return Response(
        content=record.cv_pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="eddie-{safe_name}-cv.pdf"'
        },
    )


@app.get("/api/jobs/{job_id}/cover-letter.pdf")
def download_cover_letter_pdf(
    job_id: str,
    user: CurrentUser,
    db: DatabaseSession,
) -> Response:
    record = _get_owned_pack_record(job_id, user.id, db)
    if record.cover_letter_pdf is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="A cover letter was not requested for this application pack.",
        )
    safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", job_id)
    return Response(
        content=record.cover_letter_pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="eddie-{safe_name}-cover-letter.pdf"'
            )
        },
    )


def extract_pdf_text(pdf_bytes: bytes) -> str:
    try:
        reader = PdfReader(BytesIO(pdf_bytes))
        if len(reader.pages) > MAX_CV_PAGES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Please upload a PDF with {MAX_CV_PAGES} pages or fewer.",
            )
        text = "\n".join(
            page.extract_text() or "" for page in reader.pages
        ).strip()
    except PdfReadError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This PDF could not be read. Please upload a text-readable PDF.",
        ) from exc

    if not text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="No readable text was found in this PDF. Please upload a text-based CV.",
        )
    return text[:MAX_CV_TEXT_CHARS]


def merge_cv_extraction(
    current_profile: MasterProfile,
    extraction: CvProfileExtraction,
) -> MasterProfile:
    profile_data = current_profile.model_dump(mode="json")
    profile_data.update(
        {
            "fullName": extraction.fullName or current_profile.fullName,
            "headline": extraction.headline,
            "location": extraction.location,
            "basics": extraction.basics.model_dump(mode="json"),
            "onlinePresence": extraction.onlinePresence.model_dump(mode="json"),
            "direction": extraction.direction.model_dump(mode="json"),
        }
    )
    return MasterProfile.model_validate(profile_data)


@app.post("/api/cv/parse", response_model=CvParseDiff)
async def parse_cv(
    file: Annotated[UploadFile, File()],
    user: CurrentUser,
) -> CvParseDiff:
    filename = file.filename or "uploaded-cv.pdf"
    if (
        file.content_type != "application/pdf"
        and not filename.lower().endswith(".pdf")
    ):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Please upload a PDF file.",
        )

    pdf_bytes = await file.read(MAX_CV_BYTES + 1)
    if len(pdf_bytes) > MAX_CV_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Please upload a PDF smaller than 5 MB.",
        )
    if not pdf_bytes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This PDF is empty. Please choose another file.",
        )

    cv_text = extract_pdf_text(pdf_bytes)
    try:
        extraction = extract_cv_profile(cv_text)
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    proposed_profile = merge_cv_extraction(
        MasterProfile.model_validate(user.profile.data),
        extraction,
    )
    detected_items = (
        len(extraction.basics.education)
        + len(extraction.basics.workExperience)
        + len(extraction.basics.skills)
        + len(extraction.onlinePresence.projects)
    )
    return CvParseDiff(
        fileName=filename,
        detectedItemsCount=detected_items,
        notes=[
            f"Sorted {len(extraction.basics.workExperience)} work roles and "
            f"{len(extraction.basics.education)} education entries into Basics.",
            f"Detected {len(extraction.basics.skills)} skills.",
            f"Matched {len(extraction.onlinePresence.projects)} projects into "
            "Online Presence & Proof.",
            "Kept your existing personal stories and writing voice untouched.",
        ],
        proposedProfile=proposed_profile,
    )
