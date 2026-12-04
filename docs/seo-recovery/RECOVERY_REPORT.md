# Navorika — SEO Recovery & Topical Consolidation Report

- **Branch**: `seo/topical-consolidation-recovery`
- **Baseline (`origin/main` before recovery)**: `8c8a48187edf24d0ff159661359de640271c5719`
- **Date**: December 3, 2026
- **Policy Module**: [`src/lib/seo/indexability.ts`](../../src/lib/seo/indexability.ts)
- **Inventory & Coverage Artifacts**:
  - [`docs/seo-recovery/url-classification-manifest.csv`](./url-classification-manifest.csv)
  - [`docs/seo-recovery/url-classification-manifest.json`](./url-classification-manifest.json)
  - [`docs/seo-recovery/coverage-cleanup-report.md`](./coverage-cleanup-report.md)

---

## 1. Root-Cause Summary (November 21–22, 2026 Visibility Collapse)

Analysis of the eight Google Search Console exports (stored locally outside git at `/home/jaspal/gsc-data/`) alongside the `origin/main` commit history shows two compounding causes:

1. **Index Bloat & Topical Dilution (`2,754` sitemap URLs across `2,789` routes)**:
   - Over 80% of indexed footprint consisted of thin/templated multi-locale routes (`fr`, `it`, `pt`, `es`, `ar`, `ru`, `de`), generic consumer calculators (finance, tax, real estate, health/fitness, pets, everyday utilities), Mac/iPhone troubleshooting posts, and paper-size reference routes.
   - Meanwhile, historically top-performing **CAD, CorelDRAW, Print/Prepress, and Vector** pages drove roughly **85%** of organic clicks.
2. **Directive Volatility Around November 13–26, 2026**:
   - Commit `40a41b2` (Nov 13) introduced partial localized `noindex` gating (`hasIndexableLocalizedToolCopy`), spiking `Excluded by ‘noindex’ tag` (85 -> 199 by Nov 17).
   - Between Nov 20 and Nov 24, organic impressions collapsed (`5,679` -> `2,897` -> `98` -> `41`) while `Discovered – currently not indexed` surged (`20` -> `594`, settling at `592`).
   - Subsequent commits around Nov 26 (`9398e89` / `c339212`) re-indexed all localized routes into `sitemap.xml`, re-exposing 2,200+ non-performing localized pages.

---

## 2. Before vs. After Indexability Counts

| Metric | Pre-Recovery (Legacy Policy) | Post-Recovery (Consolidated Policy) | Change |
| --- | ---: | ---: | ---: |
| Total classified routes in inventory | 2,789 | 2,789 | 0 (no deleted tools or broken URLs) |
| Legacy `sitemap.xml` URLs (`NAVORIKA_SEO_POLICY=legacy`) | 2,754 | — | Baseline |
| Consolidated `sitemap.xml` URLs (`index, follow`) | — | **149** | **-94.6%** |
| Indexable English URLs | 493 *(approx. all active EN routes)* | **137** (44 Tier 1 + 93 Tier 2) | Focused on core verticals & proven winners |
| Indexable Localized URLs | 2,261+ *(all translated tools + trust pages)* | **12** (>= 5-click CAD/Print winners only) | -99.5% bloat reduction |
| Preserved `noindex, follow` live routes | — | **2,639** (355 EN + 2,284 localized) | Live HTTP 200 via direct URL & `/tools` |
| Internal `noindex, nofollow` route (`/debug`) | 1 | **1** | Unchanged |

---

## 3. Centralized Policy & Protected Indexable URLs (`149` Total)

All metadata (`robots`, `alternates.languages` / `hreflang`) and sitemap generation read exclusively from [`src/lib/seo/indexability.ts`](../../src/lib/seo/indexability.ts).

### 3.1 Tier 1 — Priority CAD, CorelDRAW, Print & Vector (`44` URLs)

