from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy.engine import Engine

from . import models  # noqa: F401  registers the tables on Base
from .database import Base


MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"


def alembic_config(connection=None) -> Config:
    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS_DIR))
    config.attributes["target_metadata"] = Base.metadata
    if connection is not None:
        config.attributes["connection"] = connection
    return config


def run_migrations(engine: Engine) -> None:
    with engine.begin() as connection:
        command.upgrade(alembic_config(connection), "head")
