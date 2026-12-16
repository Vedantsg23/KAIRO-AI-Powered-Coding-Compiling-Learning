# Dev container for GitHub Codespaces and VS Code Dev Containers (see docs/codespaces.md).
#
# The base image lists Yarn's apt repository, and apt can no longer verify that
# repository's signature (NO_PUBKEY 62D54FD4003F6525). Every `apt-get update`
# then fails, including the one in the Docker-in-Docker feature, and Codespaces
# falls back to a "recovery" container without Docker. KAIRO does not use Yarn,
# so the repository is removed before the features are installed.
FROM mcr.microsoft.com/devcontainers/python:1-3.12-bookworm
RUN grep -rl "dl.yarnpkg.com" /etc/apt/sources.list /etc/apt/sources.list.d/ 2>/dev/null | xargs -r rm -f
