# Sandbox image for functional languages from the Ubuntu 24.04 archive:
#   Haskell (GHC 9.4), OCaml 4.14, Standard ML (Poly/ML 5.7), Racket 8.10 and
#   Clojure 1.11 (on OpenJDK 21).
#
# Same rules as the other sandbox images: student programs run in throw-away
# containers made from this image, with the limits set by the runner
# (read-only root filesystem, no network, all capabilities dropped, non-root
# user, memory/CPU/PID/time caps). Each language profile runs only its own
# compiler or interpreter.
#
# Clojure starts from a class-data sharing archive made here once
# (/usr/local/lib/kairo/clojure.jsa), which saves the JVM a few hundred
# milliseconds of class loading on every run.
#
# Reproducibility: for a deployment, pin the base image by digest
# (FROM ubuntu:24.04@sha256:<digest>). The runner records the image ID and the
# exact toolchain versions with every execution.
FROM ubuntu:24.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ghc gcc libc6-dev ocaml-nox polyml racket clojure default-jre-headless \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/* /usr/share/doc/* /usr/share/man/* \
 && mkdir -p /usr/local/lib/kairo \
 # Clojure's class list, recorded once while it evaluates a small program.
 && java -XX:ArchiveClassesAtExit=/usr/local/lib/kairo/clojure.jsa -XX:+UseSerialGC -XX:TieredStopAtLevel=1 \
      -Xlog:disable -cp /usr/share/java/clojure.jar clojure.main \
      -e '(println (reduce + (map inc [1 2 3])) (str "a" 1) (read-line))' < /dev/null > /dev/null \
 && chmod 644 /usr/local/lib/kairo/clojure.jsa \
 # Toolchain metadata read by the runner and stored with every execution.
 && mkdir -p /etc/compiler-copilot \
 && printf '{"name": "Functional", "version": "ghc %s, ocaml %s, poly %s, racket %s, clojure %s", "languages": ["haskell", "ocaml", "sml", "racket", "clojure"]}\n' \
      "$(ghc --numeric-version)" "$(ocamlopt -version)" "$(poly -v | awk '{print $2}')" \
      "$(racket --version | sed -E 's/.*v([0-9.]+).*/\1/')" \
      "$(java -cp /usr/share/java/clojure.jar clojure.main -e '(print (clojure-version))')" \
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
    TMPDIR=/tmp

USER 10001:10001
WORKDIR /workspace
CMD ["cat", "/etc/compiler-copilot/toolchain.json"]
