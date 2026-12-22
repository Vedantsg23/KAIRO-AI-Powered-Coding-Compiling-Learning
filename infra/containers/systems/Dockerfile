# Sandbox image for four more languages from the Ubuntu 24.04 archive:
#   VHDL (GHDL 4.1, mcode back end), Objective-C (Clang 17 with GNUstep Base
#   1.29 for Foundation), Crystal 1.11 and AWK (GNU Awk 5.2).
#
# Same rules as the other sandbox images: student programs run in throw-away
# containers made from this image, with the limits set by the runner
# (read-only root filesystem, no network, all capabilities dropped, non-root
# user, memory/CPU/PID/time caps). Each language profile runs only its own
# compiler or interpreter.
#
# Objective-C is compiled by Clang, not GCC: GCC's Objective-C has no
# @autoreleasepool and no @[...] / @{...} / @42 literals, which every current
# tutorial uses. Clang targets the GCC runtime (libobjc) that GNUstep Base is
# built with; the flags are in /usr/local/lib/kairo/objc-*.rsp (made here,
# because they name GCC's version directory).
#
# VHDL: the "analyse" step stores the design in /workspace; the run step's
# fixed script /usr/local/lib/kairo/ghdl-run finds the top-level entity and
# simulates it (see the script).
#
# Reproducibility: for a deployment, pin the base image by digest
# (FROM ubuntu:24.04@sha256:<digest>). The runner records the image ID and the
# exact toolchain versions with every execution.
FROM ubuntu:24.04

COPY ghdl-run /usr/local/lib/kairo/ghdl-run

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ghdl clang-17 libgnustep-base-dev gnustep-base-runtime libobjc-13-dev crystal gawk \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/* /usr/share/doc/* /usr/share/man/* \
 && chmod 755 /usr/local/lib/kairo/ghdl-run \
 # Objective-C: Clang with the GCC runtime's headers and library, and GNUstep Base.
 && gccdir="$(dirname "$(ls -d /usr/lib/gcc/x86_64-linux-gnu/*/include/objc | sort -V | tail -n1)")/.." \
 && gccdir="$(cd "$gccdir" && pwd)" \
 && printf '%s\n' -fobjc-runtime=gcc -fobjc-exceptions -fexceptions -fno-strict-aliasing -pthread \
      -DGNUSTEP -DGNUSTEP_BASE_LIBRARY=1 -DGNU_RUNTIME=1 -D_NATIVE_OBJC_EXCEPTIONS \
      -fconstant-string-class=NSConstantString -I/usr/include/GNUstep -isystem "$gccdir/include" \
      > /usr/local/lib/kairo/objc-compile.rsp \
 && printf '%s\n' "-L$gccdir" -shared-libgcc -pthread -rdynamic -lgnustep-base -lobjc -lm \
      > /usr/local/lib/kairo/objc-link.rsp \
 && chmod 644 /usr/local/lib/kairo/*.rsp \
 # Toolchain metadata read by the runner and stored with every execution.
 && mkdir -p /etc/compiler-copilot \
 && printf '{"name": "Systems", "version": "ghdl %s, clang %s + gnustep-base %s, crystal %s, gawk %s", "languages": ["vhdl", "objc", "crystal", "awk"]}\n' \
      "$(ghdl --version | head -n1 | awk '{print $2}')" "$(clang-17 -dumpversion)" \
      "$(dpkg-query -W -f '${Version}' libgnustep-base-dev | cut -d- -f1)" \
      "$(crystal --version | head -n1 | awk '{print $2}')" "$(gawk --version | head -n1 | awk '{print $3}' | tr -d ,)" \
      > /etc/compiler-copilot/toolchain.json \
 # Defence in depth: no setuid/setgid binaries inside the sandbox.
 && find / -xdev -perm /6000 -type f -exec chmod a-s {} + \
 # Unprivileged sandbox user; UID/GID must match SANDBOX_UID in the runner.
 && groupadd --gid 10001 sandbox \
 && useradd --uid 10001 --gid 10001 --home-dir /tmp --no-create-home \
      --shell /usr/sbin/nologin sandbox \
 && mkdir -p /workspace \
 && chown 10001:10001 /workspace \
 && chmod 0755 /workspace

ENV LANG=C.UTF-8 \
    HOME=/tmp \
    TMPDIR=/tmp \
    CRYSTAL_CACHE_DIR=/tmp/crystal-cache

USER 10001:10001
WORKDIR /workspace
CMD ["cat", "/etc/compiler-copilot/toolchain.json"]
