"""The Vercel runner VM's executor (infra/vercel/runner/kairo_exec.py): per-boot set-up.

Its set-up steps (kernel hardening, cgroups) leave markers in /run/kairo, which
is not a tmpfs in the runner VM. A marker taken into a snapshot (jobs ran in
the build VM before it was snapshotted) once made every VM started from that
snapshot skip the cgroup set-up, so every run failed. The markers now hold the
kernel's boot id: one from another boot does not count.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

EXECUTOR = Path(__file__).resolve().parents[3] / "infra" / "vercel" / "runner" / "kairo_exec.py"

pytestmark = pytest.mark.skipif(not sys.platform.startswith("linux"), reason="the executor is Linux-only")


@pytest.fixture()
def executor(monkeypatch):
    spec = importlib.util.spec_from_file_location("kairo_exec_under_test", EXECUTOR)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "_boot_id", lambda: "boot-a")
    return module


def test_a_marker_counts_only_in_the_boot_that_wrote_it(executor, tmp_path):
    marker = tmp_path / "cgroups"
    assert executor._done_this_boot(marker) is False  # never ran
    marker.write_text("1")
    assert executor._done_this_boot(marker) is False  # an old-style marker, from a snapshot
    marker.write_text("boot-b\n")
    assert executor._done_this_boot(marker) is False  # another boot
    marker.write_text("boot-a\n")
    assert executor._done_this_boot(marker) is True


def test_hardening_runs_again_after_a_snapshot_carried_its_marker(executor, tmp_path, monkeypatch):
    monkeypatch.setattr(executor, "STATE", tmp_path)
    written: list[tuple[str, str]] = []

    class FakeProc:
        def __init__(self, *parts):
            self.key = "/".join(parts[1:])

        def write_text(self, value):
            written.append((self.key, value))

    monkeypatch.setattr(
        executor, "Path", lambda *parts: FakeProc(*parts) if parts and parts[0] == "/proc/sys" else Path(*parts)
    )
    (tmp_path / "hardened").write_text("boot-from-the-build-vm")
    executor.harden()
    assert ("user/max_user_namespaces", "0") in written
    assert (tmp_path / "hardened").read_text() == "boot-a"
    written.clear()
    executor.harden()  # same boot: nothing to do
    assert written == []
