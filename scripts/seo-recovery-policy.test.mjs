import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import sitemapModule from '../src/app/sitemap.ts';
import robotsModule from '../src/app/robots.ts';
import { tools, categories } from '../src/data/registry.ts';
import { toolkits } from '../src/data/taxonomy.ts';
import { guidesMetadata } from '../src/lib/guidesMetadata.ts';
import {
  PROTECTED_LOCALIZED_TOOL_PATHS,
  TIER_1_GUIDE_SLUGS,
  TIER_1_TOOL_SLUGS,
  TIER_2_PROVEN_TOOL_SLUGS,
  TIER_2_FLAGSHIP_TOOL_SLUGS,
  getGuideIndexability,
  getLocalizedToolIndexability,
  getRouteIndexability,
  getToolIndexability,
  getIndexableLanguageAlternates,
  getIndexablePublicPageAlternates,
} from '../src/lib/seo/indexability.ts';
import { createToolMetadata } from '../src/lib/seo/toolPage.ts';
import { cadToolPages } from '../src/data/tool-pages/cad.ts';
import { corelDrawToolPages } from '../src/data/tool-pages/coreldraw.ts';
import { pdfToolPages } from '../src/data/tool-pages/pdf.ts';
import { imageToolPages } from '../src/data/tool-pages/image.ts';
import { financeToolPages } from '../src/data/tool-pages/finance.ts';
import { healthToolPages } from '../src/data/tool-pages/health.ts';

const sitemap = typeof sitemapModule === 'function' ? sitemapModule : sitemapModule.default;
const robots = typeof robotsModule === 'function' ? robotsModule : robotsModule.default;

const BASE = 'https://navorika.com';
const consolidatedEntries = await sitemap();
const consolidatedUrls = consolidatedEntries.map((entry) => entry.url);

test('Tier 1 priority CAD, CorelDRAW, vector and print tools and guides remain indexable and in sitemap', () => {
  const requiredTier1 = [
    '/tools/pdf-to-cdr-converter',
    '/tools/step-to-3d-pdf-converter',
    '/tools/rgb-cmyk-image-checker',
    '/tools/jpg-to-cdr-converter',
    '/tools/png-to-cdr-converter',
    '/tools/cdr-version-converter',
    '/tools/cdr-viewer',
    '/tools/word-to-cdr-converter',
    '/tools/pdf-bleed-trim-checker',
    '/tools/coreldraw-tools',
    '/tools/svg-dimensions-checker',
    '/tools/eps-to-cdr-converter',
    '/tools/jpg-to-dxf',
    '/guides/newer-cdr-older-coreldraw',
    '/guides/open-cdr-without-coreldraw',
    '/hubs/cad-print-vector',
  ];

  for (const path of requiredTier1) {
    const decision = getRouteIndexability(path);
    assert.equal(decision.indexable, true, `Expected ${path} to be indexable`);
    assert.equal(decision.inSitemap, true, `Expected ${path} in sitemap`);
    assert.deepEqual(decision.robots, { index: true, follow: true }, `Expected index, follow for ${path}`);
    assert.ok(consolidatedUrls.includes(`${BASE}${path}`), `Missing Tier 1 URL in sitemap: ${path}`);
  }

  for (const slug of TIER_1_TOOL_SLUGS) {
    assert.equal(getToolIndexability(slug).tier, 'tier1');
    assert.ok(consolidatedUrls.includes(`${BASE}/tools/${slug}`), `Missing Tier 1 tool ${slug}`);
  }
  for (const slug of TIER_1_GUIDE_SLUGS) {
    assert.equal(getGuideIndexability(slug).tier, 'tier1');
    assert.ok(consolidatedUrls.includes(`${BASE}/guides/${slug}`), `Missing Tier 1 guide ${slug}`);
  }
});