- **Authority Hub (1)**: `/hubs/cad-print-vector`
- **Core Tools (27)**:
  - `/tools/pdf-to-cdr-converter`
  - `/tools/step-to-3d-pdf-converter`
  - `/tools/rgb-cmyk-image-checker`
  - `/tools/jpg-to-cdr-converter`
  - `/tools/png-to-cdr-converter`
  - `/tools/cdr-version-converter`
  - `/tools/cdr-viewer`
  - `/tools/word-to-cdr-converter`
  - `/tools/pdf-bleed-trim-checker`
  - `/tools/coreldraw-tools`
  - `/tools/svg-dimensions-checker`
  - `/tools/eps-to-cdr-converter`
  - `/tools/jpg-to-dxf`
  - `/tools/cmyk-color-converter`
  - `/tools/svg-to-ico`
  - `/tools/svg-to-png`
  - `/tools/ppi-calculator`
  - `/tools/image-print-size-calculator`
  - `/tools/svg-to-cdr-converter`
  - `/tools/ai-to-cdr-converter`
  - `/tools/cdr-to-pdf-converter`
  - `/tools/cdr-to-svg-converter`
  - `/tools/cdr-to-png-converter`
  - `/tools/cdr-to-jpg-converter`
  - `/tools/cdr-to-eps-converter`
  - `/tools/cdr-print-readiness-checker`
  - `/tools/print-bleed-calculator`
- **Core Supporting Guides (16)**:
  - `/guides/newer-cdr-older-coreldraw`
  - `/guides/open-cdr-without-coreldraw`
  - `/guides/word-to-cdr-formatting-guide`
  - `/guides/pdf-to-cdr-editing-guide`
  - `/guides/raster-image-to-cdr-guide`
  - `/guides/svg-vs-cdr-guide`
  - `/guides/best-coreldraw-print-format`
  - `/guides/preserve-fonts-coreldraw-conversion`
  - `/guides/psd-to-html-conversion-guide`
  - `/guides/psd-to-html-email`
  - `/guides/psd-to-responsive-html`
  - `/guides/step-to-3d-pdf-conversion-guide`
  - `/guides/rgb-vs-cmyk-for-printing`
  - `/guides/print-bleed-trim-safe-area-guide`
  - `/guides/eps-vs-cdr-guide`
  - `/guides/how-to-convert-jpg-to-dxf`

### 3.2 Tier 2 — Core Site, Proven Winners & Flagship Utilities (`93` URLs)

- **Essential Site, Legal & Navigation (`12`)**: `/`, `/tools`, `/categories`, `/toolkits`, `/guides`, `/about`, `/contact`, `/privacy`, `/terms`, `/disclaimer`, `/methodology`, `/glossary`
- **Indexable Category Hubs (`4`)**: `/categories/pdf-tools`, `/categories/image-tools`, `/categories/developer-tools`, `/categories/construction-calculators`
- **Indexable Workflow Toolkits (`4`)**: `/toolkits/contractor-estimating-calculators`, `/toolkits/web-developer-tools`, `/toolkits/image-optimization-tools`, `/toolkits/pdf-document-workflows`
- **Tier 2 Proven English Winner & Flagship Tools (`65`)**:
  - **PDF & Email/Document**: `/tools/eml-to-pdf`, `/tools/eml-to-excel`, `/tools/markdown-to-pdf`, `/tools/add-image-to-pdf`, `/tools/compress-pdf`, `/tools/crop-pdf`, `/tools/extract-pdf-text`, `/tools/pdf-word-counter`, `/tools/merge-pdf`, `/tools/pdf-metadata-editor`, `/tools/pdf-to-image`, `/tools/rotate-pdf`, `/tools/split-pdf`, `/tools/pdf-page-size-checker`, `/tools/compare-pdf`
  - **Image Conversion & Analysis**: `/tools/exif-metadata-remover`, `/tools/resize-image-to-1000x1000`, `/tools/change-image-resolution`, `/tools/image-color-picker`, `/tools/compress-image`, `/tools/convert-jpg-to-png`, `/tools/convert-png-to-jpg`, `/tools/convert-png-to-webp`, `/tools/crop-image`, `/tools/heic-to-jpg`, `/tools/heic-to-png`, `/tools/html-to-image`, `/tools/image-converter`, `/tools/image-metadata-viewer`, `/tools/image-to-pdf`, `/tools/resize-image`, `/tools/webp-to-png`, `/tools/image-megapixel-calculator`, `/tools/image-file-size-estimator`, `/tools/image-scaling-calculator`, `/tools/photo-storage-calculator`, `/tools/image-bandwidth-calculator`
  - **Developer & XML**: `/tools/base64-encoder`, `/tools/merge-xml-files`, `/tools/xml-to-word-converter`, `/tools/word-to-xml-converter`, `/tools/regex-tester`, `/tools/jwt-decoder`, `/tools/qr-code-generator`, `/tools/json-formatter`, `/tools/json-schema-validator`, `/tools/aspect-ratio-padding-calculator`, `/tools/cron-expression-humanizer`, `/tools/css-flexbox-generator`, `/tools/psd-to-html`, `/tools/typescript-to-zod-schema-converter`, `/tools/ipv6-subnet-calculator`, `/tools/uuid-generator-validator`, `/tools/json-to-yaml-converter`, `/tools/yaml-to-json-converter`
  - **Audio / Video**: `/tools/audio-video-tools`, `/tools/mp4-to-mp3-converter`, `/tools/webm-to-mp3-converter`, `/tools/mov-to-mp3-converter`, `/tools/audio-bitrate-calculator`
  - **Selected Proven Construction**: `/tools/air-compressor-cfm-calculator`, `/tools/saw-kerf-calculator`, `/tools/construction-cost-calculator`, `/tools/joist-deflection-calculator`, `/tools/shed-ramp-angle-calculator`
