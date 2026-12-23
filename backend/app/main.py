import os
import re
import time
from collections.abc import Iterator
from contextlib import asynccontextmanager
from io import BytesIO
from typing import Annotated
from urllib.parse import quote

from fastapi import (
    Depends,
    FastAPI,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.exception_handlers import (
    http_exception_handler,
    request_validation_exception_handler,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pypdf import PdfReader
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware

from .cv_merge import merge_cv_extraction
from .database import SessionLocal, engine
from .grounding import check_cover_letter_grounding, check_pack_grounding, ungrounded_bits
from .job_search import (
    JobSearchError,
    fetch_job_description,
    plan_searches,
    same_job_keys,
    search_country,
    search_jsearch_jobs,
)
from .logging_setup import configure_logging, get_logger, log_settings_report
from .migrate import run_migrations
from .model_calls import (
    ModelCallError,
    create_application_pack,
    create_cover_letter,
    create_portfolio_draft,
    create_presence_review,
    create_presence_fix,
    create_journey_roadmap,
    extract_cv_profile,
    score_job_fit,
)
from .models import (
    ApplicationPackRecord,
    JobRecord,
    PackUsage,
    PortfolioBrief,
    PresenceCheck,
    JourneyNoteRecord,
    JourneyState,
    SearchUsage,
    User,
    UserPreferences,
    UserProfile,
)
from .pdfs import create_cover_letter_pdf, create_cv_pdf
from .portfolio import build_context, has_enough_to_go_on
from .presence import (
    Source,
    SourceError,
    github_evidence,
    github_username,
    paste_key,
    pasted_evidence,
    profile_sources,
    site_evidence,
)
from .safe_fetch import PageFetchError
from .journey import (
    SNOOZE_SECONDS,
    check_in_due,
    eddie_records,
    local_date,
    next_check_in,
    trail_for_prompt,
)
from .rate_limit import auth_ip_limiter, failed_login_limiter
from .tailoring import application_email, build_pack
from .schemas import (
    ApplicationPack,
    ApplicationPackResponse,
    CvParseDiff,
    JobFeedResponse,
    JobSearchResponse,
    LoginRequest,
    MasterProfile,
    PackGenerateRequest,
    PortfolioAnswers,
    PortfolioGenerateRequest,
    PortfolioResponse,
    PresenceCheckRequest,
    PresenceFix,
    PresenceFixRequest,
    PresenceIssueFound,
    CheckInAnswer,
    CheckInSetting,
    CheckInStatus,
    GithubSnapshot,
    JourneyNote,
    JourneyNoteInput,
    JourneyNotes,
    JourneyResponse,
    Roadmap,
    RoadmapRequest,
    PresenceResponse,
    PresenceResult,
    PresenceSource,
    RegisterRequest,
    ScoredJob,
    StoredJob,
    TokenResponse,
    UserResponse,
    WorkPreferences,
    WorkspaceResponse,
    WorkspaceUpdate,
    empty_preferences,
    empty_profile,
)
from .security import (
    create_access_token,
    decode_access_token,
    ensure_auth_configured,
    hash_password,
    verify_password,
)


configure_logging()
log = get_logger("api")


@asynccontextmanager
async def lifespan(_: FastAPI):
    log_settings_report()
    try:
        run_migrations(engine)
    except Exception:
        log.exception("Database migrations failed at startup")
        raise
    log.info("Database is up to date; Eddie API is ready")
    yield


app = FastAPI(title="Eddie API", version="1.0.0", lifespan=lifespan)


def _user_label(request: Request) -> str:
    return getattr(request.state, "user_id", None) or "anonymous"


class UnhandledErrorMiddleware(BaseHTTPMiddleware):
    """Log anything no route handled and return a safe message.

    Added before CORSMiddleware so CORS stays the outer layer and the browser
    can still read this response.
    """

    async def dispatch(self, request: Request, call_next):
        try:
            return await call_next(request)
        except Exception:
            log.exception(
                "Unhandled error on %s %s (user %s)",
                request.method, request.url.path, _user_label(request),
            )
            return JSONResponse(
                status_code=500,
                content={"detail": "Something went wrong on Eddie’s side. Please try again."},
            )


app.add_middleware(UnhandledErrorMiddleware)


@app.exception_handler(StarletteHTTPException)
async def log_http_exception(request: Request, exc: StarletteHTTPException):
    level = log.warning if exc.status_code >= 429 else log.info
    level(
        "HTTP %s on %s %s (user %s): %s",
        exc.status_code, request.method, request.url.path, _user_label(request), exc.detail,
    )
    return await http_exception_handler(request, exc)


@app.exception_handler(RequestValidationError)
async def log_validation_error(request: Request, exc: RequestValidationError):
    problems = "; ".join(
        f"{'.'.join(str(part) for part in error.get('loc', ()))}: {error.get('msg')}"
        for error in exc.errors()[:10]
    )
    log.info(
        "HTTP 422 on %s %s (user %s): %s",
        request.method, request.url.path, _user_label(request), problems,
    )
    return await request_validation_exception_handler(request, exc)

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
DEFAULT_FIT_SCORE_PASS_THRESHOLD = 40
SCORE_BATCH_SIZE = 10


def fit_pass_threshold() -> int:
    """Score at or above which a job goes to Applications. Set FIT_SCORE_PASS_THRESHOLD to move it."""
    raw = os.getenv("FIT_SCORE_PASS_THRESHOLD", "").strip()
    if not raw:
        return DEFAULT_FIT_SCORE_PASS_THRESHOLD
    try:
        return max(0, min(100, int(raw)))
    except ValueError:
        log.warning(
            "FIT_SCORE_PASS_THRESHOLD=%r is not a whole number; using %d",
            raw, DEFAULT_FIT_SCORE_PASS_THRESHOLD,
        )
        return DEFAULT_FIT_SCORE_PASS_THRESHOLD


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    request: Request,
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
    request.state.user_id = user.id
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
DatabaseSession = Annotated[Session, Depends(get_db)]


def _period_seconds(period: str) -> int:
    return 3600 if period == "hour" else 86400


def _too_many_attempts() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail="Too many sign-in attempts. Please wait a few minutes and try again.",
    )


def _throttle_auth_request(request: Request) -> None:
    client_ip = request.client.host if request.client else "unknown"
    if not auth_ip_limiter.hit(client_ip):
        log.warning("Auth throttle: too many requests from IP %s", client_ip)
        raise _too_many_attempts()


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.post(
    "/api/auth/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    request: Request,
    db: DatabaseSession,
) -> TokenResponse:
    _throttle_auth_request(request)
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
        log.info("Register: duplicate account rejected by the database: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc
    db.refresh(user)
    return TokenResponse(access_token=create_access_token(user.id))


@app.post("/api/auth/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: DatabaseSession,
) -> TokenResponse:
    _throttle_auth_request(request)
    email = str(payload.email).strip().lower()
    if failed_login_limiter.is_blocked(email):
        log.warning("Auth throttle: login locked after repeated failures for one account")
        raise _too_many_attempts()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.password_hash):
        failed_login_limiter.hit(email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email or password is incorrect.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    failed_login_limiter.clear(email)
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


def _searches_used(
    user_id: str, preferences: WorkPreferences, db: Session, now: int
) -> int:
    return db.scalar(
        select(func.count())
        .select_from(SearchUsage)
        .where(
            SearchUsage.user_id == user_id,
            SearchUsage.searched_at
            >= now - _period_seconds(preferences.searchLimit.period),
        )
    ) or 0


def _record_search_usage(db: Session, user_id: str, requests: int, now: int) -> None:
    db.add_all(
        [SearchUsage(user_id=user_id, searched_at=now) for _ in range(requests)]
    )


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
    now = int(time.time())
    searches_used = _searches_used(user.id, preferences, db, now)
    remaining = preferences.searchLimit.count - searches_used
    if remaining <= 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Your search limit is {preferences.searchLimit.count} per "
            f"{preferences.searchLimit.period}. Try again when the period resets.",
        )

    planned = plan_searches(
        preferences.rolesWanted, profile.location, preferences.searchFilters
    )
    wanted_requests = len(planned)
    max_requests = min(wanted_requests, remaining)
    try:
        outcome = search_jsearch_jobs(
            roles=preferences.rolesWanted,
            profile_location=profile.location,
            preferred_sources=preferences.preferredSources,
            filters=preferences.searchFilters,
            max_requests=max_requests,
        )
    except JobSearchError as exc:
        if exc.requests_made:
            _record_search_usage(db, user.id, exc.requests_made, now)
            db.commit()
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    jobs = outcome.jobs
    new_count = 0
    if jobs:
        existing_records: dict[str, JobRecord] = {}
        for record in db.scalars(
            select(JobRecord).where(JobRecord.user_id == user.id).order_by(JobRecord.id)
        ).all():
            for key in _job_keys(record):
                existing_records.setdefault(key, record)
        for job in jobs:
            record = existing_records.get(f"id:{job.id}") or next(
                (
                    existing_records[key]
                    for key in same_job_keys(job)
                    if key in existing_records
                ),
                None,
            )
            if record is None:
                db.add(
                    JobRecord(
                        user_id=user.id,
                        external_id=job.id,
                        data=job.model_dump(mode="json"),
                    )
                )
                new_count += 1
            elif job.description and not StoredJob.model_validate(record.data).description:
                record.data = {**record.data, "description": job.description}

    _record_search_usage(db, user.id, outcome.requests_made, now)
    db.commit()

    notices = [outcome.notice] if outcome.notice else []
    if max_requests < wanted_requests:
        notices.append(
            f"Eddie ran {max_requests} of the {wanted_requests} searches your roles "
            "need, to stay within your search limit."
        )
    return JobSearchResponse(
        jobs=[job.public() for job in jobs],
        newCount=new_count,
        searchedSources=preferences.preferredSources,
        searchesUsed=searches_used + outcome.requests_made,
        searchesLimit=preferences.searchLimit.count,
        notice=" ".join(notices) or None,
    )


def _job_keys(record: JobRecord) -> set[str]:
    job = StoredJob.model_validate(record.data)
    return {f"id:{record.external_id}"} | same_job_keys(job)


def _quoted(job_id: str) -> str:
    return quote(job_id, safe="")


def _pdf_urls(job_id: str, pack_record: ApplicationPackRecord) -> tuple[str, str | None]:
    base = f"/api/jobs/{_quoted(job_id)}"
    return (
        f"{base}/cv.pdf",
        f"{base}/cover-letter.pdf" if pack_record.cover_letter_pdf is not None else None,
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
    job = StoredJob.model_validate(record.data).public()
    pack_fields: dict = {}
    if pack_record is not None:
        cv_url, letter_url = _pdf_urls(record.external_id, pack_record)
        pack_fields = {
            "packReady": True,
            "applicationPack": ApplicationPack.model_validate(pack_record.data),
            "cvPdfUrl": cv_url,
            "coverLetterPdfUrl": letter_url,
            "reviewNotes": pack_record.review_notes or [],
        }
    return ScoredJob(
        **job.model_dump(mode="json"),
        fitScore=record.fit_score,
        fitReason=record.fit_reason,
        passes=record.passes,
        **pack_fields,
    )


def _count_unscored(user_id: str, db: Session) -> int:
    return db.scalar(
        select(func.count())
        .select_from(JobRecord)
        .where(JobRecord.user_id == user_id, JobRecord.scored_at.is_(None))
    ) or 0


def _read_job_feed(user_id: str, db: Session, **extra) -> JobFeedResponse:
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
    scored_jobs: list[ScoredJob] = []
    seen_keys: set[str] = set()
    unrelated_count = 0
    # Repeats saved before duplicates were caught are shown once, and the copy
    # with a pack wins. The sort is stable, so newest first still holds.
    for record in sorted(records, key=lambda item: item.external_id not in pack_by_job):
        keys = _job_keys(record)
        if keys & seen_keys:
            continue
        seen_keys |= keys
        pack_record = pack_by_job.get(record.external_id)
        if pack_record is None and not record.passes and record.data.get("unrelated"):
            unrelated_count += 1
            continue
        scored_jobs.append(_to_scored_job(record, pack_record))
    # A Second Look job the user chose to tailor moves into Applications.
    return JobFeedResponse(
        applications=[job for job in scored_jobs if job.passes or job.packReady],
        secondLook=[job for job in scored_jobs if not job.passes and not job.packReady],
        unrelatedCount=unrelated_count,
        remainingToScore=_count_unscored(user_id, db),
        **extra,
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
        .limit(SCORE_BATCH_SIZE)
    ).all()

    scored_now = 0
    notice = None
    threshold = fit_pass_threshold()
    for record in records:
        job = StoredJob.model_validate(record.data)
        try:
            result = score_job_fit(profile, preferences, job)
        except ModelCallError as exc:
            if scored_now == 0:
                raise HTTPException(
                    status_code=exc.status_code,
                    detail=str(exc),
                ) from exc
            notice = (
                f"Eddie scored {scored_now} "
                f"{'job' if scored_now == 1 else 'jobs'} before stopping: {exc}"
            )
            break

        record.fit_score = result.score
        record.fit_reason = result.reason
        record.passes = result.score >= threshold
        record.data = {**record.data, "unrelated": not result.sameField}
        record.scored_at = int(time.time())
        db.commit()
        scored_now += 1

    return _read_job_feed(user.id, db, scoredNow=scored_now, notice=notice)


@app.post("/api/jobs/rescore", response_model=JobFeedResponse)
def rescore_jobs(
    user: CurrentUser,
    db: DatabaseSession,
) -> JobFeedResponse:
    """Clear the scores of jobs that have no pack yet, then score the first batch.

    Jobs with a pack keep their score. The rest are scored again in batches,
    like new jobs, so the user can continue with "Score next batch".
    """
    packed_job_ids = select(ApplicationPackRecord.job_id).where(
        ApplicationPackRecord.user_id == user.id
    )
    records = db.scalars(
        select(JobRecord).where(
            JobRecord.user_id == user.id,
            JobRecord.scored_at.is_not(None),
            JobRecord.external_id.not_in(packed_job_ids),
        )
    ).all()
    for record in records:
        record.fit_score = None
        record.fit_reason = None
        record.passes = None
        record.scored_at = None
    db.commit()
    log.info("Re-score requested by user %s: %d jobs cleared", user.id, len(records))
    return score_jobs(user, db)


def _pack_response(
    job_id: str,
    record: ApplicationPackRecord,
    notice: str | None = None,
) -> ApplicationPackResponse:
    cv_url, letter_url = _pdf_urls(job_id, record)
    return ApplicationPackResponse(
        jobId=job_id,
        includeCoverLetter=record.cover_letter_pdf is not None,
        generatedAt=record.generated_at,
        pack=ApplicationPack.model_validate(record.data),
        cvPdfUrl=cv_url,
        coverLetterPdfUrl=letter_url,
        reviewNotes=record.review_notes or [],
        notice=notice,
    )


def _get_scored_job_record(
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
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This job could not be found.",
        )
    if record.fit_score is None or record.fit_reason is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This job has not been scored yet.",
        )
    return record


def _find_pack_record(
    job_id: str,
    user_id: str,
    db: Session,
) -> ApplicationPackRecord | None:
    return db.scalar(
        select(ApplicationPackRecord).where(
            ApplicationPackRecord.user_id == user_id,
            ApplicationPackRecord.job_id == job_id,
        )
    )


def _get_owned_pack_record(
    job_id: str,
    user_id: str,
    db: Session,
) -> ApplicationPackRecord:
    record = _find_pack_record(job_id, user_id, db)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No application pack has been generated for this job yet.",
        )
    return record


