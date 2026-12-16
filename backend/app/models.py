from typing import Any
from uuid import uuid4

from sqlalchemy import JSON, ForeignKey, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    password_hash: Mapped[str] = mapped_column(String(512))
    profile: Mapped["UserProfile"] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    preferences: Mapped["UserPreferences"] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )


class UserProfile(Base):
    __tablename__ = "user_profiles"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    user: Mapped[User] = relationship(back_populates="profile")


class UserPreferences(Base):
    __tablename__ = "user_preferences"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    user: Mapped[User] = relationship(back_populates="preferences")


class SearchUsage(Base):
    __tablename__ = "search_usage"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    searched_at: Mapped[int] = mapped_column(index=True)


class JobRecord(Base):
    __tablename__ = "job_records"
    __table_args__ = (
        UniqueConstraint("user_id", "external_id", name="uq_user_job"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # JSearch job ids run to several hundred characters.
    external_id: Mapped[str] = mapped_column(Text, index=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    fit_score: Mapped[int | None] = mapped_column(nullable=True)
    fit_reason: Mapped[str | None] = mapped_column(String(240), nullable=True)
    passes: Mapped[bool | None] = mapped_column(nullable=True)
    scored_at: Mapped[int | None] = mapped_column(nullable=True, index=True)


class ApplicationPackRecord(Base):
    __tablename__ = "application_pack_records"
    __table_args__ = (
        UniqueConstraint("user_id", "job_id", name="uq_user_application_pack"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    job_id: Mapped[str] = mapped_column(Text, index=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    include_cover_letter: Mapped[bool] = mapped_column()
    cv_pdf: Mapped[bytes] = mapped_column(LargeBinary)
    cover_letter_pdf: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    generated_at: Mapped[int] = mapped_column(index=True)
    review_notes: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)


class PackUsage(Base):
    __tablename__ = "pack_usage"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    generated_at: Mapped[int] = mapped_column(index=True)