- **Tier 2 Supporting Guides (`8`)**: `/guides/how-to-convert-eml-to-excel`, `/guides/how-to-compare-pdf-files`, `/guides/image-compression-guide`, `/guides/base64-encoding-guide`, `/guides/jwt-decoding-guide`, `/guides/json-formatting-guide`, `/guides/construction-estimate-quote-guide`, `/guides/webp-to-png-guide`

### 3.3 Protected Localized Winners (`12` URLs — >= 5 GSC 3-Month Clicks in CAD/CorelDRAW/Vector/Print)

Out of 16 localized URLs with >= 5 historical organic clicks in the 3-month Search Console report, these exact **12** match the protected CAD, CorelDRAW, vector, and print topical core and remain `index, follow`, included in `sitemap.xml`, and cross-linked via `hreflang` and contextual UI links:

1. `/ru/tools/pdf-to-cdr-converter` (60 clicks)
2. `/es/tools/rgb-cmyk-image-checker` (45 clicks)
3. `/pt/tools/pdf-to-cdr-converter` (19 clicks)
4. `/fr/tools/rgb-cmyk-image-checker` (16 clicks)
5. `/pt/tools/rgb-cmyk-image-checker` (11 clicks)
6. `/de/tools/step-to-3d-pdf-converter` (10 clicks)
7. `/de/tools/rgb-cmyk-image-checker` (7 clicks)
8. `/ru/tools/rgb-cmyk-image-checker` (7 clicks)
9. `/ru/tools/jpg-to-cdr-converter` (7 clicks)
10. `/ru/tools/svg-to-cdr-converter` (7 clicks)
11. `/ru/tools/cdr-viewer` (5 clicks)
12. `/ru/tools/step-to-3d-pdf-converter` (5 clicks)

*(The 4 remaining >= 5-click localized URLs — `/pt/tools/heic-to-jpg`, `/pt/tools/merge-xml-files`, `/ru/tools/image-megapixel-calculator`, `/it/tools/merge-xml-files` — were classified as Tier 3 `noindex, follow` because they sit outside the CAD/CorelDRAW/vector/print localized exception criteria.)*

---

## 4. Tier 3 (`noindex, follow`, Live & Crawl-Permitted — `2,640` Non-Indexed Routes)

All non-indexable URLs retain HTTP `200`, full interactive functionality, clean self-referential canonical tags (no homepage canonicalization), zero `hreflang` leaks to non-indexable alternates, and remain crawlable in `/robots.txt` so Googlebot can observe `<meta name="robots" content="noindex, follow">` cleanly:

- **English Tier 3 (`356` routes including `/debug`)**:
  - Finance, tax, and real estate calculators (e.g., `uk-vat-calculator`, `brrrr-calculator`, `cap-rate-calculator`, `tax-calculator`, `reverse-sales-tax-calculator`, finance suite hubs `/hubs/finance`, `/tools/savings-retirement-hub`, etc.)
  - Health, fitness, and pet calculators (e.g., `heart-rate-calculator`, `bmr-calculator`, `body-fat-calculator`, `calorie-calculator`, `caffeine-half-life-calculator`, `cat-calorie-calculator`, `dog-age-calculator`, `hrv-baseline-deviation-calculator`)
  - Consumer Mac/iPhone guides and non-core editorial posts (e.g., `free-video-editing-software-for-mac`, `how-to-copy-and-paste-on-macbook`, `how-to-clear-icloud-storage`, `how-to-show-battery-percentage-on-mac`, `how-to-clean-phone-speaker`, `google-pixel-vs-iphone`, `mac-vs-pc`, `is-claude-better-than-chatgpt`)
  - Low-value / zero-click everyday & redundant construction tools (`website-worth-calculator`, `water-tank-calculator`, `cubic-yard-calculator`, `roof-pitch-calculator`, `speaker-dust-cleaning-sound`, `fps-calculator`, `fertilizer-calculator`, etc.)
  - Paper sizes & converter routes (`/paper-sizes`, `/paper-sizes/a3`, `/paper-sizes/a4`, `/paper-sizes/us-letter-vs-a4`, `/paper-size-converter`)
  - Duplicate SEO-variant or under-review slugs (`compress-image-to-*`, `developer-utils`, `webmaster-seo-builder`, `yaml-json-converter`, etc.)
- **Localized Tier 3 (`2,284` routes)**:
  - All non-exempt `/fr`, `/it`, `/pt`, `/es`, `/ar`, `/ru`, `/de` homepages, trust pages, guides, and non-exempt tool routes, plus future/any `/id/*` policy handling in [`src/lib/seo/indexability.ts`](../../src/lib/seo/indexability.ts).

---

## 5. Architecture, Navigation, Hub, Content Enrichment & Coverage Cleanup

- **Homepage & Global Navigation Consolidation**:
  - Repositioned [`src/app/(english)/page.tsx`](../../src/app/(english)/page.tsx) around **CAD, CorelDRAW, PDF, Image & File Conversion Tools** while keeping the existing red, white, and gray Navorika visual design.
  - Updated [`src/components/Navbar.tsx`](../../src/components/Navbar.tsx) primary links to **CAD & 3D Tools**, **CorelDRAW Tools**, **Print & Prepress**, **PDF & Documents**, **Image & Vector Tools**, and **Developer Tools**.
  - Removed Finance/Health links and the global `LanguageSwitcher` header/footer dropdown from [`src/components/Navbar.tsx`](../../src/components/Navbar.tsx), [`src/components/i18n/LocalizedNavbar.tsx`](../../src/components/i18n/LocalizedNavbar.tsx), and [`src/components/footer/Footer.tsx`](../../src/components/footer/Footer.tsx). Added secondary discovery links to `/tools` and contextual language links only where protected localized versions exist.
- **Dedicated Topical Authority Hub**:
  - Created [`/hubs/cad-print-vector`](../../src/app/(english)/hubs/cad-print-vector/page.tsx) covering all 6 workflows (CorelDRAW compatibility, STEP & CAD conversion, Vector conversion & inspection, Print & prepress preparation, Color models & ICC profiles, PDF production & document inspection).