def _enforce_application_limit(
    user_id: str,
    preferences: WorkPreferences,
    db: Session,
    now: int,
) -> None:
    limit = preferences.applicationLimit
    used = db.scalar(
        select(func.count())
        .select_from(PackUsage)
        .where(
            PackUsage.user_id == user_id,
            PackUsage.generated_at >= now - _period_seconds(limit.period),
        )
    ) or 0
    if used >= limit.count:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Your application limit is {limit.count} "
            f"{'pack' if limit.count == 1 else 'packs'} per {limit.period}. "
            "Try again when the period resets, or raise the limit in Work Preferences.",
        )


def _pdf_failure(document: str, job_id: str, exc: Exception) -> HTTPException:
    log.error(
        "PDF build failed for the %s of job %s: %s",
        document, job_id[:40], type(exc).__name__, exc_info=exc,
    )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Eddie couldn’t build the {document} PDF. Please try again.",
    )


def _build_pdfs(
    profile: MasterProfile,
    job: StoredJob,
    pack: ApplicationPack,
    include_letter: bool,
) -> tuple[bytes, bytes | None]:
    try:
        cv_pdf = create_cv_pdf(profile, job, pack)
    except Exception as exc:
        raise _pdf_failure("CV", job.id, exc) from exc
    if not include_letter:
        return cv_pdf, None
    try:
        return cv_pdf, create_cover_letter_pdf(profile, job, pack)
    except Exception as exc:
        raise _pdf_failure("cover letter", job.id, exc) from exc


