from logging.config import fileConfig

from alembic import context

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

connection = config.attributes.get("connection")
target_metadata = config.attributes.get("target_metadata")

if target_metadata is None:
    from app import models  # noqa: F401  registers the tables on Base
    from app.database import Base, engine

    target_metadata = Base.metadata
else:
    engine = None


def run_with(connection_to_use) -> None:
    context.configure(
        connection=connection_to_use,
        target_metadata=target_metadata,
        render_as_batch=True,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


if connection is not None:
    run_with(connection)
else:
    with engine.connect() as new_connection:
        run_with(new_connection)
