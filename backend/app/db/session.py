"""Database engine and session management.

Provides a ``get_db`` dependency that yields a scoped SQLAlchemy session
and ensures it is closed after each request.

The engine is created lazily via ``get_engine()`` so that:
- Tests can set ``DATABASE_URL`` to a SQLite URI *before* any import
  triggers engine creation.
- The production PostgreSQL driver (``psycopg2``) is only required when
  ``DATABASE_URL`` actually points at PostgreSQL.
"""

from __future__ import annotations

import logging
from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import create_engine, Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """Create (and cache) the SQLAlchemy engine."""
    connect_args: dict = {}
    if settings.DATABASE_URL.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    return create_engine(
        settings.DATABASE_URL,
        echo=settings.DEBUG,
        pool_pre_ping=not settings.DATABASE_URL.startswith("sqlite"),
        connect_args=connect_args,
    )


def get_session_factory() -> sessionmaker:
    """Return a sessionmaker bound to the current engine."""
    return sessionmaker(autocommit=False, autoflush=False, bind=get_engine())


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency — yield a database session, close on teardown."""
    factory = get_session_factory()
    db = factory()
    logger.debug("Database session opened")
    try:
        yield db
    finally:
        db.close()
        logger.debug("Database session closed")
