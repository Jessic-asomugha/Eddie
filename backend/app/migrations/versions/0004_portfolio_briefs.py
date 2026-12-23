"""Store the portfolio answers and the generated context.md.

Revision ID: 0004_portfolio_briefs
Revises: 0003_long_job_ids
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa


revision = "0004_portfolio_briefs"
down_revision = "0003_long_job_ids"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "portfolio_briefs",
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("answers", sa.JSON(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("notes", sa.JSON(), nullable=False),
        sa.Column("generated_at", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("portfolio_briefs")
