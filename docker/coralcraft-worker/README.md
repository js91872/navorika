# CoralCraft Isolated Worker Container

Pinned source: `https://github.com/yupoet/coralcraft` @ `b1a563bd09221c15c3491015f0e414a1d9ce9adb` (`MIT OR Apache-2.0`), built with the repository patch series in `patches/coralcraft/` (`0001`, `0002`, `0003`).

## Build policy (Zero Rust on VPS)

- Build from the **repository root** on CI or a dedicated builder host (never install Rust/Cargo on the production VPS; release ThinLTO linking peaks at ~3.2 GB RSS across the full dependency graph):
  ```bash
  docker build -f docker/coralcraft-worker/Dockerfile -t navorika/coralcraft-worker:b1a563b-p2 .
  ```
- Inspect the built ELF SHA-256 recorded inside the image:
  ```bash
  docker run --rm --entrypoint cat navorika/coralcraft-worker:b1a563b-p2 /usr/share/doc/coralcraft-cli/coralcraft-cli.sha256
  ```
- Upstream license notices (`UPSTREAM_LICENSE-MIT`, `UPSTREAM_LICENSE-APACHE`, `UPSTREAM_NOTICE`) are packaged under `/usr/share/doc/coralcraft-cli/`.

## Runtime hardening flags

Navorika's Node worker (`coralcraft-provider.ts`) enforces:
- **Dedicated non-root UID execution** (`uid > 0`, e.g. `coralworker` UID `65532`) — refuses UID `0` even inside Bubblewrap.
- **Mandatory sandbox isolation**: `bwrap` (`--unshare-net --unshare-ipc --unshare-pid --unshare-uts --cap-drop ALL --die-with-parent --new-session`, `--tmpfs /tmp` mounted before `--bind jobDir jobDir`) + `prlimit`, or hardened `container` mode (`NAVORIKA_CORALCRAFT_SANDBOX=container`, `NAVORIKA_CORALCRAFT_CONTAINERIZED=true`, cgroup memory cap `<= 4 GB`).
- **Private `stdin` batch execution**: PDF preflight (`document.pdfInfo`) and export (`document.open` + `document.export`) run inside isolated workers with any PDF password passed only over `stdin` (`run --commands -`).

See [docker-compose.yml](./docker-compose.yml) for the pinned non-root container specification (`mem_limit: 512m`, `memswap_limit: 512m`, `pids_limit: 32`, `network_mode: none`, `read_only: true`, `cap_drop: [ALL]`).
