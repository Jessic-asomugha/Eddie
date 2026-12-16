"""Baseline: the schema as it stood after Phase 5.

Databases created earlier with create_all already have some or all of these
tables, so each table is created only when it is missing.

Revision ID: 0001_baseline
Revises:
Create Date: 2026-12-15
"""
from alembic import op
import sqlalchemy as sa


revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None


def _missing(table: str) -> bool:
    return not sa.inspect(op.get_bind()).has_table(table)


def _user_fk() -> sa.Column:
    return sa.Column(
        "user_id",
        sa.String(36),
        sa.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )


def upgrade() -> None:
    if _missing("users"):
        op.create_table(
            "users",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("email", sa.String(320), nullable=False),
            sa.Column("full_name", sa.String(200), nullable=False),
            sa.Column("password_hash", sa.String(512), nullable=False),
        )
        op.create_index("ix_users_email", "users", ["email"], unique=True)

    for table in ("user_profiles", "user_preferences"):
        if _missing(table):
            op.create_table(
                table,
                sa.Column(
                    "user_id",
                    sa.String(36),
                    sa.ForeignKey("users.id", ondelete="CASCADE"),
                    primary_key=True,
                ),
                sa.Column("data", sa.JSON(), nullable=False),
            )

    if _missing("search_usage"):
        op.create_table(
            "search_usage",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            _user_fk(),
            sa.Column("searched_at", sa.Integer(), nullable=False),
        )
        op.create_index("ix_search_usage_user_id", "search_usage", ["user_id"])
        op.create_index("ix_search_usage_searched_at", "search_usage", ["searched_at"])

    if _missing("job_records"):
        op.create_table(
            "job_records",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            _user_fk(),
            sa.Column("external_id", sa.String(255), nullable=False),
            sa.Column("data", sa.JSON(), nullable=False),
            sa.Column("fit_score", sa.Integer(), nullable=True),
            sa.Column("fit_reason", sa.String(240), nullable=True),
            sa.Column("passes", sa.Boolean(), nullable=True),
            sa.Column("scored_at", sa.Integer(), nullable=True),
            sa.UniqueConstraint("user_id", "external_id", name="uq_user_job"),
        )
        op.create_index("ix_job_records_user_id", "job_records", ["user_id"])
        op.create_index("ix_job_records_external_id", "job_records", ["external_id"])
        op.create_index("ix_job_records_scored_at", "job_records", ["scored_at"])

    if _missing("application_pack_records"):
        op.create_table(
            "application_pack_records",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            _user_fk(),
            sa.Column("job_id", sa.String(255), nullable=False),
            sa.Column("data", sa.JSON(), nullable=False),
            sa.Column("include_cover_letter", sa.Boolean(), nullable=False),
            sa.Column("cv_pdf", sa.LargeBinary(), nullable=False),
            sa.Column("cover_letter_pdf", sa.LargeBinary(), nullable=True),
            sa.Column("generated_at", sa.Integer(), nullable=False),
            sa.UniqueConstraint("user_id", "job_id", name="uq_user_application_pack"),
        )
        op.create_index(
            "ix_application_pack_records_user_id", "application_pack_records", ["user_id"]
        )
        op.create_index(
            "ix_application_pack_records_job_id", "application_pack_records", ["job_id"]
        )
        op.create_index(
            "ix_application_pack_records_generated_at",
            "application_pack_records",
            ["generated_at"],
        )


def downgrade() -> None:
    for table in (
        "application_pack_records",
        "job_records",
        "search_usage",
        "user_preferences",
        "user_profiles",
        "users",
    ):
        op.drop_table(table)
