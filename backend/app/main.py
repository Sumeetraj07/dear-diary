from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.core.realtime import notification_hub
from app.database import init_db
from app.routers import (
    auth,
    chapters,
    friends,
    notifications,
    opinions,
    pages,
    sharing,
    stories,
    uploads,
    users,
    weekly_thoughts,
)


@asynccontextmanager
async def lifespan(app: FastAPI):  # noqa: ARG001
    init_db()
    notification_hub.set_loop(asyncio.get_running_loop())
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="Dear Diary — Personal journal, opinion & storytelling platform API",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException):  # noqa: ARG001
        if isinstance(exc.detail, dict):
            code = exc.detail.get("code", "error")
            message = exc.detail.get("message", "Request failed.")
        else:
            code = "error"
            message = str(exc.detail)
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": code, "message": message}},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):  # noqa: ARG001
        first = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(p) for p in first.get("loc", []) if p != "body")
        msg = first.get("msg", "Invalid request data.")
        readable = f"{loc}: {msg}" if loc else msg
        return JSONResponse(
            status_code=422,
            content={"error": {"code": "validation_error", "message": readable}},
        )

    @app.get("/health")
    def health():
        return {"status": "ok", "philosophy": "Prima che diventi un ricordo."}

    prefix = settings.api_prefix
    app.include_router(auth.router, prefix=prefix)
    app.include_router(users.router, prefix=prefix)
    app.include_router(friends.router, prefix=prefix)
    app.include_router(opinions.router, prefix=prefix)
    app.include_router(weekly_thoughts.router, prefix=prefix)
    app.include_router(stories.router, prefix=prefix)
    app.include_router(chapters.router, prefix=prefix)
    app.include_router(pages.router, prefix=prefix)
    app.include_router(uploads.router, prefix=prefix)
    app.include_router(sharing.router, prefix=prefix)
    app.include_router(notifications.router, prefix=prefix)

    return app


app = create_app()
