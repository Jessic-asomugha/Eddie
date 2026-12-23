"""Store Presence Check reviews, one per source per user.

Revision ID: 0005_presence_checks
Revises: 0004_portfolio_briefs
Create Date: 2026-12-22
"""
from alembic import op
import sqlalchemy as sa


revision = "0005_presence_checks"
down_revision = "0004_portfolio_briefs"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "presence_checks",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_key", sa.Text(), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("label", sa.String(200), nullable=False),
        sa.Column("target", sa.Text(), nullable=False),
        sa.Column("pasted_text", sa.Text(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("checked_at", sa.Integer(), nullable=False),
        sa.UniqueConstraint("user_id", "source_key", name="uq_user_presence_source"),
    )
    op.create_index("ix_presence_checks_user_id", "presence_checks", ["user_id"])


def downgrade() -> None:
    op.drop_table("presence_checks")
