"""Application configuration loaded from environment variables.

Never hardcode database credentials or secrets. All sensitive values
must come from environment variables or a .env file that is excluded
from version control.
"""

import logging

from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    """Central configuration.

    Every field can be overridden via an environment variable of the same
    name or through a ``.env`` file placed next to this package.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
    )

    APP_NAME: str = "Kautilya"
    DEBUG: bool = False
    DATABASE_URL: str = "postgresql://localhost:5432/kautilya"
    API_V1_PREFIX: str = "/api/v1"
    LOG_LEVEL: str = "INFO"
    PAGE_SIZE_DEFAULT: int = 20
    PAGE_SIZE_MAX: int = 100


settings = Settings()
