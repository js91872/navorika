import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { getRouteIndexability, getIndexableLanguageAlternates } from '../src/lib/seo/indexability.ts';

const base = process.env.SEO_BASE_URL || 'http://127.0.0.1:3122';
const expectedLegacy = process.env.NAVORIKA_SEO_POLICY === 'legacy';

let server;
let serverLog = '';

async function startServerIfNeeded() {
  if (process.env.SEO_BASE_URL) return;
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3122'],
    { stdio: ['ignore', 'pipe', 'pipe'], env: process.env },
  );
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });

  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      // Wait for Next server startup
    }
    if (server.exitCode != null) throw new Error(`Server exited early: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for production server: ${serverLog}`);
}

function parseMetaRobots(html) {
  const match = html.match(/<meta\s+name=["']robots["']\s+content=["']([^"']+)["']/i)
    || html.match(/<meta\s+content=["']([^"']+)["']\s+name=["']robots["']/i);
  return match?.[1] ?? '';
}

function parseCanonical(html) {
  const match = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)
    || html.match(/<link\s+href=["']([^"']+)["']\s+rel=["']canonical["']/i);
  return match?.[1] ?? '';
}

function parseHreflangs(html) {
  const out = {};
  const tagRegex = /<link\b[^>]*rel=["']alternate["'][^>]*>/gi;
  for (const [tag] of html.matchAll(tagRegex)) {
    const lang = tag.match(/hrefLang=["']([^"']+)["']/i)?.[1];
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (lang && href) out[lang.toLowerCase()] = href;
  }
  return out;
}

function isAllowedByRobots(path, disallowPrefixes) {
  return !disallowPrefixes.some((prefix) => path.startsWith(prefix));
}

try {
  await startServerIfNeeded();

  // 1. Check /robots.txt
  const robotsRes = await fetch(`${base}/robots.txt`);
  assert.equal(robotsRes.status, 200, 'robots.txt status');
  const robotsTxt = await robotsRes.text();
  assert.match(robotsTxt, /Sitemap:\s*https:\/\/navorika\.com\/sitemap\.xml/i);
  const disallowPrefixes = [...robotsTxt.matchAll(/^Disallow:\s*(\S+)$/gim)].map((m) => m[1]);

  // 2. Check /sitemap.xml
  const smRes = await fetch(`${base}/sitemap.xml`, { redirect: 'manual' });
  assert.equal(smRes.status, 200, 'sitemap.xml HTTP 200');
  const smXml = await smRes.text();
  const sitemapUrls = [...smXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, 'Unique sitemap URLs');

  if (expectedLegacy) {
    assert.ok(sitemapUrls.length > 2500, `Expected legacy sitemap > 2500 URLs, got ${sitemapUrls.length}`);
  } else {
    assert.equal(sitemapUrls.length, 149, `Expected 149 consolidated sitemap URLs, got ${sitemapUrls.length}`);
  }

  // 3. Validate EVERY single URL in sitemap.xml against live HTML + headers + canonical + hreflang + robots.txt
  const policyMode = expectedLegacy ? 'legacy' : 'consolidated';
  let hreflangChecked = 0;

  for (const fullUrl of sitemapUrls) {
    const parsed = new URL(fullUrl);
    const path = parsed.pathname || '/';
    const res = await fetch(`${base}${path}`, { redirect: 'manual' });
    assert.equal(res.status, 200, `${fullUrl} returned HTTP ${res.status} (redirect/error not allowed in sitemap)`);

    const xRobots = res.headers.get('x-robots-tag');
    assert.ok(!xRobots || !/noindex|nofollow|none/i.test(xRobots), `Contradictory X-Robots-Tag on ${fullUrl}: ${xRobots}`);
    assert.equal(isAllowedByRobots(path, disallowPrefixes), true, `Blocked by robots.txt: ${fullUrl}`);

    const html = await res.text();
    const robotsMeta = parseMetaRobots(html);
    assert.equal(robotsMeta, 'index, follow', `Expected index, follow meta on ${fullUrl}, got '${robotsMeta}'`);

    const canonical = parseCanonical(html);
    const expectedCanonical = path === '/' ? 'https://navorika.com' : `https://navorika.com${path}`;
    if (!expectedLegacy) {
      assert.equal(canonical, expectedCanonical, `Canonical mismatch on ${fullUrl}: ${canonical}`);
    } else {
      assert.ok(canonical.startsWith('https://navorika.com'), `Invalid canonical on ${fullUrl}: ${canonical}`);
    }

    const hreflangs = parseHreflangs(html);
    for (const [langKey, altUrl] of Object.entries(hreflangs)) {
      const altDecision = getRouteIndexability(altUrl, { policyMode });
      assert.equal(altDecision.indexable, true, `hreflang '${langKey}' on ${fullUrl} points to non-indexable ${altUrl}`);
      hreflangChecked++;
    }

    if (!expectedLegacy && /^(\/(fr|it|pt|es|ar|ru|de))?\/tools\/([^/]+)$/.test(path)) {
      const slug = path.split('/').pop();
      const expectedAlternates = getIndexableLanguageAlternates(slug, { policyMode });
      if (expectedAlternates) {
        assert.deepEqual(
          Object.keys(hreflangs).sort(),
          Object.keys(expectedAlternates).sort(),
          `hreflang keys mismatch on ${fullUrl}`,
        );
      }
    }
  }

  // 4. Verify fixed OpenGraph static asset & legacy redirect + coverage routes
  if (!expectedLegacy) {
    const ogLegacy = await fetch(`${base}/guides/can-chatgpt-make-videos/opengraph-image`, { redirect: 'manual' });
    assert.equal(ogLegacy.status, 308, 'Legacy OG URL redirects permanently');
    assert.equal(ogLegacy.headers.get('location'), '/images/guides/can-chatgpt-make-videos.png');

    const ogImg = await fetch(`${base}/images/guides/can-chatgpt-make-videos.png`, { redirect: 'manual' });
    assert.equal(ogImg.status, 200);
    assert.match(ogImg.headers.get('content-type') || '', /^image\/png/);

    // Spot-check Tier 3 live routes: HTTP 200, noindex, follow, self-canonical, no hreflang leaks, allowed by robots.txt
    const tier3Routes = [
      '/tools/uk-vat-calculator',
      '/tools/brrrr-calculator',
      '/tools/cap-rate-calculator',
      '/tools/tax-calculator',
      '/tools/heart-rate-calculator',
      '/tools/bmr-calculator',
      '/tools/body-fat-calculator',
      '/tools/calorie-calculator',
      '/tools/caffeine-half-life-calculator',
      '/tools/cat-calorie-calculator',
      '/tools/dog-age-breed-specific-calculator',
      '/tools/water-tank-calculator',
      '/tools/cubic-yard-calculator',
      '/tools/roof-pitch-calculator',
      '/tools/website-worth-calculator',
      '/paper-sizes',
      '/paper-sizes/us-letter-vs-a4',
      '/guides/free-video-editing-software-for-mac',
      '/guides/how-to-copy-and-paste-on-macbook',
      '/guides/how-to-clear-icloud-storage',
      '/guides/how-to-show-battery-percentage-on-mac',
      '/guides/how-to-clean-phone-speaker',
      '/guides/can-chatgpt-make-videos',
      '/fr',
      '/es/about',
      '/pt/tools/heic-to-jpg',
      '/pt/tools/merge-xml-files',
      '/ru/tools/image-megapixel-calculator',
      '/it/tools/merge-xml-files',
      '/ar/tools/loan-emi-calculator',
    ];

    for (const path of tier3Routes) {
      assert.equal(isAllowedByRobots(path, disallowPrefixes), true, `Tier 3 URL must remain crawlable: ${path}`);
      const res = await fetch(`${base}${path}`, { redirect: 'manual' });
      assert.equal(res.status, 200, `Tier 3 route ${path} must remain accessible (HTTP 200)`);
      const xRobots = res.headers.get('x-robots-tag');
      assert.ok(!xRobots || !/index/i.test(xRobots) || /noindex/i.test(xRobots));
      const html = await res.text();
      assert.equal(parseMetaRobots(html), 'noindex, follow', `Expected noindex, follow on ${path}`);
      const canonical = parseCanonical(html);
      assert.notEqual(canonical, 'https://navorika.com', `Tier 3 route ${path} must not canonicalize to homepage`);
      assert.equal(Object.keys(parseHreflangs(html)).length, 0, `No hreflang leaks on Tier 3 route ${path}`);
    }
  } else {
    // Legacy rollback checks: Tier 3 pages return index, follow in legacy build
    for (const path of ['/tools/brrrr-calculator', '/fr', '/pt/tools/heic-to-jpg']) {
      const res = await fetch(`${base}${path}`, { redirect: 'manual' });
      assert.equal(res.status, 200, path);
      const html = await res.text();
      assert.equal(parseMetaRobots(html), 'index, follow', `Expected legacy index, follow on ${path}`);
    }
  }

  console.log(
    JSON.stringify({
      policyMode,
      sitemapUrlsVerified: sitemapUrls.length,
      hreflangLinksVerified: hreflangChecked,
      robotsTxtOk: true,
      ogAssetVerified: !expectedLegacy,
    }, null, 2),
  );
} finally {
  server?.kill('SIGTERM');
}
