# Isolated non-root CoralCraft CLI HTTP-over-Unix-Socket worker service image.
# Build off-box in CI/builder host; NEVER compile Rust on the production Debian VPS.

FROM rust:1.95.0-slim-bookworm AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates pkg-config python3 fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY patches/coralcraft /patches
COPY docker/coralcraft-worker/test_curve_conversion.py /tests/
RUN git init coralcraft \
 && cd coralcraft \
 && git remote add origin https://github.com/yupoet/coralcraft.git \
 && git fetch --depth 1 origin b1a563bd09221c15c3491015f0e414a1d9ce9adb \
 && git checkout --quiet b1a563bd09221c15c3491015f0e414a1d9ce9adb \
 && git apply /patches/0001-cdr-zorder-rimage-bmp-and-opacity.patch \
 && git apply /patches/0002-corel-import-clip-booleans-opacity-and-bitmap-affine.patch \
 && git apply /patches/0003-corel-import-detect-bitmap-alpha-mask.patch \
 && git apply /patches/0004-split-oversized-glyph-outlines.patch \
 && cargo build --release --locked -p coralcraft-cli \
 && cargo test --release --locked -p vectorcraft-pdf curve_split_tests \
 && cargo test --release --locked -p coralcraft-cdr cdr_gray_uses_standard_lightness \
 && python3 /tests/test_curve_conversion.py target/release/coralcraft-cli \
 && strip target/release/coralcraft-cli \
 && sha256sum target/release/coralcraft-cli > /build/coralcraft-cli.sha256

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-dejavu-core fonts-liberation python3 \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 65532 coralworker \
 && useradd --system --uid 65532 --gid 65532 --home-dir /nonexistent --shell /usr/sbin/nologin coralworker

COPY --from=builder /build/coralcraft/target/release/coralcraft-cli /usr/local/bin/coralcraft-cli
COPY --from=builder /build/coralcraft-cli.sha256 /usr/share/doc/coralcraft-cli/coralcraft-cli.sha256
COPY --from=builder /patches/UPSTREAM_LICENSE-MIT /patches/UPSTREAM_LICENSE-APACHE /patches/UPSTREAM_NOTICE /usr/share/doc/coralcraft-cli/
COPY docker/coralcraft-worker/worker_server.py /usr/local/lib/coralcraft-worker/worker_server.py
COPY docker/coralcraft-worker/healthcheck.py /usr/local/lib/coralcraft-worker/healthcheck.py

RUN chmod 0555 /usr/local/bin/coralcraft-cli /usr/local/lib/coralcraft-worker/worker_server.py /usr/local/lib/coralcraft-worker/healthcheck.py

ENV CORALCRAFT_NO_PREFS=1 \
    LANG=C.UTF-8 \
    NAVORIKA_CORALCRAFT_BIN=/usr/local/bin/coralcraft-cli \
    NAVORIKA_CORALCRAFT_WORKER_SOCKET=/run/worker/coralcraft.sock \
    NAVORIKA_CORALCRAFT_WORKER_UID=65532 \
    NAVORIKA_CORALCRAFT_TEXT_MODE=outlines \
    NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY=reject

USER 65532:65532
WORKDIR /tmp

ENTRYPOINT ["/usr/bin/python3", "-I", "/usr/local/lib/coralcraft-worker/worker_server.py"]
