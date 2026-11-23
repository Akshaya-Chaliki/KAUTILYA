"""Shared schemas used across all API responses."""

from pydantic import BaseModel, Field


class ErrorDetail(BaseModel):
    """Single structured error."""

    error: str = Field(..., description="Error category")
    detail: str = Field(..., description="Human-readable error message")
    field: str | None = Field(
        None, description="Name of the field that caused the error",
    )


class ErrorResponse(BaseModel):
    """Standard envelope for all API error responses."""

    errors: list[ErrorDetail]


class PaginationMeta(BaseModel):
    """Pagination metadata returned alongside list endpoints."""

    total: int = Field(..., ge=0, description="Total items across all pages")
    page: int = Field(..., ge=1, description="Current page number (1-based)")
    page_size: int = Field(..., ge=1, description="Items returned per page")
    total_pages: int = Field(..., ge=0, description="Total number of pages")
