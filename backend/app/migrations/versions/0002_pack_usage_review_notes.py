"""Track pack generations for the application limit and store review notes.

Revision ID: 0002_pack_usage_review_notes
Revises: 0001_baseline
Create Date: 2026-12-15
"""
from alembic import op
import sqlalchemy as sa


revision = "0002_pack_usage_review_notes"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = {
        column["name"]
        for column in sa.inspect(op.get_bind()).get_columns("application_pack_records")
    }
    if "review_notes" not in columns:
        with op.batch_alter_table("application_pack_records") as batch:
            batch.add_column(sa.Column("review_notes", sa.JSON(), nullable=True))

    op.create_table(
        "pack_usage",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("generated_at", sa.Integer(), nullable=False),
    )
    op.create_index("ix_pack_usage_user_id", "pack_usage", ["user_id"])
    op.create_index("ix_pack_usage_generated_at", "pack_usage", ["generated_at"])


def downgrade() -> None:
    op.drop_table("pack_usage")
    with op.batch_alter_table("application_pack_records") as batch:
        batch.drop_column("review_notes")
