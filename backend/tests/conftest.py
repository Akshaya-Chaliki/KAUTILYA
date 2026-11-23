"""Shared pytest fixtures for Kautilya tests.

Uses an in-memory SQLite database (``StaticPool``) so tests run without
an external PostgreSQL instance.  Tables are created fresh per test.
"""

import os

# Override before any app import — prevents psycopg2 import.
os.environ["DATABASE_URL"] = "sqlite://"

import pytest  # noqa: E402
from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.db.base import Base  # noqa: E402

# ---------------------------------------------------------------------------
# Shared in-memory SQLite engine
# ---------------------------------------------------------------------------
test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)


@event.listens_for(test_engine, "connect")
def _enable_fk(dbapi_conn, _connection_record):
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.close()


TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

# Patch the engine factory so any app code that calls get_engine() uses
# the test engine.
import app.db.session as _sess  # noqa: E402

_sess.get_engine.cache_clear()
_sess.get_engine = lambda: test_engine  # type: ignore[assignment]

# Force model registration
import app.db.models  # noqa: E402, F401


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture()
def db() -> Session:  # type: ignore[misc]
    """Yield a fresh database session backed by in-memory SQLite.

    Creates all tables before the test, drops them after.
    """
    Base.metadata.create_all(bind=test_engine)
    session = TestSession()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=test_engine)