def _job_for_pack(
    job_record: JobRecord,
    user: User,
    profile: MasterProfile,
    preferences: WorkPreferences,
    db: Session,
) -> StoredJob:
    """The stored job, with its full description fetched once if it was saved
    before full descriptions were kept. The fetch counts as one search."""
    job = StoredJob.model_validate(job_record.data)
    if job.description.strip() or not os.getenv("JSEARCH_API_KEY", "").strip():
        return job
    now = int(time.time())
    if _searches_used(user.id, preferences, db, now) >= preferences.searchLimit.count:
        log.info(
            "Using the stored summary for job %s: search limit reached, details not fetched",
            job.id[:40],
        )
        return job
    description = fetch_job_description(
        job.id, search_country(profile.location, preferences.searchFilters)
    )
    _record_search_usage(db, user.id, 1, now)
    if description:
        job.description = description
        job_record.data = {**job_record.data, "description": description}
    db.commit()
    return job


def _add_cover_letter(
    job_id: str,
    record: ApplicationPackRecord,
    user: User,
    db: Session,
) -> ApplicationPackResponse:
    job_record = _get_scored_job_record(job_id, user.id, db)
    profile = MasterProfile.model_validate(user.profile.data)
    preferences = WorkPreferences.model_validate(user.preferences.data)
    job = _job_for_pack(job_record, user, profile, preferences, db)
    pack = ApplicationPack.model_validate(record.data)
    try:
        letter = create_cover_letter(profile, job, pack)
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    if not letter:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gemini returned an empty cover letter. Please try again.",
        )

    pack = pack.model_copy(update={"coverLetter": letter})
    try:
        cover_letter_pdf = create_cover_letter_pdf(profile, job, pack)
    except Exception as exc:
        raise _pdf_failure("cover letter", job_id, exc) from exc
    record.data = pack.model_dump(mode="json")
    record.include_cover_letter = True
    record.cover_letter_pdf = cover_letter_pdf
    record.review_notes = [
        note for note in (record.review_notes or [])
        if not note.startswith("Check the cover letter")
    ] + check_cover_letter_grounding(letter, profile, job.full_description())
    db.commit()
    db.refresh(record)
    return _pack_response(job_id, record)