test('Tier 2 proven English winners remain indexable and in sitemap', () => {
  const requiredTier2 = [
    'merge-xml-files',
    'pdf-page-size-checker',
    'image-scaling-calculator',
    'aspect-ratio-padding-calculator',
    'audio-bitrate-calculator',
    'heic-to-jpg',
    'change-image-resolution',
    'image-megapixel-calculator',
    'mov-to-mp3-converter',
    'webm-to-mp3-converter',
    'html-to-image',
    'construction-cost-calculator',
    'shed-ramp-angle-calculator',
  ];

  for (const slug of requiredTier2) {
    const decision = getToolIndexability(slug);
    assert.equal(decision.indexable, true, `Expected Tier 2 tool ${slug} indexable`);
    assert.equal(decision.inSitemap, true, `Expected Tier 2 tool ${slug} in sitemap`);
    assert.ok(consolidatedUrls.includes(`${BASE}/tools/${slug}`), `Missing Tier 2 URL /tools/${slug}`);
  }
  for (const slug of [...TIER_2_PROVEN_TOOL_SLUGS, ...TIER_2_FLAGSHIP_TOOL_SLUGS]) {
    assert.equal(getToolIndexability(slug).indexable, true, slug);
  }
});

test('Exact 12 protected localized CAD/CorelDRAW/vector/print winners are indexable; other localized routes are noindex, follow', () => {
  assert.equal(PROTECTED_LOCALIZED_TOOL_PATHS.size, 12);
  for (const path of PROTECTED_LOCALIZED_TOOL_PATHS) {
    const [, locale, , slug] = path.split('/');
    const decision = getLocalizedToolIndexability(locale, slug);
    assert.equal(decision.indexable, true, path);
    assert.equal(decision.inSitemap, true, path);
    assert.deepEqual(decision.robots, { index: true, follow: true }, path);
    assert.ok(consolidatedUrls.includes(`${BASE}${path}`), `Protected localized winner missing from sitemap: ${path}`);
  }

  // Localized non-CAD/print tools and unapproved localized routes must be noindex, follow
  for (const path of [
    '/pt/tools/heic-to-jpg',
    '/pt/tools/merge-xml-files',
    '/ru/tools/image-megapixel-calculator',
    '/it/tools/merge-xml-files',
    '/fr/tools/brrrr-calculator',
    '/de/tools/website-worth-calculator',
    '/ar/tools/loan-emi-calculator',
    '/id/tools/pdf-to-cdr-converter',
    '/fr',
    '/es/about',
  ]) {
    const decision = getRouteIndexability(path);
    assert.equal(decision.indexable, false, `Expected ${path} to be non-indexable`);
    assert.equal(decision.inSitemap, false, `Expected ${path} excluded from sitemap`);
    assert.deepEqual(decision.robots, { index: false, follow: true }, `Expected noindex, follow for ${path}`);
    assert.equal(consolidatedUrls.includes(`${BASE}${path}`), false, `Noindexed ${path} leaked into sitemap`);
  }
});

test('Tier 3 finance, health, pet, paper sizes, mac/iphone guides, and low-value calculators are noindex, follow and preserved on disk', () => {
  const tier3ToolSlugs = [
    'uk-vat-calculator',
    'brrrr-calculator',
    'cap-rate-calculator',
    'tax-calculator',
    'heart-rate-calculator',
    'bmr-calculator',
    'body-fat-calculator',
    'calorie-calculator',
    'caffeine-half-life-calculator',
    'cat-calorie-calculator',
    'dog-age-breed-specific-calculator',
    'water-tank-calculator',
    'cubic-yard-calculator',
    'roof-pitch-calculator',
    'website-worth-calculator',
    'reverse-sales-tax-calculator',
    'speaker-dust-cleaning-sound',
    'fps-calculator',
    'fertilizer-calculator',
    'hrv-baseline-deviation-calculator',
  ];

  for (const slug of tier3ToolSlugs) {
    const decision = getToolIndexability(slug);
    assert.equal(decision.indexable, false, `Expected Tier 3 tool ${slug} to be non-indexable`);
    assert.deepEqual(decision.robots, { index: false, follow: true }, slug);
    assert.equal(consolidatedUrls.includes(`${BASE}/tools/${slug}`), false, `${slug} leaked into sitemap`);
    if (tools.some((tool) => tool.slug === slug)) {
      assert.ok(existsSync(`src/app/(english)/tools/${slug}/page.tsx`), `Existing tool route must stay live: ${slug}`);
    }
  }

  for (const path of [
    '/paper-sizes',
    '/paper-sizes/a3',
    '/paper-sizes/a4',
    '/paper-sizes/us-letter-vs-a4',
    '/paper-size-converter',
    '/guides/free-video-editing-software-for-mac',
    '/guides/how-to-copy-and-paste-on-macbook',
    '/guides/how-to-clear-icloud-storage',
    '/guides/how-to-show-battery-percentage-on-mac',
    '/guides/how-to-clean-phone-speaker',
  ]) {
    const decision = getRouteIndexability(path);
    assert.equal(decision.indexable, false, path);
    assert.deepEqual(decision.robots, { index: false, follow: true }, path);
    assert.equal(consolidatedUrls.includes(`${BASE}${path}`), false, path);
  }
});