- **Priority Tool Content Enrichment**:
  - Extended [`ToolPageContent`](../../src/components/seo/ToolPageContent.tsx) with structured `specifications` and `troubleshooting` blocks.
  - Enriched Tier 1 CorelDRAW (`coreldraw-tools`, `pdf-to-cdr-converter`, `word-to-cdr-converter`, `png-to-cdr-converter`, `jpg-to-cdr-converter`, `svg-to-cdr-converter`, `ai-to-cdr-converter`, `eps-to-cdr-converter`, `cdr-viewer`, `cdr-version-converter`, `cdr-to-pdf-converter`, `cdr-to-svg-converter`, `cdr-to-png-converter`, `cdr-to-jpg-converter`, `cdr-to-eps-converter`, `cdr-print-readiness-checker`), CAD/Vector/Print (`step-to-3d-pdf-converter`, `jpg-to-dxf`, `svg-to-ico`, `svg-to-png`, `svg-dimensions-checker`, `cmyk-color-converter`, `rgb-cmyk-image-checker`, `print-bleed-calculator`, `ppi-calculator`, `image-print-size-calculator`, `pdf-bleed-trim-checker`), and Tier 2 priority winners (`pdf-page-size-checker`, `image-scaling-calculator`, `image-megapixel-calculator`, `image-metadata-viewer`, `heic-to-jpg`, `heic-to-png`, `webp-to-png`, `crop-image`, `change-image-resolution`, `image-file-size-estimator`, `photo-storage-calculator`, `image-bandwidth-calculator`, `html-to-image`, `resize-image-to-1000x1000`, `merge-xml-files`, `word-to-xml-converter`, `cron-expression-humanizer`, `aspect-ratio-padding-calculator`, `typescript-to-zod-schema-converter`, `ipv6-subnet-calculator`, `uuid-generator-validator`, `audio-video-tools`, `webm-to-mp3-converter`, `mov-to-mp3-converter`, `audio-bitrate-calculator`, `air-compressor-cfm-calculator`, `saw-kerf-calculator`, `construction-cost-calculator`, `joist-deflection-calculator`, `shed-ramp-angle-calculator`) with verified capabilities and zero fabricated engine claims.
- **Technical Coverage Cleanup (`62` 404s, `18` Redirects, `2` 5xx, `205` Noindex, `592` Discovered)**:
  - See full breakdown in [`docs/seo-recovery/coverage-cleanup-report.md`](./coverage-cleanup-report.md). Highlights: sanitized literal `navorika.com` / `/uk/` / `/Tools/` code examples inside [`src/lib/guideContentAdditional.ts`](../../src/lib/guideContentAdditional.ts), replaced hardcoded unhashed `/guides/can-chatgpt-make-videos/opengraph-image` references with static asset `/images/guides/can-chatgpt-make-videos.png` + added permanent 308 redirects in [`next.config.ts`](../../next.config.ts) for `/favicon.ico`, `/guides/can-chatgpt-make-videos/opengraph-image`, and 6 replaced utility guides, fixed internal redirecting links in `'seo-tools-guide'`, and fixed hardcoded `robots: { index: true }` in `obj-to-skp-converter`. The 2 historical `Server error (5xx)` URLs reported in `Coverage-2026-12-03.xlsx` remain **unverified** because no separate GSC drilldown export was available in `/home/jaspal/gsc-data/`.

---

## 6. Verification Results Summary

- `npm run validate:architecture`: Passed (`343 registered tools, 343 tool routes, 64 clusters, 8 toolkits, 112 tool SEO records, 82 complete guides`).
- `npm run typecheck`: Passed (0 errors).
- `npm run lint:baseline`: Passed (`176 errors/196 warnings`, within max `182/197`).
- `npm test`: Passed (including `test:ux`, `test:calculations`, `test:shared-tools`, `test:image-tools`, `test:i18n`, `test:i18n:audit`, `test:deploy` [4 tests including `.env.production.local` `NAVORIKA_SEO_POLICY=legacy` propagation into isolated `$STAGE` build], `test:email`).
- `node --import tsx --test scripts/seo-*.test.mjs scripts/adsense-final-editorial-safeguards.test.mjs scripts/coreldraw-upload-first.test.mjs`: Passed (`38 pass, 0 fail` — includes full 2,789-route manifest audit, CI helper `scripts/seo-policy-snapshot.mjs`, and resolved OG asset checks).
- **Consolidated Production Build & Full 149-URL Live HTML Audit** (`npm run build && node --import tsx scripts/verify-low-word-count-pages.mjs && node --import tsx scripts/verify-seo-recovery-live.mjs`):
  - `next build`: Passed (`2797/2797` static/SSG pages generated).
  - `verify-low-word-count-pages.mjs`: Passed (`52/52` audited routes verified >= 400 words).
  - `verify-seo-recovery-live.mjs` (`policyMode: consolidated`): Verified ALL **`149/149`** `sitemap.xml` URLs against live `next start` HTTP/HTML (`HTTP 200` without redirects, exact self-referential `<link rel="canonical">`, `<meta name="robots" content="index, follow">`, zero contradictory `X-Robots-Tag`, `/robots.txt` crawlability, all **`84`** `hreflang` links pointing exclusively to indexable targets, `308` redirect on `/guides/can-chatgpt-make-videos/opengraph-image` -> `/images/guides/can-chatgpt-make-videos.png` HTTP `200`, and `30` Tier 3 English + localized routes returning HTTP `200` with `noindex, follow` and zero homepage canonicalization or `hreflang` leaks).