@app.post("/api/jobs/{job_id:path}/pack", response_model=ApplicationPackResponse)
def generate_application_pack(
    job_id: str,
    payload: PackGenerateRequest,
    user: CurrentUser,
    db: DatabaseSession,
) -> ApplicationPackResponse:
    existing = _find_pack_record(job_id, user.id, db)
    if existing is not None and not payload.regenerate:
        if payload.includeCoverLetter and existing.cover_letter_pdf is None:
            return _add_cover_letter(job_id, existing, user, db)
        return _pack_response(job_id, existing)

    job_record = _get_scored_job_record(job_id, user.id, db)
    profile = MasterProfile.model_validate(user.profile.data)
    preferences = WorkPreferences.model_validate(user.preferences.data)
    now = int(time.time())
    _enforce_application_limit(user.id, preferences, db, now)
    job = _job_for_pack(job_record, user, profile, preferences, db)

    include_letter = payload.includeCoverLetter or (
        existing is not None and existing.cover_letter_pdf is not None
    )
    email_to = application_email(job.full_description())
    try:
        draft = create_application_pack(
            profile=profile,
            preferences=preferences,
            job=job,
            fit_score=job_record.fit_score,
            fit_reason=job_record.fit_reason,
            include_cover_letter=include_letter,
            include_email=bool(email_to),
        )
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    if not include_letter:
        draft = draft.model_copy(update={"coverLetter": ""})
    pack, build_notes = build_pack(draft, profile)
    pack = pack.model_copy(
        update={"emailTo": email_to}
        if email_to and pack.emailBody
        else {"emailTo": "", "emailSubject": "", "emailBody": ""}
    )
    pack, check_notes = check_pack_grounding(pack, profile, job.full_description())
    review_notes = build_notes + check_notes

    notice = None
    if include_letter and not pack.coverLetter.strip():
        notice = (
            "Gemini did not write a cover letter this time. "
            "Tap “Add cover letter” to try again."
        )

    cv_pdf, cover_letter_pdf = _build_pdfs(
        profile, job, pack, include_letter=bool(pack.coverLetter.strip())
    )

    record = existing or ApplicationPackRecord(user_id=user.id, job_id=job_id)
    record.data = pack.model_dump(mode="json")
    record.include_cover_letter = cover_letter_pdf is not None
    record.cv_pdf = cv_pdf
    record.cover_letter_pdf = cover_letter_pdf
    record.generated_at = now
    record.review_notes = review_notes
    if existing is None:
        db.add(record)
    db.add(PackUsage(user_id=user.id, generated_at=now))
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        log.info(
            "Pack for job %s was saved by a parallel request; returning that one (%s)",
            job_id[:40], type(exc).__name__,
        )
        winner = _get_owned_pack_record(job_id, user.id, db)
        return _pack_response(job_id, winner)
    db.refresh(record)
    return _pack_response(job_id, record, notice)


