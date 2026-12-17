"""FastAPI entrypoint: `uvicorn app.main:app --reload` from apps/api."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.errors import register_error_handlers
from app.rate_limit import RateLimiter
from app.routers import health, runs
from app.services.container import build_service
from app.settings import get_settings

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}


def create_app(run_in_background: bool = True) -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Campaign Agent Studio API", version="0.1.0")
    app.state.run_service = build_service(settings, run_in_background)
    app.state.rate_limiter = RateLimiter(settings.rate_limit_per_minute)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["GET", "POST", "PUT"],
        allow_headers=["Content-Type"],
    )

    @app.middleware("http")
    async def _security_headers(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        response = await call_next(request)
        response.headers.update(SECURITY_HEADERS)
        return response

    register_error_handlers(app)
    app.include_router(health.router)
    app.include_router(runs.router)
    return app


app = create_app()