test('Generated metadata enforces indexable canonicals and strips hreflang links to noindexed locales', () => {
  const cdrMeta = createToolMetadata(corelDrawToolPages['pdf-to-cdr-converter']);
  assert.deepEqual(cdrMeta.robots, { index: true, follow: true });
  assert.equal(cdrMeta.alternates?.canonical, `${BASE}/tools/pdf-to-cdr-converter`);
  assert.deepEqual(Object.keys(cdrMeta.alternates?.languages ?? {}).sort(), ['en', 'pt', 'ru', 'x-default']);

  const stepMeta = createToolMetadata(cadToolPages['step-to-3d-pdf-converter']);
  assert.deepEqual(stepMeta.robots, { index: true, follow: true });
  assert.deepEqual(Object.keys(stepMeta.alternates?.languages ?? {}).sort(), ['de', 'en', 'ru', 'x-default']);

  const taxMeta = createToolMetadata(financeToolPages['tax-calculator']);
  assert.deepEqual(taxMeta.robots, { index: false, follow: true });
  assert.equal(taxMeta.alternates?.canonical, `${BASE}/tools/tax-calculator`);
  assert.equal(taxMeta.alternates?.languages, undefined);

  const bmrMeta = createToolMetadata(healthToolPages['bmr-calculator']);
  assert.deepEqual(bmrMeta.robots, { index: false, follow: true });
  assert.equal(bmrMeta.alternates?.canonical, `${BASE}/tools/bmr-calculator`);
  assert.equal(bmrMeta.alternates?.languages, undefined);

  const bleedMeta = createToolMetadata(pdfToolPages['pdf-bleed-trim-checker']);
  assert.deepEqual(bleedMeta.robots, { index: true, follow: true });
  assert.equal(bleedMeta.alternates?.languages, undefined);

  assert.equal(getIndexableLanguageAlternates('heic-to-jpg'), undefined);
  assert.equal(getIndexablePublicPageAlternates('/about'), undefined);
  assert.equal(getIndexableLanguageAlternates('rgb-cmyk-image-checker')?.es, `${BASE}/es/tools/rgb-cmyk-image-checker`);
});

test('Sitemap size, uniqueness, indexability invariant, and robots.txt crawlability hold', async () => {
  assert.equal(new Set(consolidatedUrls).size, consolidatedUrls.length);
  assert.ok(consolidatedUrls.length >= 120 && consolidatedUrls.length <= 160, `Expected 120-160 sitemap URLs, got ${consolidatedUrls.length}`);

  for (const url of consolidatedUrls) {
    const decision = getRouteIndexability(url);
    assert.equal(decision.indexable, true, `Non-indexable URL in sitemap: ${url}`);
    assert.equal(decision.inSitemap, true, `Excluded URL in sitemap: ${url}`);
  }

  const robotsConfig = robots();
  const rules = Array.isArray(robotsConfig.rules) ? robotsConfig.rules : [robotsConfig.rules];
  const disallowList = rules.flatMap((rule) => (Array.isArray(rule.disallow) ? rule.disallow : [rule.disallow]).filter(Boolean));
  assert.equal(disallowList.includes('/tools/'), false, 'robots.txt must not block /tools/ so Googlebot can read noindex, follow tags');
  assert.equal(disallowList.includes('/guides/'), false, 'robots.txt must not block /guides/');
  assert.equal(robotsConfig.sitemap, `${BASE}/sitemap.xml`);
});

