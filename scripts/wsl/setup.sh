#!/usr/bin/env bash
# KAIRO on Windows without Docker Desktop: run this inside Ubuntu on WSL 2 (see docs/windows.md).
#
#   bash scripts/wsl/setup.sh            install the Docker engine from Ubuntu's packages (once)
#   bash scripts/wsl/setup.sh --start    build the C, C++ and Python sandboxes, then start KAIRO
#   bash scripts/wsl/setup.sh --all      build every language's sandbox, then start KAIRO
#   bash scripts/wsl/setup.sh --stop     stop KAIRO
#
# The compilers are installed on this computer, inside KAIRO's sandbox images, and every program runs
# with the same limits as on the server (no network, read-only system, non-root user, memory, CPU,
# process and time limits). Nothing outside Ubuntu is changed. Also works on a normal Ubuntu 22.04/24.04.
set -euo pipefail

cd "$(dirname "$0")/../.."
say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nKAIRO setup: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Linux" ] || die "run this inside Ubuntu (WSL 2), not in PowerShell."
[ -f compose.yaml ] || die "run this from the KAIRO folder (compose.yaml not found)."
if grep -qi microsoft /proc/version 2>/dev/null && ! uname -r | grep -qi "wsl2"; then
  die "this Ubuntu runs on WSL 1, which cannot run containers. In PowerShell: wsl --set-version <name> 2 (see: wsl -l -v)"
fi

docker_cmd() {
  if docker info >/dev/null 2>&1; then docker "$@"; else sudo docker "$@"; fi
}

install_engine() {
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    say "The Docker engine is already installed: $(docker --version)"
  else
    say "Installing the Docker engine from Ubuntu's packages (asks for your Ubuntu password)"
    sudo apt-get update
    sudo apt-get install -y docker.io docker-compose-v2 docker-buildx curl python3
  fi

  local restart=0
  if [ "$(ps -p 1 -o comm= 2>/dev/null)" = "systemd" ]; then
    sudo systemctl enable --now docker
  elif grep -qi microsoft /proc/version 2>/dev/null; then
    if ! grep -Eq '^[[:space:]]*systemd[[:space:]]*=[[:space:]]*true' /etc/wsl.conf 2>/dev/null; then
      say "Switching on systemd for this WSL distribution (/etc/wsl.conf), so Docker starts by itself"
      printf '\n[boot]\nsystemd=true\n' | sudo tee -a /etc/wsl.conf >/dev/null
    fi
    restart=1
  else
    sudo service docker start || true
  fi

  if ! id -nG "$USER" | grep -qw docker; then
    sudo usermod -aG docker "$USER"
    restart=1
  fi

  if [ "$restart" = 1 ]; then
    say "Almost done. Close this Ubuntu window, run 'wsl --shutdown' in PowerShell, open Ubuntu again, then:"
    echo "    cd $(pwd) && bash scripts/wsl/setup.sh --start"
  else
    say "The engine runs. Next: bash scripts/wsl/setup.sh --start"
  fi
}

start_kairo() {
  local all=$1
  docker_cmd info >/dev/null 2>&1 || die "the Docker engine is not running. Run 'bash scripts/wsl/setup.sh' first, then 'wsl --shutdown' in PowerShell and open Ubuntu again."

  if [ ! -f .env ]; then
    say "Creating .env with a random RUNNER_TOKEN"
    cp .env.example .env
    token=$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')
    sed -i "s|^RUNNER_TOKEN=change-me$|RUNNER_TOKEN=${token}|" .env
  elif grep -q '^RUNNER_TOKEN=change-me$' .env; then
    echo "Note: .env still has RUNNER_TOKEN=change-me. Fine on your own computer; change it for anything shared."
  fi

  if [ "$all" = 1 ]; then
    say "Building every language's sandbox (about 8 to 11 GB; the first time takes a while)"
    docker_cmd compose --profile images build
  else
    say "Building the C, C++ and Python sandboxes, the runner and the API (--all builds every language)"
    docker_cmd compose build sandbox-gcc sandbox-python runner api
  fi

  say "Starting KAIRO"
  docker_cmd compose up -d
  local port
  port=$(sed -n 's/^WEB_PORT=\([0-9]*\)$/\1/p' .env | tail -1)
  port=${port:-8080}
  for _ in $(seq 1 90); do
    if curl -fsS "http://127.0.0.1:${port}/api/v1/health" >/dev/null 2>&1; then
      say "KAIRO is running: open http://localhost:${port} in your browser"
      return 0
    fi
    sleep 2
  done
  die "KAIRO did not answer on port ${port}. See: docker compose ps   and   docker compose logs api runner"
}

case "${1:-}" in
  "") install_engine ;;
  --start) start_kairo 0 ;;
  --all) start_kairo 1 ;;
  --stop) docker_cmd compose down ;;
  -h|--help) sed -n '2,11p' "$0" ;;
  *) die "unknown option '$1' (use --start, --all, --stop or no option)" ;;
esac
