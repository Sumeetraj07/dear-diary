from __future__ import annotations

import secrets
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: str = "development"
    app_name: str = "Dear Diary API"
    api_prefix: str = "/api/v1"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    frontend_url: str = "http://localhost:5173"

    auth_backend: str = "local"  # "local" | "supabase"
    storage_backend: str = "local"  # "local" | "supabase"

    database_url: str = f"sqlite:///{(BACKEND_ROOT / 'data' / 'dear_diary.db').as_posix()}"

    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 10080  # 7 days

    media_signing_secret: str = ""
    media_url_ttl_seconds: int = 300
    max_upload_size_mb: int = 10
    local_storage_dir: str = str(BACKEND_ROOT / "storage")

    expose_dev_reset_link: bool = True

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""
    supabase_storage_bucket: str = "memory-pages"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def is_production(self) -> bool:
        return self.env.lower() == "production"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://") :]
        if url.startswith("postgresql://") and "+psycopg" not in url and "+asyncpg" not in url:
            return "postgresql+psycopg://" + url[len("postgresql://") :]
        if url.startswith("sqlite:///./"):
            rel = url[len("sqlite:///./") :]
            return f"sqlite:///{(BACKEND_ROOT / rel).as_posix()}"
        return url

    @property
    def resolved_local_storage_dir(self) -> Path:
        p = Path(self.local_storage_dir)
        if not p.is_absolute():
            p = BACKEND_ROOT / p
        return p.resolve()

    def effective_jwt_secret(self) -> str:
        if self.auth_backend == "supabase":
            if not self.supabase_jwt_secret:
                raise RuntimeError("SUPABASE_JWT_SECRET must be set when AUTH_BACKEND=supabase")
            return self.supabase_jwt_secret
        if self.jwt_secret:
            return self.jwt_secret
        if self.is_production:
            raise RuntimeError("JWT_SECRET must be set in production")
        return _DEV_EPHEMERAL_JWT_SECRET

    def effective_media_secret(self) -> str:
        if self.media_signing_secret:
            return self.media_signing_secret
        if self.jwt_secret:
            return f"{self.jwt_secret}:media"
        if self.supabase_jwt_secret:
            return f"{self.supabase_jwt_secret}:media"
        if self.is_production:
            raise RuntimeError("MEDIA_SIGNING_SECRET must be set in production")
        return _DEV_EPHEMERAL_MEDIA_SECRET


# Ephemeral fallback secrets only used when running locally without a .env file.
# Configuring JWT_SECRET in backend/.env keeps sessions valid across restarts.
_DEV_EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(48)
_DEV_EPHEMERAL_MEDIA_SECRET = secrets.token_urlsafe(48)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
