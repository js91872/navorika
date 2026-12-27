#!/usr/bin/env bash
# Build a reviewed release separately, then swap with rollback on startup failure.
set -Eeuo pipefail
APP=${NAVORIKA_APP_DIR:-/var/www/navorika}
BACKUP_ROOT=${NAVORIKA_BACKUP_ROOT:-/var/backups/navorika}
TARGET=${1:?Pass the full reviewed release commit SHA}
if [[ ! "$TARGET" =~ ^[0-9a-f]{40}$ ]]; then
  echo "STOP: Expected a full release commit SHA."
  exit 1
fi
cd "$APP"

if [ -n "$(git status --porcelain)" ]; then
  git status --short
  echo "STOP: Local changes need review. Nothing was deployed."
  exit 1
fi
[ "$(git branch --show-current)" = main ] || {
  echo "STOP: Expected the main branch. Nothing was deployed."
  exit 1
}
pm2 describe navorika >/dev/null
# Read the actual PM2 start port, not a hard-coded Next.js default.
PM2_PORT=$(pm2 jlist | node -e '
let data = "";
process.stdin.on("data", chunk => data += chunk);
process.stdin.on("end", () => {
  const app = JSON.parse(data).find(item => item.name === "navorika");
  if (!app) process.exit(1);
  const args = app.pm2_env?.args ?? [];
  const tokens = Array.isArray(args) ? args.map(String) : String(args).split(/\s+/);
  const index = tokens.findIndex(token => token === "-p" || token === "--port");
  const port = index >= 0 ? tokens[index + 1] : null;
  if (!port || !/^\d+$/.test(port) || +port < 1 || +port > 65535) process.exit(1);
  process.stdout.write(port);
});
') || { echo "STOP: Cannot determine Navorika port from PM2 arguments."; exit 1; }
# The current VPS Nginx site routes Navorika through a proxy_pass directive.
# Refuse deployment when it targets a different port; do not silently alter Nginx.
# Nginx server blocks can contain nested location blocks before location /.
# Track braces so closing a nested location does not end the server block.
NGINX_PORT=$(nginx -T 2>/dev/null | awk '
/server_name navorika\.com www\.navorika\.com;/ { in_site=1; next }
in_site && /proxy_pass http:\/\/127\.0\.0\.1:[0-9]+/ {
  line=$0; sub(/^.*127\.0\.0\.1:/, "", line); sub(/[^0-9].*$/, "", line);
  print line; exit
}
in_site && /server_name / { in_site=0 }
') || true
if [[ -z "$NGINX_PORT" || "$NGINX_PORT" != "$PM2_PORT" ]]; then
  echo "STOP: Navorika port mismatch: PM2=$PM2_PORT, Nginx=${NGINX_PORT:-unknown}."
  echo "Verify and align the live Nginx upstream before deploying; no changes made."
  exit 1
fi
curl --fail --silent --show-error --max-time 15 -o /dev/null "http://127.0.0.1:$PM2_PORT/" || {
  echo "STOP: Navorika is not responding on PM2 port $PM2_PORT. Nothing deployed."
  exit 1
}
echo "Preflight OK: PM2 and Nginx both use port $PM2_PORT."
git fetch origin main
git merge-base --is-ancestor HEAD "$TARGET" || {
  echo "STOP: VPS commits differ from this reviewed release."
  exit 1
}
PREVIOUS=$(git rev-parse HEAD)
PREV_PM2_SEO_POLICY=$(pm2 jlist | node -e '
let data = "";
process.stdin.on("data", chunk => data += chunk);
process.stdin.on("end", () => {
  try {
    const app = JSON.parse(data).find(item => item.name === "navorika");
    const val = app?.pm2_env?.NAVORIKA_SEO_POLICY;
    if (typeof val === "string" && val.length > 0) process.stdout.write(val);
  } catch {}
});
') || PREV_PM2_SEO_POLICY=""
# Resolve the STEP engine once, before the staged build. An explicit override
# must win over a stale PM2 value. Never deploy a checked-in fallback binary.
PREV_STEP_PATH=$(pm2 jlist | node -e '
const app = JSON.parse(require("node:fs").readFileSync(0, "utf8")).find(a => a.name === "navorika");
if (!app) process.exit(1);
process.stdout.write(app.pm2_env?.STEP_TO_OBJ_PATH ?? app.pm2_env?.env?.STEP_TO_OBJ_PATH ?? "__UNSET__");
')
# Next loads dotenv files only for unset process keys. Capture the old
# effective value for rollback, including a dotenv-only configuration.
if [[ "$PREV_STEP_PATH" = "__UNSET__" ]]; then
  PREV_STEP_PATH=$(env -u STEP_TO_OBJ_PATH NODE_ENV=production node -e '
const { loadEnvConfig } = require("@next/env");
loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
process.stdout.write(process.env.STEP_TO_OBJ_PATH ?? "");
')
fi
APP_REAL=$(realpath "$APP")
validate_step_path() {
  local path=$1 resolved
  [[ "$path" = /* && -f "$path" && -x "$path" ]] || return 1
  resolved=$(realpath "$path") || return 1
  [[ "$resolved" != "$APP_REAL/"* && "$resolved" != "$APP_REAL" ]] || return 1
  printf '%s' "$resolved"
}
if [[ ${STEP_TO_OBJ_PATH+x} ]]; then
  SELECTED_STEP_PATH=$(validate_step_path "$STEP_TO_OBJ_PATH") || {
    echo "STOP: Explicit STEP_TO_OBJ_PATH must be an executable outside the checkout."
    exit 1
  }
elif [[ -n "$PREV_STEP_PATH" ]]; then
  SELECTED_STEP_PATH=$(validate_step_path "$PREV_STEP_PATH") || {
    echo "STOP: Existing STEP engine is missing or inside the checkout. Build a host-compatible version and set STEP_TO_OBJ_PATH."
    exit 1
  }
else
  echo "STOP: No persistent STEP engine configured. Build a host-compatible version and set STEP_TO_OBJ_PATH."
  exit 1
fi
export STEP_TO_OBJ_PATH="$SELECTED_STEP_PATH"
echo "Using persistent STEP engine: $STEP_TO_OBJ_PATH"
# Prune only completed, marked backups. Never remove the active release.
prune_backups() {
  [[ -d "$BACKUP_ROOT" ]] || return 0
  local -a releases=()
  local candidate
  mapfile -t releases < <(
    find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name 'release.*' -printf '%T@ %p\n' |
      sort -nr | cut -d' ' -f2-
  )
  for candidate in "${releases[@]:2}"; do
    if [[ -f "$candidate/previous-commit" && -d "$candidate/.next" ]]; then
      echo "Pruning old rollback backup: $candidate"
      rm -rf -- "$candidate"
    else
      echo "Skipping unverified backup: $candidate"
    fi
  done
}
prune_backups
# Fail before allocating another multi-gigabyte build workspace.
MIN_FREE_GB=${NAVORIKA_MIN_FREE_GB:-15}
[[ "$MIN_FREE_GB" =~ ^[0-9]+$ ]] || { echo "STOP: NAVORIKA_MIN_FREE_GB must be an integer."; exit 1; }
FREE_KB=$(df -Pk "$APP" | awk 'NR==2 {print $4}')
if (( FREE_KB < MIN_FREE_GB * 1024 * 1024 )); then
  echo "STOP: Only $((FREE_KB / 1024 / 1024)) GiB available; require at least ${MIN_FREE_GB} GiB."
  echo "Review disk usage and stale navorika-release.* directories before retrying."
  exit 1
fi
STAGE=$(mktemp -d "$(dirname "$APP")/navorika-release.XXXXXX")
cleanup_stage() {
  # Always remove this invocation's temporary worktree, including failed builds.
  git -C "$APP" worktree remove --force "$STAGE" 2>/dev/null || true
  if [[ -d "$STAGE" ]]; then rm -rf -- "$STAGE"; fi
}
trap cleanup_stage EXIT
git worktree add --detach "$STAGE" "$TARGET"
for ENVFILE in .env .env.local .env.production .env.production.local; do
  if [ -f "$APP/$ENVFILE" ]; then
    install -m 600 "$APP/$ENVFILE" "$STAGE/$ENVFILE"
  fi
done

if [ -z "${NAVORIKA_SEO_POLICY:-}" ]; then
  for ENVFILE in .env.production.local .env.production .env.local .env; do
    if [ -f "$STAGE/$ENVFILE" ]; then
      POLICY_LINE=$(grep -E '^[[:space:]]*(export[[:space:]]+)?NAVORIKA_SEO_POLICY=' "$STAGE/$ENVFILE" | tail -n 1 || true)
      if [ -n "$POLICY_LINE" ]; then
        POLICY_VAL=${POLICY_LINE#*=}
        POLICY_VAL=${POLICY_VAL%%#*}
        POLICY_VAL=$(printf '%s' "$POLICY_VAL" | tr -d '[:space:]"'\''')
        if [ -n "$POLICY_VAL" ]; then
          export NAVORIKA_SEO_POLICY="$POLICY_VAL"
          break
        fi
      fi
    fi
  done
fi
export NAVORIKA_SEO_POLICY="${NAVORIKA_SEO_POLICY:-consolidated}"
case "$NAVORIKA_SEO_POLICY" in
  consolidated|legacy) ;;
  *) echo "STOP: Unsupported NAVORIKA_SEO_POLICY='$NAVORIKA_SEO_POLICY' (expected consolidated or legacy)."; exit 1 ;;
esac
echo "Building with NAVORIKA_SEO_POLICY=$NAVORIKA_SEO_POLICY"

(
  cd "$STAGE"
  npm ci --include=dev --no-audit --no-fund
  npm run validate:architecture
  npm run test:i18n
  # Match the current PM2 Asymptote configuration for the staged tests.
  if [[ -z "${ASY_PATH:-}" ]]; then
    value=$(pm2 jlist | node -e '
      const app = JSON.parse(require("node:fs").readFileSync(0, "utf8")).find(a => a.name === "navorika");
      process.stdout.write(app?.pm2_env?.ASY_PATH || "");
    ')
    if [[ "$value" = /* ]]; then export ASY_PATH="$value"; fi
  fi
  if [[ "${NAVORIKA_FLAGSHIP_PREFLIGHT:-0}" == 1 ]]; then
    (
      node --import tsx --test scripts/flagship-accuracy.test.ts scripts/coreldraw-upload-first.test.mjs
      node --import tsx --test --test-name-pattern='3D output|assertStep|extensionOf|safeOutput|job-manager' src/lib/converters/step-3dpdf/step-3dpdf.test.ts
      node --import tsx scripts/flagship-preflight.ts
    )
  else
    # The STEP smoke test is required even for a routine SEO-only release.
    node --import tsx scripts/flagship-preflight.ts --step-only
  fi
  unset NAVORIKA_SITEMAP_DATES
  if [[ "$NAVORIKA_SEO_POLICY" == consolidated ]]; then
    RELEASE_DATE=$(git show -s --format=%cs HEAD)
    NAVORIKA_SITEMAP_DATES=$(NAVORIKA_SEO_POLICY=consolidated node --import tsx scripts/sitemap-state.cjs \
      "$APP/.next/sitemap-state.json" "$STAGE/sitemap-state.json" "$RELEASE_DATE")
    export NAVORIKA_SITEMAP_DATES
  fi
  NAVORIKA_SEO_POLICY="$NAVORIKA_SEO_POLICY" NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=2048 npm run build
  if [[ "$NAVORIKA_SEO_POLICY" == consolidated ]]; then
    mv "$STAGE/sitemap-state.json" "$STAGE/.next/sitemap-state.json"
  fi
)

mkdir -p "$BACKUP_ROOT"
BACKUP=$(mktemp -d "$BACKUP_ROOT/release.XXXXXX")
printf '%s\n' "$PREVIOUS" > "$BACKUP/previous-commit"
printf '%s\n' "${PREV_PM2_SEO_POLICY:-__UNSET__}" > "$BACKUP/previous-seo-policy"
printf '%s\n' "$PREV_STEP_PATH" > "$BACKUP/previous-step-path"
mkdir -p "$BACKUP/env"
for ENVFILE in .env .env.local .env.production .env.production.local; do
  if [ -f "$APP/$ENVFILE" ]; then
    install -m 600 "$APP/$ENVFILE" "$BACKUP/env/$ENVFILE"
  fi
done

rollback() {
  trap - ERR
  set +e
  echo "Deployment failed; restoring the previous release."
  if [ -n "${SEO_CHECK_DIR:-}" ] && [ -d "$SEO_CHECK_DIR" ]; then
    rm -rf -- "$SEO_CHECK_DIR"
  fi
  pm2 stop navorika
  for ITEM in .next node_modules; do
    if [ -d "$BACKUP/$ITEM" ]; then
      if [ -e "$APP/$ITEM" ]; then
        mv "$APP/$ITEM" "$BACKUP/failed-${ITEM#.}"
      fi
      mv "$BACKUP/$ITEM" "$APP/$ITEM"
    fi
  done
  if [ -d "$BACKUP/env" ]; then
    for ENVFILE in .env .env.local .env.production .env.production.local; do
      if [ -f "$BACKUP/env/$ENVFILE" ]; then
        install -m 600 "$BACKUP/env/$ENVFILE" "$APP/$ENVFILE"
      else
        rm -f "$APP/$ENVFILE"
      fi
    done
  fi
  if [ -f "$BACKUP/previous-seo-policy" ]; then
    RESTORE_POLICY=$(cat "$BACKUP/previous-seo-policy")
    # pm2 restart --update-env does not remove omitted keys, so restore an explicit safe policy value.
    if [ "$RESTORE_POLICY" = "__UNSET__" ] || [ -z "$RESTORE_POLICY" ]; then
      export NAVORIKA_SEO_POLICY="consolidated"
    else
      export NAVORIKA_SEO_POLICY="$RESTORE_POLICY"
    fi
  fi
  # PM2 --update-env retains omitted values. An empty value restores the
  # old default search when the previous effective setting was absent.
  export STEP_TO_OBJ_PATH="$(cat "$BACKUP/previous-step-path")"
  git -C "$APP" checkout -B main "$PREVIOUS"
  pm2 restart navorika --update-env
  echo "Rollback attempted. Restored commit $PREVIOUS with NAVORIKA_SEO_POLICY=${NAVORIKA_SEO_POLICY:-consolidated}. Check PM2. Backup: $BACKUP"
  exit 1
}
trap rollback ERR
pm2 stop navorika
git merge --ff-only "$TARGET"
if [ -d .next ]; then mv .next "$BACKUP/.next"; fi
if [ -d node_modules ]; then mv node_modules "$BACKUP/node_modules"; fi
mv "$STAGE/.next" "$APP/.next"
mv "$STAGE/node_modules" "$APP/node_modules"
pm2 restart navorika --update-env

for PAGE in / /tools/rgb-cmyk-image-checker /fr /it /pt /es /ar /ru /de /fr/tools/pdf-bleed-trim-checker /ar/tools/image-print-size-calculator /fr/tools/css-gradient-generator /ar/tools/css-clamp-font-generator /de/tools/image-scaling-calculator; do
  curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-delay 2 --max-time 20 \
    -o /dev/null -w "$PAGE: HTTP %{http_code}\n" "http://127.0.0.1:$PM2_PORT$PAGE"
done

# Exercise the actual restarted server, not just a page or capability flag.
# The validator requires embedded PRC referenced by a page.
node --import tsx scripts/step-deploy-smoke.ts "http://127.0.0.1:$PM2_PORT"

SEO_CHECK_DIR=$(mktemp -d)
curl --fail --silent --show-error --max-time 20 "http://127.0.0.1:$PM2_PORT/sitemap.xml" -o "$SEO_CHECK_DIR/sitemap.xml"
curl --fail --silent --show-error --max-time 20 "http://127.0.0.1:$PM2_PORT/robots.txt" -o "$SEO_CHECK_DIR/robots.txt"

SEO_PRIORITY_ROUTES="/ /tools/pdf-to-cdr-converter /tools/step-to-3d-pdf-converter /tools/rgb-cmyk-image-checker /ru/tools/pdf-to-cdr-converter /tools/bmr-calculator"
IDX=0
for PAGE in $SEO_PRIORITY_ROUTES; do
  IDX=$((IDX + 1))
  curl --fail --silent --show-error --max-time 20 -D "$SEO_CHECK_DIR/h-$IDX.txt" -o "$SEO_CHECK_DIR/b-$IDX.html" "http://127.0.0.1:$PM2_PORT$PAGE"
done

node - "$SEO_CHECK_DIR" "$NAVORIKA_SEO_POLICY" $SEO_PRIORITY_ROUTES <<'NODE'
const fs = require('node:fs');
const path = require('node:path');

const [dir, policy, ...routes] = process.argv.slice(2);
const sitemap = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8');
const locCount = (sitemap.match(/<loc>/g) || []).length;
if (policy === 'legacy') {
  if (locCount < 2500) throw new Error(`Legacy sitemap count too low: ${locCount}`);
} else {
  if (locCount !== 149) throw new Error(`Expected 149 consolidated sitemap URLs, got ${locCount}`);
  const blocks = sitemap.match(/<url>[\s\S]*?<\/url>/g) || [];
  if (blocks.length !== locCount) throw new Error('Malformed sitemap URL blocks');
  const today = new Date().toISOString().slice(0, 10);
  for (const block of blocks) {
    const date = block.match(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/)?.[1];
    if (!date || date > today || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date || block.split('<lastmod>').length !== 2) {
      throw new Error('Missing, invalid or duplicate sitemap lastmod');
    }
  }
}

const robotsTxt = fs.readFileSync(path.join(dir, 'robots.txt'), 'utf8');
if (!/Sitemap:\s*https:\/\/navorika\.com\/sitemap\.xml/i.test(robotsTxt)) {
  throw new Error('robots.txt missing canonical Sitemap directive');
}
const disallows = [...robotsTxt.matchAll(/^Disallow:\s*(\S+)$/gim)].map(m => m[1]);

routes.forEach((route, i) => {
  if (disallows.some(prefix => route.startsWith(prefix))) {
    throw new Error(`Route blocked by robots.txt Disallow rule: ${route}`);
  }
  const headers = fs.readFileSync(path.join(dir, `h-${i + 1}.txt`), 'utf8');
  const html = fs.readFileSync(path.join(dir, `b-${i + 1}.html`), 'utf8');
  const xRobotsMatch = headers.match(/^x-robots-tag:\s*(.+)$/im);
  const metaMatch = html.match(/<meta\s+name=["']robots["']\s+content=["']([^"']+)["']/i)
    || html.match(/<meta\s+content=["']([^"']+)["']\s+name=["']robots["']/i);
  const metaRobots = (metaMatch?.[1] || '').toLowerCase();

  const expectNoindex = policy !== 'legacy' && route === '/tools/bmr-calculator';
  if (expectNoindex) {
    if (metaRobots !== 'noindex, follow') throw new Error(`Expected noindex, follow on ${route}, got '${metaRobots}'`);
    if (xRobotsMatch && /\bindex\b/i.test(xRobotsMatch[1]) && !/noindex/i.test(xRobotsMatch[1])) {
      throw new Error(`Contradictory X-Robots-Tag on ${route}: ${xRobotsMatch[1]}`);
    }
  } else {
    if (metaRobots !== 'index, follow') throw new Error(`Expected index, follow on ${route}, got '${metaRobots}'`);
    if (xRobotsMatch && /(noindex|nofollow|none)/i.test(xRobotsMatch[1])) {
      throw new Error(`Contradictory X-Robots-Tag on ${route}: ${xRobotsMatch[1]}`);
    }
  }
});
console.log(`SEO health check passed (${policy}): ${locCount} sitemap URLs, ${routes.length} routes verified.`);
NODE
rm -rf -- "$SEO_CHECK_DIR"

trap - ERR
pm2 save
echo "DEPLOYED. Previous release backup: $BACKUP"
# Keep the two newest rollback backups after the release is healthy.
prune_backups
echo "Public checks:"
for PAGE in /fr /ar/tools/rgb-cmyk-image-checker /fr/tools/pdf-bleed-trim-checker /ar/tools/image-print-size-calculator /sitemap.xml; do
  curl --silent --show-error --max-time 20 -o /dev/null \
    -w "$PAGE: HTTP %{http_code}\n" "https://navorika.com$PAGE"
done
