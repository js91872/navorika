# Isolated non-root CoralCraft CLI worker image for experimental PDF -> CDR conversion
# Build in CI / dev environment only; do not compile Rust toolchains on production VPS.

FROM rust:1.95.0-slim-bookworm AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates pkg-config \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /build
RUN git init coralcraft \
 && cd coralcraft \
 && git remote add origin https://github.com/yupoet/coralcraft.git \
 && git fetch --depth 1 origin b1a563bd09221c15c3491015f0e414a1d9ce9adb \
 && git checkout --quiet b1a563bd09221c15c3491015f0e414a1d9ce9adb \
 && cargo build --release --locked -p coralcraft-cli \
 && strip target/release/coralcraft-cli

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-dejavu-core fonts-liberation \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 65532 --home-dir /nonexistent --shell /usr/sbin/nologin coralworker

COPY --from=builder /build/coralcraft/target/release/coralcraft-cli /usr/local/bin/coralcraft-cli

ENV CORALCRAFT_NO_PREFS=1 \
    LANG=C.UTF-8

USER 65532:65532
WORKDIR /work

ENTRYPOINT ["/usr/local/bin/coralcraft-cli"]
CMD ["--version"]
