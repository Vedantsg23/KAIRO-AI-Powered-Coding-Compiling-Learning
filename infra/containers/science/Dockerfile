# Sandbox image for GNU Octave 8 (MATLAB-style numerical computing) from the
# Ubuntu 24.04 archive.
#
# Same rules as the other sandbox images: student programs run in throw-away
# containers made from this image, with the limits set by the runner
# (read-only root filesystem, no network, all capabilities dropped, non-root
# user, memory/CPU/PID/time caps).
#
# Programs run with octave-cli (no GUI, no display): plot() and figure()
# report an error instead of opening a window. Octave's own BLAS uses one
# thread (OPENBLAS_NUM_THREADS / OMP_NUM_THREADS), like every other sandbox.
#
# Reproducibility: for a deployment, pin the base image by digest
# (FROM ubuntu:24.04@sha256:<digest>). The runner records the image ID and the
# exact toolchain version with every execution.
FROM ubuntu:24.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends octave \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/* /usr/share/doc/* /usr/share/man/* \
 # Toolchain metadata read by the runner and stored with every execution.
 && mkdir -p /etc/compiler-copilot \
 && printf '{"name": "GNU Octave", "version": "%s", "languages": ["octave"]}\n' \
      "$(octave-cli --version | head -n1 | awk '{print $NF}')" > /etc/compiler-copilot/toolchain.json \
 # Defence in depth: no setuid/setgid binaries inside the sandbox.
 && find / -xdev -perm /6000 -type f -exec chmod a-s {} + \
 # Unprivileged sandbox user; UID/GID must match SANDBOX_UID in the runner.
 && groupadd --gid 10001 sandbox \
 && useradd --uid 10001 --gid 10001 --home-dir /tmp --no-create-home \
      --shell /usr/sbin/nologin sandbox \
 && mkdir -p /workspace \
 && chown 10001:10001 /workspace \
 && chmod 0755 /workspace

# The syntax check runs this fixed script (no code on the command line): it
# parses the student's main.m without running it.
RUN mkdir -p /usr/local/lib/kairo \
 && printf '%%%% KAIRO syntax check: parse the student'"'"'s script without running it.\n__parse_file__ ("/workspace/main.m");\n' \
      > /usr/local/lib/kairo/kairo_check.m

ENV LANG=C.UTF-8 \
    HOME=/tmp \
    TMPDIR=/tmp \
    OPENBLAS_NUM_THREADS=1 \
    OMP_NUM_THREADS=1

USER 10001:10001
WORKDIR /workspace
CMD ["cat", "/etc/compiler-copilot/toolchain.json"]
