"""REPO_ROOT must work both in a checkout and in the Docker image (/app/app/config.py).

Regression: `Path(__file__).parents[3]` raised IndexError in the Docker image,
so the API container crashed at start and `docker compose up` never served.
"""

from pathlib import Path

from app.config import REPO_ROOT, find_repo_root


def test_checkout_layout_finds_the_repository_root():
    assert (REPO_ROOT / "services" / "api").is_dir()


def test_docker_image_layout_does_not_crash(tmp_path: Path):
    module = tmp_path / "app" / "app" / "config.py"  # like /app/app/config.py in the image
    module.parent.mkdir(parents=True)
    module.write_text("")
    assert find_repo_root(module) == tmp_path / "app"


def test_shallow_paths_do_not_crash(tmp_path: Path):
    module = tmp_path / "config.py"
    module.write_text("")
    assert find_repo_root(module) == tmp_path.parent