test('Rollback switch NAVORIKA_SEO_POLICY=legacy restores legacy indexability and full sitemap', async () => {
  const prev = process.env.NAVORIKA_SEO_POLICY;
  try {
    process.env.NAVORIKA_SEO_POLICY = 'legacy';
    assert.equal(getRouteIndexability('/tools/brrrr-calculator', { policyMode: 'legacy' }).indexable, true);
    assert.equal(getRouteIndexability('/fr/tools/heic-to-jpg', { policyMode: 'legacy' }).indexable, true);
    const legacyEntries = await sitemap();
    assert.ok(legacyEntries.length > 2500, `Expected legacy sitemap > 2500 URLs, got ${legacyEntries.length}`);
    assert.ok(legacyEntries.some((entry) => entry.url === `${BASE}/tools/brrrr-calculator`));
  } finally {
    if (prev === undefined) delete process.env.NAVORIKA_SEO_POLICY;
    else process.env.NAVORIKA_SEO_POLICY = prev;
  }
});

test('Navigation consolidation removes Finance/Health links and global language dropdown', () => {
  const navbar = readFileSync('src/components/Navbar.tsx', 'utf8');
  const localizedNavbar = readFileSync('src/components/i18n/LocalizedNavbar.tsx', 'utf8');
  const footer = readFileSync('src/components/footer/Footer.tsx', 'utf8');

  assert.doesNotMatch(navbar, /LanguageSwitcher|finance-calculators|health-calculators/);
  assert.doesNotMatch(localizedNavbar, /LanguageSwitcher/);
  assert.doesNotMatch(footer, /finance-calculators|health-calculators|LanguageSwitcher/);
  assert.match(navbar, /CAD & 3D Tools/);
  assert.match(navbar, /CorelDRAW Tools/);
  assert.match(navbar, /Print & Prepress/);
  assert.match(footer, /href="\/tools"/);
  assert.match(footer, /href="\/hubs\/cad-print-vector"/);

  // Sanity check that legacy categories & toolkits still exist in registry/taxonomy without breaking routes
  assert.ok(categories.some((c) => c.slug === 'finance-calculators'));
  assert.ok(categories.some((c) => c.slug === 'health-calculators'));
  assert.ok(toolkits.length > 0);
  assert.ok(guidesMetadata.length > 0);
  assert.ok(imageToolPages['rgb-cmyk-image-checker']);
});

test('Full 2,789-route manifest matches centralized indexability policy cleanly', () => {
  const manifest = JSON.parse(readFileSync('docs/seo-recovery/url-classification-manifest.json', 'utf8'));
  assert.equal(manifest.length, 2789, 'Manifest must classify all 2,789 baseline routes');

  let manifestIndexable = 0;
  let manifestSitemap = 0;
  for (const row of manifest) {
    const decision = getRouteIndexability(row.url);
    const expectedDirective = `${decision.robots.index ? 'index' : 'noindex'}, ${decision.robots.follow ? 'follow' : 'nofollow'}`;
    assert.equal(row.proposed_indexability, expectedDirective, `Manifest robots mismatch on ${row.url}`);
    assert.equal(row.sitemap_inclusion, decision.inSitemap, `Manifest sitemap mismatch on ${row.url}`);
    if (decision.indexable) manifestIndexable++;
    if (decision.inSitemap) manifestSitemap++;
  }
  assert.equal(manifestIndexable, 149);
  assert.equal(manifestSitemap, 149);
});

test('CI helper scripts/seo-policy-snapshot.mjs runs cleanly without inline module eval', () => {
  const raw = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seo-policy-snapshot.mjs'], {
    encoding: 'utf8',
  });
  const snap = JSON.parse(raw);
  assert.equal(snap.protectedLocalizedPaths.length, 12);
  assert.deepEqual(new Set(snap.protectedLocalizedPaths), PROTECTED_LOCALIZED_TOOL_PATHS);
  assert.equal(snap.englishTools['pdf-to-cdr-converter']?.indexable, true);
  assert.equal(snap.englishTools['brrrr-calculator']?.indexable, false);
});

