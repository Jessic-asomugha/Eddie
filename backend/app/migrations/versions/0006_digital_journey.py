"""Digital Journey notes and per-user journey state.

Revision ID: 0006_digital_journey
Revises: 0005_presence_checks
Create Date: 2026-12-22
"""
from alembic import op
import sqlalchemy as sa


revision = "0006_digital_journey"
down_revision = "0005_presence_checks"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "journey_notes",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("noted_on", sa.String(10), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("tag", sa.String(40), nullable=False),
        sa.Column("from_check_in", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.Integer(), nullable=False),
    )
    op.create_index("ix_journey_notes_user_id", "journey_notes", ["user_id"])
    op.create_table(
        "journey_state",
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("check_in", sa.String(20), nullable=False),
        sa.Column("check_in_anchor", sa.Integer(), nullable=False),
        sa.Column("snooze_until", sa.Integer(), nullable=True),
        sa.Column("github", sa.JSON(), nullable=True),
        sa.Column("roadmap", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("journey_state")
    op.drop_table("journey_notes")
