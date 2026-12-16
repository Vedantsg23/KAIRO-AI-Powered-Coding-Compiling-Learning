"""Rotating the evidence secret without breaking runs that browsers still hold."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import ApiSettings
from app.main import create_app
from app.services.evidence import EvidenceSeal

from .conftest import FakeRunner


def test_old_evidence_still_opens_after_a_rotation():
    old = EvidenceSeal("old-secret")
    token = old.seal("execution", {"id": "e1"})

    rotated = EvidenceSeal("new-secret", ["old-secret"])
    assert rotated.open("execution", token) == {"id": "e1"}
    # New evidence is sealed with the new secret only.
    fresh = rotated.seal("execution", {"id": "e2"})
    assert EvidenceSeal("new-secret").open("execution", fresh) == {"id": "e2"}
    assert old.open("execution", fresh) is None
    # Once the old secret is dropped, its evidence no longer opens.
    assert EvidenceSeal("new-secret").open("execution", token) is None
    # A forged tag fails with every key.
    body, _ = token.split(".")
    assert rotated.open("execution", body + ".AAAA") is None
    assert rotated.open("fix", token) is None


def test_the_api_reads_previous_secrets_from_settings():
    settings = ApiSettings(runner_token="t", evidence_secret="new-secret", evidence_secret_previous="older, old-secret")
    with TestClient(create_app(settings, runner_transport=FakeRunner().transport)) as client:
        seal = client.app.state.evidence
        assert seal.open("execution", EvidenceSeal("old-secret").seal("execution", {"id": "x"})) == {"id": "x"}
        assert seal.open("execution", EvidenceSeal("older").seal("execution", {"id": "y"})) == {"id": "y"}
        assert seal.open("execution", EvidenceSeal("someone-else").seal("execution", {"id": "z"})) is None
