"""Widen job id columns: JSearch ids are about 400 characters long.

SQLite ignores VARCHAR lengths, but Postgres rejects values over 255.

Revision ID: 0003_long_job_ids
Revises: 0002_pack_usage_review_notes
Create Date: 2026-12-16
"""
from alembic import op
import sqlalchemy as sa


revision = "0003_long_job_ids"
down_revision = "0002_pack_usage_review_notes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("job_records") as batch:
        batch.alter_column(
            "external_id", type_=sa.Text(), existing_type=sa.String(255), existing_nullable=False
        )
    with op.batch_alter_table("application_pack_records") as batch:
        batch.alter_column(
            "job_id", type_=sa.Text(), existing_type=sa.String(255), existing_nullable=False
        )


def downgrade() -> None:
    with op.batch_alter_table("application_pack_records") as batch:
        batch.alter_column(
            "job_id", type_=sa.String(255), existing_type=sa.Text(), existing_nullable=False
        )
    with op.batch_alter_table("job_records") as batch:
        batch.alter_column(
            "external_id", type_=sa.String(255), existing_type=sa.Text(), existing_nullable=False
        )