@app.get("/api/jobs/{job_id:path}/pack", response_model=ApplicationPackResponse)
def read_application_pack(
    job_id: str,
    user: CurrentUser,
    db: DatabaseSession,
) -> ApplicationPackResponse:
    record = _get_owned_pack_record(job_id, user.id, db)
    return _pack_response(job_id, record)


@app.put("/api/jobs/{job_id:path}/pack", response_model=ApplicationPackResponse)
def save_application_pack(
    job_id: str,
    payload: ApplicationPack,
    user: CurrentUser,
    db: DatabaseSession,
) -> ApplicationPackResponse:
    job_record = _get_scored_job_record(job_id, user.id, db)
    record = _get_owned_pack_record(job_id, user.id, db)
    profile = MasterProfile.model_validate(user.profile.data)
    job = StoredJob.model_validate(job_record.data)

    cv_pdf, cover_letter_pdf = _build_pdfs(
        profile,
        job,
        payload,
        include_letter=record.include_cover_letter and bool(payload.coverLetter.strip()),
    )
    record.data = payload.model_dump(mode="json")
    record.cv_pdf = cv_pdf
    record.cover_letter_pdf = cover_letter_pdf
    db.commit()
    db.refresh(record)
    return _pack_response(job_id, record)


def _safe_filename(job_id: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", job_id)


@app.get("/api/jobs/{job_id:path}/cv.pdf")
def download_cv_pdf(
    job_id: str,
    user: CurrentUser,
    db: DatabaseSession,
) -> Response:
    record = _get_owned_pack_record(job_id, user.id, db)
    return Response(
        content=record.cv_pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="eddie-{_safe_filename(job_id)}-cv.pdf"'
            )
        },
    )


@app.get("/api/jobs/{job_id:path}/cover-letter.pdf")
def download_cover_letter_pdf(
    job_id: str,
    user: CurrentUser,
    db: DatabaseSession,
) -> Response:
    record = _get_owned_pack_record(job_id, user.id, db)
    if record.cover_letter_pdf is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This application pack has no cover letter yet.",
        )
    return Response(
        content=record.cover_letter_pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="eddie-{_safe_filename(job_id)}-cover-letter.pdf"'
            )
        },
    )


def _portfolio_response(record: PortfolioBrief | None) -> PortfolioResponse:
    if record is None:
        return PortfolioResponse()
    return PortfolioResponse(
        answers=PortfolioAnswers.model_validate(record.answers),
        content=record.content,
        notes=record.notes,
        generatedAt=record.generated_at,
    )


