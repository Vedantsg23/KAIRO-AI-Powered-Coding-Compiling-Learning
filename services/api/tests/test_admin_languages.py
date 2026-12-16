"""Language administration: reload the TOML profiles without a redeploy (CC_ADMIN_TOKEN)."""

from __future__ import annotations

import shutil

from fastapi.testclient import TestClient

from app.adapters.registry import PROFILE_DIR
from app.config import ApiSettings
from app.main import create_app

from .conftest import FakeRunner


def client_for(tmp_path, token: str | None = "s3cret") -> TestClient:
    settings = ApiSettings(runner_token="t", admin_token=token, profiles_dir=tmp_path)
    return TestClient(create_app(settings, runner_transport=FakeRunner().transport))


def copy_profiles(target, ids: list[str]) -> None:
    for language in ids:
        shutil.copy(PROFILE_DIR / f"{language}.toml", target / f"{language}.toml")


def test_admin_is_off_without_a_token(tmp_path):
    with client_for(tmp_path, token=None) as client:
        assert client.post("/api/v1/admin/languages/reload").status_code == 404
        assert client.get("/api/v1/admin/languages").status_code == 404


def test_reload_needs_the_token_and_reports_changes(tmp_path):
    with client_for(tmp_path) as client:
        before = {lang["id"] for lang in client.get("/api/v1/languages").json()}
        assert "c" in before  # start-up uses the built-in profiles
        assert client.post("/api/v1/admin/languages/reload").status_code == 401
        wrong = client.post("/api/v1/admin/languages/reload", headers={"Authorization": "Bearer nope"})
        assert wrong.status_code == 401

        copy_profiles(tmp_path, ["c", "python"])
        ok = client.post("/api/v1/admin/languages/reload", headers={"Authorization": "Bearer s3cret"})
        assert ok.status_code == 200
        body = ok.json()
        assert body["languages"] == 2
        assert body["added"] == []
        assert set(body["removed"]) >= before - {"c", "python"}  # also the formatter profiles (fmt-*)
        assert not {"c", "python"} & set(body["removed"])
        assert [lang["id"] for lang in client.get("/api/v1/languages").json()] == ["c", "python"]

        listing = client.get("/api/v1/admin/languages", headers={"Authorization": "Bearer s3cret"}).json()
        assert {lang["id"] for lang in listing["languages"]} == {"c", "python"}
        assert listing["languages"][0]["image"].startswith("compiler-copilot/sandbox-")


def test_a_broken_profile_changes_nothing(tmp_path):
    with client_for(tmp_path) as client:
        copy_profiles(tmp_path, ["c", "python"])
        assert client.post("/api/v1/admin/languages/reload", headers={"Authorization": "Bearer s3cret"}).status_code == 200
        (tmp_path / "python.toml").write_text("id = 'python'\nthis is not toml = = =\n")
        broken = client.post("/api/v1/admin/languages/reload", headers={"Authorization": "Bearer s3cret"})
        assert broken.status_code == 422
        assert broken.json()["detail"].startswith("Nothing changed")
        assert [lang["id"] for lang in client.get("/api/v1/languages").json()] == ["c", "python"]
        # Runs keep working with the profiles that were loaded.
        run = client.post("/api/v1/executions", json={"languageId": "python", "source": "print(1)\n", "stdin": ""})
        assert run.status_code in (200, 201, 202)
