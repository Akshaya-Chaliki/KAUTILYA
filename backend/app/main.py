"""Kautilya — Financial Crime Intelligence Layer.

Application entry point.  Kautilya integrates with existing banking
systems to receive transaction data and — once a detection engine is
connected — return intelligence (risk scores, alerts, recommended
actions) to those banks.

Run locally with::

    uvicorn app.main:app --reload
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.routes import health, transactions
from app.core.config import settings
from app.db.base import Base
from app.db.session import get_engine

# Ensure all ORM models are registered with Base.metadata before
# create_all is called.
import app.db.models  # noqa: F401

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Lifespan — create tables on startup.
# Production deployments should use Alembic migrations instead.
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Create database tables on startup (dev convenience)."""
    logger.info("Creating database tables (if they do not exist) ...")
    Base.metadata.create_all(bind=get_engine())
    logger.info("%s is ready.", settings.APP_NAME)
    yield
    logger.info("%s shutting down.", settings.APP_NAME)


# ---------------------------------------------------------------------------
# FastAPI application
# ---------------------------------------------------------------------------
app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "Modular financial crime intelligence layer that integrates with "
        "existing banking systems.  Receives normalized bank transactions "
        "and will return intelligence results once a detection engine is "
        "integrated.  Kautilya does NOT replace any bank's core banking "
        "system."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

# Register route modules
app.include_router(health.router, prefix=settings.API_V1_PREFIX)
app.include_router(transactions.router, prefix=settings.API_V1_PREFIX)