@app.get("/api/portfolio", response_model=PortfolioResponse)
def read_portfolio(user: CurrentUser, db: DatabaseSession) -> PortfolioResponse:
    return _portfolio_response(db.get(PortfolioBrief, user.id))


@app.put("/api/portfolio/answers", response_model=PortfolioResponse)
def save_portfolio_answers(
    payload: PortfolioAnswers,
    user: CurrentUser,
    db: DatabaseSession,
) -> PortfolioResponse:
    answers = payload.model_dump(mode="json")
    record = db.get(PortfolioBrief, user.id)
    if record is None:
        record = PortfolioBrief(user_id=user.id, answers=answers, content="", notes=[])
        db.add(record)
    else:
        record.answers = answers
    db.commit()
    return _portfolio_response(record)


@app.post("/api/portfolio/context", response_model=PortfolioResponse)
def generate_portfolio_context(
    payload: PortfolioGenerateRequest,
    user: CurrentUser,
    db: DatabaseSession,
) -> PortfolioResponse:
    record = db.get(PortfolioBrief, user.id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Answer the questions about your site first.",
        )
    if record.content and not payload.regenerate:
        return _portfolio_response(record)

    profile = MasterProfile.model_validate(user.profile.data)
    if not has_enough_to_go_on(profile):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Add a bio, skills, work or projects to your Master Profile first, "
            "so Eddie has something true to write from.",
        )
    answers = PortfolioAnswers.model_validate(record.answers)
    try:
        draft = create_portfolio_draft(profile, answers)
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    record.content, record.notes = build_context(profile, answers, draft)
    record.generated_at = int(time.time())
    db.commit()
    return _portfolio_response(record)


def _presence_view(source: Source, record: PresenceCheck | None, in_profile: bool) -> PresenceSource:
    return PresenceSource(
        key=source.key,
        kind=source.kind,
        label=source.label,
        target=source.target,
        pastedText=record.pasted_text if record else "",
        inProfile=in_profile,
        review=PresenceResult.model_validate(record.result) if record else None,
        checkedAt=record.checked_at if record else None,
    )


def _source_of(record: PresenceCheck) -> Source:
    return Source(record.source_key, record.kind, record.label, record.target)


@app.get("/api/presence", response_model=PresenceResponse)
def read_presence(user: CurrentUser, db: DatabaseSession) -> PresenceResponse:
    profile = MasterProfile.model_validate(user.profile.data)
    records = {
        record.source_key: record
        for record in db.scalars(select(PresenceCheck).where(PresenceCheck.user_id == user.id))
    }
    views = [
        _presence_view(source, records.pop(source.key, None), True)
        for source in profile_sources(profile)
    ]
    # Pasted text stays reviewable after its link leaves the profile; the
    # profile no longer says what other sources should be checked.
    views += [
        _presence_view(_source_of(record), record, False)
        for record in records.values()
        if record.kind == "paste"
    ]
    return PresenceResponse(sources=views)


@app.post("/api/presence/check", response_model=PresenceSource)
def check_presence(
    payload: PresenceCheckRequest,
    user: CurrentUser,
    db: DatabaseSession,
) -> PresenceSource:
    profile = MasterProfile.model_validate(user.profile.data)
    sources = {source.key: source for source in profile_sources(profile)}
    key = payload.key
    if key == "paste:new":
        label = " ".join(payload.label.split())
        if not label:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Say where the text comes from, for example Instagram.",
            )
        key = paste_key(label)
        source = sources.get(key) or Source(key, "paste", label, "")
    else:
        source = sources.get(key)
    record = db.scalar(
        select(PresenceCheck).where(
            PresenceCheck.user_id == user.id, PresenceCheck.source_key == key
        )
    )
    if source is None and record is not None and record.kind == "paste":
        source = _source_of(record)
    if source is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This link is no longer in your Master Profile.",
        )

    pasted = ""
    try:
        if source.kind == "github":
            evidence = github_evidence(github_username(source.target) or "")
        elif source.kind == "site":
            evidence = site_evidence(source.target)
        else:
            pasted = payload.text.strip() or (record.pasted_text if record else "")
            if len(pasted.split()) < 5:
                raise SourceError(
                    f"Paste your {source.label} bio and a few recent posts first."
                )
            evidence = pasted_evidence(source.label, pasted)
    except (SourceError, PageFetchError) as exc:
        log.info("Presence check of %s for user %s stopped: %s", source.kind, user.id, exc)
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    try:
        review = create_presence_review(profile, source.label, source.kind, evidence.details)
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    written = "\n".join([
        review.summary, *review.matches, *review.fixes,
        *(f"{issue.problem} {issue.quickFix}" for issue in review.issues),
    ])
    bits = ungrounded_bits(written, profile, evidence.details)
    notes = (
        [f"Check the review: it mentions {', '.join(bits)}, which Eddie did not see "
         "in your profile or in what he looked at."]
        if bits else []
    )
    result = PresenceResult(**review.model_dump(), facts=evidence.facts, notes=notes)
    if record is None:
        record = PresenceCheck(user_id=user.id, source_key=key)
        db.add(record)
    record.kind, record.label, record.target = source.kind, source.label, source.target
    record.pasted_text = pasted
    record.result = result.model_dump(mode="json")
    record.evidence = evidence.details
    record.checked_at = int(time.time())
    db.commit()
    return _presence_view(source, record, source.key in sources)