- **Legacy Rollback Production Build & Full 2,754-URL Live HTML Audit** (`NAVORIKA_SEO_POLICY=legacy npm run build && NAVORIKA_SEO_POLICY=legacy node --import tsx scripts/verify-seo-recovery-live.mjs`):
  - `next build`: Passed (`2797/2797` static/SSG pages generated).
  - `verify-seo-recovery-live.mjs` (`policyMode: legacy`): Verified ALL **`2,754/2,754`** restored legacy `sitemap.xml` URLs (`23,454` hreflang annotations checked, `robotsTxtOk: true`) plus restored `index, follow` metadata on `/tools/brrrr-calculator`, `/fr`, and `/pt/tools/heic-to-jpg`.
- `npm run test:smoke`: Passed (`197 assertions verified`).
- `npm run test:i18n:browser`: Verified on GitHub Actions workflow [`Quality`](../../.github/workflows/quality.yml) on latest PR commit (see PR checks summary).

---

## 7. Reversible Deployment & Rollback Commands (Manual Approval Required)

### 7.1 Deploy Consolidated Recovery to Production VPS (ONLY after PR review, approval, and merge to `main`)

> **Important Deployment Safety Rule:** Do **not** run `git pull` on `/var/www/navorika` before executing [`scripts/deploy-vps.sh`](../../scripts/deploy-vps.sh). Running `git pull` prematurely advances the active production `HEAD` before `deploy-vps.sh` records `PREVIOUS=$(git rev-parse HEAD)` and backs up the running release. Always fetch `origin/main` only, resolve `TARGET_SHA`, and execute `scripts/deploy-vps.sh` directly from the reviewed target commit (`bash <(git show "$TARGET_SHA:scripts/deploy-vps.sh") "$TARGET_SHA"`).

[`scripts/deploy-vps.sh`](../../scripts/deploy-vps.sh):
- Preserves the active production `HEAD` until the isolated git worktree (`mktemp -d`), `.env*` propagation, `NAVORIKA_SEO_POLICY` build, and architecture/i18n checks succeed.
- Saves `previous-commit`, `previous-seo-policy`, `.env*`, `.next`, and `node_modules` into `/var/backups/navorika/release.*`.
- Executes HTTP health checks plus automated pre-finalization **SEO health checks** against `127.0.0.1:$PM2_PORT` (verifying `149` sitemap URLs, `robots.txt` crawlability, zero contradictory `X-Robots-Tag` headers, `index, follow` on `/`, `/tools/pdf-to-cdr-converter`, `/tools/step-to-3d-pdf-converter`, `/tools/rgb-cmyk-image-checker`, and `/ru/tools/pdf-to-cdr-converter`, and `noindex, follow` on `/tools/bmr-calculator`).
- Automatically rolls back code (`branch main`), `.next`, `node_modules`, `.env*`, and the previous `NAVORIKA_SEO_POLICY` if any HTTP or SEO health check fails.

