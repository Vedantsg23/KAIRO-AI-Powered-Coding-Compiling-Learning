"""Language administration without a redeploy (off unless CC_ADMIN_TOKEN is set).

POST /api/v1/admin/languages/reload re-reads every TOML language profile (from
CC_PROFILES_DIR, or the built-in folder) and validates all of them first: if any
profile is broken, nothing changes and the error is returned. Runs already
submitted keep the profile they started with. The sandbox image a new language
names must still be built on the runner (see docs/adding-a-language.md).
"""

from __future__ import annotations

import hmac

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from ...adapters.registry import PROFILE_DIR, LanguageRegistry

router = APIRouter(prefix="/admin", tags=["admin"])


def _allowed(request: Request) -> JSONResponse | None:
    settings = request.app.state.settings
    secret = settings.admin_token.get_secret_value().strip() if settings.admin_token else ""
    if not secret:
        return JSONResponse(status_code=404, content={"detail": "Not Found"})
    given = request.headers.get("authorization", "")
    if not hmac.compare_digest(given.encode(), f"Bearer {secret}".encode()):
        return JSONResponse(status_code=401, content={"detail": "unauthorized"})
    return None


@router.get("/languages", include_in_schema=False)
async def languages(request: Request):
    """Every profile with its sandbox image and whether the runner has that image."""
    if (refused := _allowed(request)) is not None:
        return refused
    service = request.app.state.executions
    images = await service.installed_images()
    return {
        "profilesDir": str(request.app.state.settings.profiles_dir or PROFILE_DIR),
        "languages": [
            {"id": p.id, "name": p.display_name, "image": p.toolchain.image,
             "available": service.is_available(p, images)}
            for p in request.app.state.registry.all()
        ],
    }


@router.post("/languages/reload", include_in_schema=False)
async def reload_languages(request: Request):
    if (refused := _allowed(request)) is not None:
        return refused
    registry: LanguageRegistry = request.app.state.registry
    directory = request.app.state.settings.profiles_dir or PROFILE_DIR
    try:
        fresh = LanguageRegistry.from_directory(directory)
    except Exception as exc:  # noqa: BLE001 - any broken profile: keep the old set, say why
        return JSONResponse(status_code=422, content={"detail": f"Nothing changed: {exc}"})
    before = {p.id for p in registry.all()}
    registry.replace_with(fresh)
    after = {p.id for p in registry.all()}
    return {"languages": len(after), "added": sorted(after - before), "removed": sorted(before - after)}