@app.post("/api/presence/fix", response_model=PresenceSource)
def fix_presence_issue(
    payload: PresenceFixRequest,
    user: CurrentUser,
    db: DatabaseSession,
) -> PresenceSource:
    record = db.scalar(
        select(PresenceCheck).where(
            PresenceCheck.user_id == user.id, PresenceCheck.source_key == payload.key
        )
    )
    result = PresenceResult.model_validate(record.result) if record else None
    if result is None or payload.issue >= len(result.issues):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="That problem was not found. Check the profile again.",
        )
    profile = MasterProfile.model_validate(user.profile.data)
    in_profile = payload.key in {source.key for source in profile_sources(profile)}
    issue = result.issues[payload.issue]
    if issue.draft and not payload.regenerate:
        return _presence_view(_source_of(record), record, in_profile)
    if not issue.canDraft:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Eddie has no text to write for this one. Its quick fix is shown with it.",
        )
    evidence = record.evidence or (
        pasted_evidence(record.label, record.pasted_text).details if record.pasted_text else ""
    )
    if not evidence:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Check this profile again first, so Eddie has fresh details to write from.",
        )
    try:
        draft = create_presence_fix(
            profile, record.label, record.kind, PresenceIssueFound(**issue.model_dump(exclude={"draft"})),
            evidence,
        )
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    bits = ungrounded_bits(" ".join([draft.suggestion, *draft.extras, draft.tip]), profile, evidence)
    notes = (
        [f"Check this before you use it: it mentions {', '.join(bits)}, which Eddie did not see "
         "in your profile or in what he looked at."]
        if bits else []
    )
    issue.draft = PresenceFix(**draft.model_dump(), notes=notes, generatedAt=int(time.time()))
    record.result = result.model_dump(mode="json")
    db.commit()
    log.info("Presence fix written for user %s, %s issue %d", user.id, record.kind, payload.issue)
    return _presence_view(_source_of(record), record, in_profile)


def _journey_state(db: Session, user_id: str) -> JourneyState:
    state = db.get(JourneyState, user_id)
    if state is None:
        state = JourneyState(user_id=user_id, check_in="off", check_in_anchor=int(time.time()))
        db.add(state)
        db.flush()
    return state


def _check_in_status(state: JourneyState, utc_offset: int) -> CheckInStatus:
    now = int(time.time())
    return CheckInStatus(
        frequency=state.check_in,
        due=check_in_due(state.check_in, state.check_in_anchor, state.snooze_until, now, utc_offset),
        nextAt=next_check_in(state.check_in, state.check_in_anchor, utc_offset),
    )


def _journey_notes(db: Session, user_id: str) -> list[JourneyNote]:
    records = db.scalars(
        select(JourneyNoteRecord)
        .where(JourneyNoteRecord.user_id == user_id)
        .order_by(JourneyNoteRecord.noted_on.desc(), JourneyNoteRecord.id.desc())
    )
    return [
        JourneyNote(id=record.id, date=record.noted_on, text=record.text, tag=record.tag,
                    fromCheckIn=record.from_check_in, createdAt=record.created_at)
        for record in records
    ]


def _owned_note(db: Session, user_id: str, note_id: int) -> JourneyNoteRecord:
    record = db.get(JourneyNoteRecord, note_id)
    if record is None or record.user_id != user_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="That note was not found.")
    return record


@app.get("/api/journey", response_model=JourneyResponse)
def read_journey(user: CurrentUser, db: DatabaseSession, utcOffset: int = 0) -> JourneyResponse:
    state = _journey_state(db, user.id)
    db.commit()
    return JourneyResponse(
        notes=_journey_notes(db, user.id),
        records=eddie_records(db, user.id),
        github=GithubSnapshot.model_validate(state.github) if state.github else None,
        roadmap=Roadmap.model_validate(state.roadmap) if state.roadmap else None,
        checkIn=_check_in_status(state, utcOffset),
    )


@app.post("/api/journey/notes", response_model=JourneyNotes)
def add_journey_note(payload: JourneyNoteInput, user: CurrentUser, db: DatabaseSession) -> JourneyNotes:
    db.add(JourneyNoteRecord(user_id=user.id, noted_on=payload.date, text=payload.text,
                             tag=payload.tag, from_check_in=False, created_at=int(time.time())))
    db.commit()
    return JourneyNotes(notes=_journey_notes(db, user.id))


@app.put("/api/journey/notes/{note_id}", response_model=JourneyNotes)
def edit_journey_note(
    note_id: int, payload: JourneyNoteInput, user: CurrentUser, db: DatabaseSession
) -> JourneyNotes:
    record = _owned_note(db, user.id, note_id)
    record.noted_on, record.text, record.tag = payload.date, payload.text, payload.tag
    db.commit()
    return JourneyNotes(notes=_journey_notes(db, user.id))


