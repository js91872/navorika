# Isolated non-root CoralCraft CLI worker image for experimental PDF -> CDR conversion
# Build in CI / dev environment only; do not compile Rust toolchains on production VPS.

FROM rust:1.95.0-slim-bookworm AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates pkg-config \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY patches/coralcraft /patches
RUN git init coralcraft \
 && cd coralcraft \
 && git remote add origin https://github.com/yupoet/coralcraft.git \
 && git fetch --depth 1 origin b1a563bd09221c15c3491015f0e414a1d9ce9adb \
 && git checkout --quiet b1a563bd09221c15c3491015f0e414a1d9ce9adb \
 && git apply /patches/0001-cdr-zorder-rimage-bmp-and-opacity.patch \
 && git apply /patches/0002-corel-import-clip-booleans-opacity-and-bitmap-affine.patch \
 && git apply /patches/0003-corel-import-detect-bitmap-alpha-mask.patch \
 && cargo build --release --locked -p coralcraft-cli \
 && strip target/release/coralcraft-cli \
 && sha256sum target/release/coralcraft-cli > /build/coralcraft-cli.sha256

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-dejavu-core fonts-liberation util-linux \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 65532 coralworker \
 && useradd --system --uid 65532 --gid 65532 --home-dir /nonexistent --shell /usr/sbin/nologin coralworker

COPY --from=builder /build/coralcraft/target/release/coralcraft-cli /usr/local/bin/coralcraft-cli
COPY --from=builder /build/coralcraft-cli.sha256 /usr/share/doc/coralcraft-cli/coralcraft-cli.sha256
COPY --from=builder /patches/UPSTREAM_LICENSE-MIT /patches/UPSTREAM_LICENSE-APACHE /patches/UPSTREAM_NOTICE /usr/share/doc/coralcraft-cli/

ENV CORALCRAFT_NO_PREFS=1 \
    LANG=C.UTF-8 \
    NAVORIKA_CORALCRAFT_SANDBOX=container \
    NAVORIKA_CORALCRAFT_CONTAINERIZED=true \
    NAVORIKA_CORALCRAFT_WORKER_UID=65532 \
    NAVORIKA_CORALCRAFT_REQUIRE_CONTAINER_MEM_LIMIT=true

USER 65532:65532
WORKDIR /work

ENTRYPOINT ["/usr/local/bin/coralcraft-cli"]
CMD ["--version"]