```bash
# On the Debian VPS (as deployment user), after PR #123 is approved & merged to main:
cd /var/www/navorika
git fetch origin main
TARGET_SHA=$(git rev-parse origin/main)
bash <(git show "$TARGET_SHA:scripts/deploy-vps.sh") "$TARGET_SHA"
```

### 7.2 Rollback Method 1 — Policy Rebuild Rollback (`NAVORIKA_SEO_POLICY=legacy`)

> **Important:** Because Next.js statically prerenders `<meta name="robots">`, `<link rel="canonical">`, and `hreflang` `<link>` elements during `next build`, a PM2 restart alone does **not** update prebuilt static HTML pages. You **must** run an isolated rebuild via `scripts/deploy-vps.sh` with `NAVORIKA_SEO_POLICY=legacy`.

[`scripts/deploy-vps.sh`](../../scripts/deploy-vps.sh) resolves `NAVORIKA_SEO_POLICY` from the calling shell environment or `.env.production.local` / `.env.production` / `.env.local` / `.env` and passes it cleanly into both `npm run build` inside the isolated worktree and `pm2 restart navorika --update-env`.

- **What this restores**: Legacy `2,754`-URL `sitemap.xml`, `index, follow` metadata and full `hreflang` alternates across English Tier 3 and localized routes, and legacy homepage tool/category/toolkit visibility in `HomePage`.
- **What remains in code**: Consolidated `Navbar`/`Footer`, `/hubs/cad-print-vector`, enriched tool copy, and 308 redirects in `next.config.ts`.

```bash
# Persist across future restarts & rebuilds on the Debian VPS without advancing HEAD prematurely:
cd /var/www/navorika
git fetch origin main
grep -v '^NAVORIKA_SEO_POLICY=' .env.production.local 2>/dev/null > /tmp/env.prod.tmp || true
printf 'NAVORIKA_SEO_POLICY=legacy\n' >> /tmp/env.prod.tmp
install -m 600 /tmp/env.prod.tmp /var/www/navorika/.env.production.local
rm -f /tmp/env.prod.tmp

# Rebuild static HTML + sitemap in isolated worktree from target commit and swap live release:
TARGET_SHA=$(git rev-parse origin/main)
NAVORIKA_SEO_POLICY=legacy bash <(git show "$TARGET_SHA:scripts/deploy-vps.sh") "$TARGET_SHA"
```

### 7.3 Rollback Method 2 — Full Previous-Release Rollback (Restores Homepage, Navigation, AND Metadata/Sitemap)

To revert homepage copy/layout, global navigation links (`Navbar`/`Footer` with `LanguageSwitcher`), AND legacy metadata/sitemap completely:

#### Option A — Revert PR Merge Commit on `main` & Deploy Safely

```bash
# Locally or from authorized repo clone:
git checkout main
git pull --ff-only origin main
git revert -m 1 <merge-commit-sha>
git push origin main

# On Debian VPS (fetch only; deploy-vps.sh handles advancing main safely after isolated build):
cd /var/www/navorika
git fetch origin main
TARGET_SHA=$(git rev-parse origin/main)
bash <(git show "$TARGET_SHA:scripts/deploy-vps.sh") "$TARGET_SHA"
```

#### Option B — Immediate On-VPS Snapshot Restore (Using Prebuilt Backup Created by `deploy-vps.sh`)

When `deploy-vps.sh` deploys, it saves the previous commit hash, `previous-seo-policy`, `.env*` snapshot, `.next`, and `node_modules` to `/var/backups/navorika/release.<id>`:

