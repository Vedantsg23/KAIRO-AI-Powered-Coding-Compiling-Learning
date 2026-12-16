"""A teacher can limit Saarthi on a server: CC_SAARTHI_HELP=full|explain|hints."""

from .conftest import FakeRunner

FIX = {"executionId": "exe_000000000000000000000000",
       "sourceHash": "sha256:" + "0" * 64}


def test_full_help_is_the_default(make_client):
    client = make_client(FakeRunner())
    assert client.get("/api/v1/assistant/status").json()["helpLevel"] == "full"


def test_explain_only_refuses_patches_and_autocomplete(make_client):
    client = make_client(FakeRunner(), saarthi_help="explain")
    assert client.get("/api/v1/assistant/status").json()["helpLevel"] == "explain"
    refused = client.post("/api/v1/assistant/fix", json=FIX)
    assert refused.status_code == 403
    assert "turned off fix suggestions" in refused.json()["detail"]
    completion = client.post("/api/v1/assistant/complete", json={"languageId": "c", "prefix": "int main", "suffix": ""})
    assert completion.status_code == 403


def test_hints_only_also_refuses_patches(make_client):
    client = make_client(FakeRunner(), saarthi_help="hints")
    assert client.post("/api/v1/assistant/fix", json=FIX).status_code == 403