@app.delete("/api/journey/notes/{note_id}", response_model=JourneyNotes)
def delete_journey_note(note_id: int, user: CurrentUser, db: DatabaseSession) -> JourneyNotes:
    db.delete(_owned_note(db, user.id, note_id))
    db.commit()
    return JourneyNotes(notes=_journey_notes(db, user.id))


@app.get("/api/journey/check-in", response_model=CheckInStatus)
def read_check_in(user: CurrentUser, db: DatabaseSession, utcOffset: int = 0) -> CheckInStatus:
    state = _journey_state(db, user.id)
    db.commit()
    return _check_in_status(state, utcOffset)


@app.put("/api/journey/check-in", response_model=CheckInStatus)
def set_check_in(payload: CheckInSetting, user: CurrentUser, db: DatabaseSession) -> CheckInStatus:
    state = _journey_state(db, user.id)
    state.check_in = payload.frequency
    state.check_in_anchor = int(time.time())
    state.snooze_until = None
    db.commit()
    return _check_in_status(state, payload.utcOffset)


@app.post("/api/journey/check-in", response_model=CheckInStatus)
def answer_check_in(payload: CheckInAnswer, user: CurrentUser, db: DatabaseSession) -> CheckInStatus:
    state = _journey_state(db, user.id)
    now = int(time.time())
    if payload.action == "snooze":
        state.snooze_until = now + SNOOZE_SECONDS
    else:
        text = payload.text.strip()
        if payload.action == "note":
            if not text:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Write a few words, or tap Skip.",
                )
            db.add(JourneyNoteRecord(
                user_id=user.id, noted_on=local_date(now, payload.utcOffset), text=text,
                tag="check-in", from_check_in=True, created_at=now,
            ))
        state.check_in_anchor = now
        state.snooze_until = None
    db.commit()
    log.info("Check-in for user %s: %s", user.id, payload.action)
    return _check_in_status(state, payload.utcOffset)


@app.post("/api/journey/github", response_model=GithubSnapshot)
def refresh_journey_github(user: CurrentUser, db: DatabaseSession) -> GithubSnapshot:
    profile = MasterProfile.model_validate(user.profile.data)
    username = github_username(profile.onlinePresence.github)
    if not username:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Add your GitHub link to your Master Profile first.",
        )
    try:
        evidence = github_evidence(username)
    except SourceError as exc:
        log.info("GitHub snapshot for user %s stopped: %s", user.id, exc)
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    snapshot = GithubSnapshot(username=username, facts=evidence.facts, checkedAt=int(time.time()))
    state = _journey_state(db, user.id)
    state.github = snapshot.model_dump(mode="json")
    db.commit()
    return snapshot


@app.post("/api/journey/roadmap", response_model=Roadmap)
def suggest_next_steps(payload: RoadmapRequest, user: CurrentUser, db: DatabaseSession) -> Roadmap:
    state = _journey_state(db, user.id)
    if state.roadmap and not payload.regenerate:
        return Roadmap.model_validate(state.roadmap)
    profile = MasterProfile.model_validate(user.profile.data)
    if not (profile.direction.learning.strip() or profile.direction.aspirations.strip()):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Write what you're learning or where you're headed in your Master Profile first.",
        )
    github_facts = state.github["facts"] if state.github else []
    trail = trail_for_prompt(profile, _journey_notes(db, user.id), eddie_records(db, user.id), github_facts)
    try:
        draft = create_journey_roadmap(trail)
    except ModelCallError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    written = "\n".join([draft.summary, *(f"{s.title} {s.why} {s.basedOn}" for s in draft.steps)])
    bits = ungrounded_bits(written, profile, trail)
    notes = (
        [f"Check these steps: they mention {', '.join(bits)}, which is not in your recorded trail."]
        if bits else []
    )
    roadmap = Roadmap(**draft.model_dump(), notes=notes, generatedAt=int(time.time()))
    state.roadmap = roadmap.model_dump(mode="json")
    db.commit()
    return roadmap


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
    except HTTPException:
        raise
    except Exception as exc:
        # pypdf raises several error types on damaged or encrypted files.
        log.info("CV PDF could not be read: %s: %s", type(exc).__name__, exc)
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


@app.post("/api/cv/parse", response_model=CvParseDiff)
def parse_cv(
    file: Annotated[UploadFile, File()],
    user: CurrentUser,
) -> CvParseDiff:
    # A plain def route runs in FastAPI's threadpool, so the blocking PDF
    # parsing and Gemini call below do not hold up other requests.
    filename = file.filename or "uploaded-cv.pdf"
    if (
        file.content_type != "application/pdf"
        and not filename.lower().endswith(".pdf")
    ):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Please upload a PDF file.",
        )

    pdf_bytes = file.file.read(MAX_CV_BYTES + 1)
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

    proposed_profile, notes = merge_cv_extraction(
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
        notes=notes,
        proposedProfile=proposed_profile,
    )