```bash
# On Debian VPS (restores prebuilt backup snapshot, .env*, SEO policy, and branch main):
BACKUP_DIR=$(ls -dt /var/backups/navorika/release.* | head -n 1)
PREV_SHA=$(cat "$BACKUP_DIR/previous-commit")
RESTORE_POLICY=$(cat "$BACKUP_DIR/previous-seo-policy" 2>/dev/null || echo consolidated)
if [ "$RESTORE_POLICY" = "__UNSET__" ] || [ -z "$RESTORE_POLICY" ]; then
  RESTORE_POLICY="consolidated"
fi

cd /var/www/navorika
pm2 stop navorika
rm -rf .next node_modules
cp -a "$BACKUP_DIR/.next" .next
cp -a "$BACKUP_DIR/node_modules" node_modules
if [ -d "$BACKUP_DIR/env" ]; then
  for ENVFILE in .env .env.local .env.production .env.production.local; do
    if [ -f "$BACKUP_DIR/env/$ENVFILE" ]; then
      install -m 600 "$BACKUP_DIR/env/$ENVFILE" "/var/www/navorika/$ENVFILE"
    else
      rm -f "/var/www/navorika/$ENVFILE"
    fi
  done
fi
git checkout -B main "$PREV_SHA"
NAVORIKA_SEO_POLICY="$RESTORE_POLICY" pm2 restart navorika --update-env
pm2 save
```

### 7.4 Post-Deployment Production Verification Commands

```bash
# 1. Confirm sitemap count (~149) and HTTP 200
curl -sI https://navorika.com/sitemap.xml | head -n 5
curl -s https://navorika.com/sitemap.xml | grep -c '<loc>'

# 2. Confirm robots.txt allows Tier 3 crawling & references sitemap
curl -s https://navorika.com/robots.txt

# 3. Confirm Tier 1 & protected localized pages render index, follow and no X-Robots-Tag noindex
for p in / /hubs/cad-print-vector /tools/pdf-to-cdr-converter /tools/step-to-3d-pdf-converter /ru/tools/pdf-to-cdr-converter /es/tools/rgb-cmyk-image-checker; do
  echo "=== $p ==="
  curl -sI "https://navorika.com$p" | grep -iE "HTTP/|x-robots-tag"
  curl -s "https://navorika.com$p" | grep -oE '<meta name="robots" content="[^"]+"|<link rel="canonical" href="[^"]+"'
done

# 4. Confirm Tier 3 pages remain HTTP 200 with noindex, follow and zero homepage canonicalization
for p in /tools/brrrr-calculator /tools/bmr-calculator /paper-sizes/us-letter-vs-a4 /fr /pt/tools/heic-to-jpg; do
  echo "=== $p ==="
  curl -sI "https://navorika.com$p" | grep -iE "HTTP/|x-robots-tag"
  curl -s "https://navorika.com$p" | grep -oE '<meta name="robots" content="[^"]+"|<link rel="canonical" href="[^"]+"'
done
```

---

## 8. Phase 9 — Post-Deploy Google Search Console Checklist

After the PR is approved, merged, deployed, and verified live with `curl`:

1. **Sitemaps**: Re-submit `https://navorika.com/sitemap.xml` in Search Console and verify discovered count updates cleanly to **149 URLs**.
2. **Priority Re-Indexing (URL Inspection -> Request Indexing)**:
   - `/` and `/hubs/cad-print-vector`
   - Top Tier 1 tools: `/tools/pdf-to-cdr-converter`, `/tools/step-to-3d-pdf-converter`, `/tools/rgb-cmyk-image-checker`, `/tools/cdr-version-converter`, `/tools/cdr-viewer`, `/tools/pdf-bleed-trim-checker`, `/tools/coreldraw-tools`, `/tools/jpg-to-dxf`
   - Top localized winners: `/ru/tools/pdf-to-cdr-converter`, `/es/tools/rgb-cmyk-image-checker`, `/pt/tools/pdf-to-cdr-converter`
3. **Sample Tier 3 Spot Inspection**: Inspect 2–3 Tier 3 URLs (e.g., `/tools/brrrr-calculator`, `/fr`, `/pt/tools/heic-to-jpg`) via Live Test to confirm Googlebot fetches HTTP 200 and detects `noindex, follow` (not blocked by `robots.txt`).
4. **Monitor Coverage & Search Performance (Days 1–28)**:
   - Expect `Excluded by ‘noindex’ tag` to grow cleanly as Tier 3 URLs are recrawled while `Discovered – currently not indexed` (`592`) drains over time.
   - Monitor impressions, clicks, and average position on core **CAD / CorelDRAW / Print / Vector** queries vs. the Nov 1–20 pre-collapse baseline.
