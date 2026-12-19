from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Configure isolated temporary SQLite DB and storage directory before importing app
_TMP = tempfile.TemporaryDirectory(prefix="dear_diary_test_")
os.environ["ENV"] = "development"
os.environ["AUTH_BACKEND"] = "local"
os.environ["STORAGE_BACKEND"] = "local"
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_TMP.name, 'test.db').as_posix()}"
os.environ["LOCAL_STORAGE_DIR"] = str(Path(_TMP.name, "storage"))
os.environ["JWT_SECRET"] = "test-jwt-secret-key-for-automated-tests-only-123456"
os.environ["MEDIA_SIGNING_SECRET"] = "test-media-secret-key-for-automated-tests-only-123456"
os.environ["EXPOSE_DEV_RESET_LINK"] = "true"

from app.config import get_settings

get_settings.cache_clear()

from app.database import Base, engine
from app.main import app


@pytest.fixture(scope="session")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as tc:
        yield tc
    engine.dispose()
    _TMP.cleanup()


def make_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register_user(client: TestClient, *, email: str, username: str, display_name: str, password: str = "StrongPass123!", invite_token: str | None = None) -> dict:
    body = {
        "email": email,
        "username": username,
        "display_name": display_name,
        "password": password,
    }
    if invite_token:
        body["invite_token"] = invite_token
    resp = client.post("/api/v1/auth/register", json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()
