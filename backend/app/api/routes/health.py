"""Health-check endpoint.

Returns a simple JSON payload so load balancers and monitoring tools
can verify that the Kautilya service is running.
"""

from fastapi import APIRouter

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    summary="Service health check",
    description="Returns the current health status of the Kautilya service.",
)
def health_check() -> dict:
    """Return service health status."""
    return {"status": "healthy", "service": "kautilya"}
