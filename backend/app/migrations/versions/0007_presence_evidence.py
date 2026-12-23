"""Keep what Eddie saw for each Presence Check, so a Fix can be written later
without fetching the profile again.

Revision ID: 0007_presence_evidence
Revises: 0006_digital_journey
Create Date: 2026-12-23
"""
from alembic import op
import sqlalchemy as sa


revision = "0007_presence_evidence"
down_revision = "0006_digital_journey"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("presence_checks") as batch:
        batch.add_column(sa.Column("evidence", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("presence_checks") as batch:
        batch.drop_column("evidence")