test('Resolved OpenGraph asset replaces broken /guides/can-chatgpt-make-videos/opengraph-image reference', () => {
  assert.ok(existsSync('public/images/guides/can-chatgpt-make-videos.png'));
  assert.equal(existsSync('src/app/(english)/guides/can-chatgpt-make-videos/opengraph-image.tsx'), false);
  const guidePage = readFileSync('src/app/(english)/guides/can-chatgpt-make-videos/page.tsx', 'utf8');
  const guidesHub = readFileSync('src/app/(english)/guides/page.tsx', 'utf8');
  assert.doesNotMatch(guidePage, /\/guides\/can-chatgpt-make-videos\/opengraph-image/);
  assert.doesNotMatch(guidesHub, /\/guides\/can-chatgpt-make-videos\/opengraph-image/);
  assert.match(guidePage, /\/images\/guides\/can-chatgpt-make-videos\.png/);
  assert.match(guidesHub, /\/images\/guides\/can-chatgpt-make-videos\.png/);
});

test('Public capability checks are the only API crawl exceptions', () => {
  const rule = robots().rules.find(r => r.userAgent === '*');
  assert.ok(rule.disallow.includes('/api/'));
  assert.deepEqual(rule.allow.filter(path => path.startsWith('/api')), [
    '/api/coreldraw/capabilities$',
    '/api/step-to-3d-pdf/capabilities$',
  ]);
});

test('English flagship tools have explicit modification dates and a homepage return conversion', () => {
  for (const slug of ['pdf-to-cdr-converter', 'cdr-to-pdf-converter', 'cdr-viewer', 'rgb-cmyk-image-checker', 'step-to-3d-pdf-converter']) {
    const page = consolidatedEntries.find(entry => entry.url === `${BASE}/tools/${slug}`);
    assert.match(page?.lastModified ?? '', /^\d{4}-\d{2}-\d{2}$/, slug);
  }
  const home = readFileSync('src/app/(english)/page.tsx', 'utf8');
  assert.ok(home.includes('href="/tools/cdr-to-pdf-converter"'));
  assert.ok(!home.includes('no verified open-source native CDR writer'));
});

test('Initial PDF conversion markup explains CDR7 without enabling unverified output', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const mod = await import('../src/components/tools/coreldraw/CorelServerTool.tsx');
  const Tool = typeof mod.default === 'function' ? mod.default : mod.default.default;
  const html = renderToStaticMarkup(createElement(Tool, { config: {
    kind: 'pdf-to-corel', inputFormats: ['pdf'], defaultOutput: 'svg',
    outputChoices: [{ value: 'svg', label: 'SVG' }], uploadLabel: 'PDF', uploadHelp: '',
  } }));
  assert.match(html, /<option(?=[^>]*disabled)(?=[^>]*value="cdr")[^>]*>[^<]*Native CorelDRAW 7/);
  assert.match(html, /<option[^>]*value="svg"[^>]*selected/);
});

test('Consolidated sitemap has one real non-future date for every URL', async () => {
  const { latestDate } = await import('../src/lib/seo/sitemapLastmod.ts');
  assert.equal(consolidatedEntries.length, 149);
  for (const { url, lastModified } of consolidatedEntries) {
    assert.match(lastModified, /^\d{4}-\d{2}-\d{2}$/, url);
    assert.equal(latestDate(url, lastModified), lastModified);
  }
  assert.equal(latestDate('/unknown'), undefined);
  for (const date of ['2026-02-29', '2026-14-01', '2099-01-01', 'today', '']) {
    assert.throws(() => latestDate('/test', date), /Invalid sitemap date/);
  }
});

test('Release snapshots preserve unchanged dates and isolate translations', async () => {
  const { snapshot } = await import('./sitemap-state.cjs');
  const paths = ['/tools/pdf-to-cdr-converter', '/ru/tools/pdf-to-cdr-converter'];
  const entries = paths.map(path => ({ url: BASE + path, lastModified: '2026-10-01' }));
  const original = snapshot(entries, null, '2026-11-01', path => [path]);
  assert.equal(original[paths[0]].date, '2026-10-01');
  assert.deepEqual(snapshot(entries, original, '2026-11-02', path => [path]), original);
  const changed = snapshot(entries, original, '2026-11-03', path => path === paths[0] ? ['edited'] : [path]);
  assert.equal(changed[paths[0]].date, '2026-11-03');
  assert.deepEqual(changed[paths[1]], original[paths[1]]);
  assert.deepEqual(snapshot(entries, changed, '2026-11-04', path => path === paths[0] ? ['edited'] : [path]), changed);
});
