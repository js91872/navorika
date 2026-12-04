import {
  isLocale,
  isTranslatedTool,
  languageAlternates,
  locales,
  localizedPath,
  publicPageAlternates,
  type Locale,
  type TranslatedTool,
} from '@/lib/i18n/config';
import { toolsUnderReview } from '@/lib/seo/toolReview';

export type SeoTier = 'tier1' | 'tier2' | 'tier3';
export type SeoPolicyMode = 'consolidated' | 'legacy';

export interface RouteIndexabilityDecision {
  tier: SeoTier;
  indexable: boolean;
  inSitemap: boolean;
  robots: { index: boolean; follow: boolean };
  reason: string;
}

export const BASE_URL = 'https://navorika.com';

/**
 * Rollback switch: set NAVORIKA_SEO_POLICY=legacy before building/starting to
 * restore the pre-consolidation indexability and sitemap behavior.
 */
export function getSeoPolicyMode(override?: SeoPolicyMode): SeoPolicyMode {
  if (override) return override;
  return process.env.NAVORIKA_SEO_POLICY === 'legacy' ? 'legacy' : 'consolidated';
}

export const NON_CANONICAL_TOOL_SLUGS: ReadonlySet<string> = new Set([
  'developer-utils',
  'webmaster-seo-builder',
  'compress-image-to-20kb',
  'compress-image-to-50kb',
  'compress-image-to-100kb',
  'compress-image-to-200kb',
  'compress-jpg-to-100kb',
  'compress-png-to-100kb',
  'pdf-to-jpg',
  'jpg-to-pdf',
  'webp-to-pdf',
  'epoch-time-converter',
]);

export const FINANCE_SUITE_ROOT_SLUGS: ReadonlySet<string> = new Set([
  'cashflow-budget-architect',
  'investment-return-profiler',
  'loan-amortization-suite',
  'savings-retirement-hub',
  'taxation-compliance-deck',
  'wealth-inflation-matrix',
]);

export const QUARANTINED_TOOL_SLUGS: ReadonlySet<string> = new Set([
  ...toolsUnderReview,
  'obj-to-skp-converter',
]);

/**
 * Tier 1: English CAD, CorelDRAW, print, prepress, vector and engineering tools.
 */
export const TIER_1_TOOL_SLUGS: ReadonlySet<string> = new Set([
  'coreldraw-tools',
  'pdf-to-cdr-converter',
  'word-to-cdr-converter',
  'png-to-cdr-converter',
  'jpg-to-cdr-converter',
  'svg-to-cdr-converter',
  'ai-to-cdr-converter',
  'eps-to-cdr-converter',
  'cdr-viewer',
  'cdr-version-converter',
  'cdr-to-pdf-converter',
  'cdr-to-svg-converter',
  'cdr-to-png-converter',
  'cdr-to-jpg-converter',
  'cdr-to-eps-converter',
  'cdr-print-readiness-checker',
  'step-to-3d-pdf-converter',
  'jpg-to-dxf',
  'rgb-cmyk-image-checker',
  'cmyk-color-converter',
  'pdf-bleed-trim-checker',
  'print-bleed-calculator',
  'image-print-size-calculator',
  'ppi-calculator',
  'svg-dimensions-checker',
  'svg-to-png',
  'svg-to-ico',
]);

/**
 * Tier 1 supporting guides directly serving CAD, CorelDRAW, print, prepress & vector.
 */
export const TIER_1_GUIDE_SLUGS: ReadonlySet<string> = new Set([
  'newer-cdr-older-coreldraw',
  'open-cdr-without-coreldraw',
  'pdf-to-cdr-editing-guide',
  'print-bleed-trim-safe-area-guide',
  'best-coreldraw-print-format',
  'step-to-3d-pdf-conversion-guide',
  'how-to-convert-jpg-to-dxf',
  'svg-vs-cdr-guide',
  'word-to-cdr-formatting-guide',
  'eps-vs-cdr-guide',
  'raster-image-to-cdr-guide',
  'preserve-fonts-coreldraw-conversion',
  'rgb-vs-cmyk-for-printing',
  'psd-to-html-conversion-guide',
  'psd-to-html-email',
  'psd-to-responsive-html',
]);

/**
 * Tier 2 proven English winners from Search Console (excluding Tier 1 & Tier 3).
 */
export const TIER_2_PROVEN_TOOL_SLUGS: ReadonlySet<string> = new Set([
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
  'photo-storage-calculator',
  'construction-cost-calculator',
  'pdf-word-counter',
  'html-to-image',
  'shed-ramp-angle-calculator',
  'joist-deflection-calculator',
  'word-to-xml-converter',
  'crop-image',
  'image-file-size-estimator',
  'air-compressor-cfm-calculator',
  'resize-image-to-1000x1000',
  'image-bandwidth-calculator',
  'uuid-generator-validator',
  'ipv6-subnet-calculator',
  'image-metadata-viewer',
  'audio-video-tools',
  'saw-kerf-calculator',
  'webp-to-png',
  'typescript-to-zod-schema-converter',
  'heic-to-png',
  'cron-expression-humanizer',
]);

/**
 * Tier 2 flagship PDF, image, XML, EML, audio and developer utilities that anchor
 * the focused topical footprint without recreating thin/off-topic bloat.
 */
export const TIER_2_FLAGSHIP_TOOL_SLUGS: ReadonlySet<string> = new Set([
  'merge-pdf',
  'split-pdf',
  'compress-pdf',
  'rotate-pdf',
  'pdf-to-image',
  'image-to-pdf',
  'crop-pdf',
  'add-image-to-pdf',
  'pdf-metadata-editor',
  'extract-pdf-text',
  'compare-pdf',
  'markdown-to-pdf',
  'compress-image',
  'resize-image',
  'image-converter',
  'convert-jpg-to-png',
  'convert-png-to-jpg',
  'convert-png-to-webp',
  'image-color-picker',
  'psd-to-html',
  'exif-metadata-remover',
  'xml-to-word-converter',
  'json-formatter',
  'json-schema-validator',
  'json-to-yaml-converter',
  'yaml-to-json-converter',
  'base64-encoder',
  'jwt-decoder',
  'regex-tester',
  'qr-code-generator',
  'css-flexbox-generator',
  'eml-to-pdf',
  'eml-to-excel',
  'mp4-to-mp3-converter',
]);

export const TIER_2_GUIDE_SLUGS: ReadonlySet<string> = new Set([
  'json-formatting-guide',
  'how-to-convert-eml-to-excel',
  'webp-to-png-guide',
  'image-compression-guide',
  'how-to-compare-pdf-files',
  'base64-encoding-guide',
  'jwt-decoding-guide',
  'construction-estimate-quote-guide',
]);

export const INDEXABLE_CATEGORY_SLUGS: ReadonlySet<string> = new Set([
  'pdf-tools',
  'image-tools',
  'developer-tools',
  'construction-calculators',
]);

export const INDEXABLE_TOOLKIT_SLUGS: ReadonlySet<string> = new Set([
  'pdf-document-workflows',
  'image-optimization-tools',
  'web-developer-tools',
  'contractor-estimating-calculators',
]);

export const ESSENTIAL_SITE_PATHS: ReadonlySet<string> = new Set([
  '/',
  '/tools',
  '/categories',
  '/toolkits',
  '/guides',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/disclaimer',
  '/methodology',
  '/glossary',
  '/hubs/cad-print-vector',
]);

/**
 * Verified localized CAD, CorelDRAW, vector and print pages with >= 5 organic clicks
 * in the supplied Google Search Console 3-month performance report.
 */
export const PROTECTED_LOCALIZED_TOOL_PATHS: ReadonlySet<string> = new Set([
  '/ru/tools/pdf-to-cdr-converter',
  '/es/tools/rgb-cmyk-image-checker',
  '/pt/tools/pdf-to-cdr-converter',
  '/fr/tools/rgb-cmyk-image-checker',
  '/pt/tools/rgb-cmyk-image-checker',
  '/de/tools/step-to-3d-pdf-converter',
  '/de/tools/rgb-cmyk-image-checker',
  '/ru/tools/rgb-cmyk-image-checker',
  '/ru/tools/jpg-to-cdr-converter',
  '/ru/tools/svg-to-cdr-converter',
  '/ru/tools/cdr-viewer',
  '/ru/tools/step-to-3d-pdf-converter',
]);

export const TRUST_SLUGS: ReadonlySet<string> = new Set([
  'about',
  'contact',
  'privacy',
  'terms',
  'disclaimer',
  'methodology',
  'glossary',
]);

function normalizePath(pathOrUrl: string): string {
  const withoutOrigin = pathOrUrl.startsWith(BASE_URL)
    ? pathOrUrl.slice(BASE_URL.length)
    : pathOrUrl;
  const clean = withoutOrigin.split('?')[0].split('#')[0] || '/';
  if (clean.length > 1 && clean.endsWith('/')) return clean.slice(0, -1);
  return clean.startsWith('/') ? clean : `/${clean}`;
}

export function getToolIndexability(
  slug: string,
  options?: { policyMode?: SeoPolicyMode },
): RouteIndexabilityDecision {
  const mode = getSeoPolicyMode(options?.policyMode);

  if (QUARANTINED_TOOL_SLUGS.has(slug)) {
    return {
      tier: 'tier3',
      indexable: false,
      inSitemap: false,
      robots: { index: false, follow: true },
      reason: 'Quarantined or feature-gated beta tool under review.',
    };
  }

  if (mode === 'legacy') {
    const legacyExcluded = NON_CANONICAL_TOOL_SLUGS.has(slug) || FINANCE_SUITE_ROOT_SLUGS.has(slug);
    return {
      tier: legacyExcluded ? 'tier3' : 'tier2',
      indexable: true,
      inSitemap: !legacyExcluded,
      robots: { index: true, follow: true },
      reason: legacyExcluded
        ? 'Legacy policy: non-canonical or finance suite root excluded from sitemap.'
        : 'Legacy policy: all active English tools indexable.',
    };
  }

  if (NON_CANONICAL_TOOL_SLUGS.has(slug) || FINANCE_SUITE_ROOT_SLUGS.has(slug)) {
    return {
      tier: 'tier3',
      indexable: false,
      inSitemap: false,
      robots: { index: false, follow: true },
      reason: 'Non-canonical alias or finance suite hub consolidated into Tier 3 noindex.',
    };
  }

  if (TIER_1_TOOL_SLUGS.has(slug)) {
    return {
      tier: 'tier1',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Tier 1: Core CAD, CorelDRAW, print, prepress, or vector utility.',
    };
  }

  if (TIER_2_PROVEN_TOOL_SLUGS.has(slug)) {
    return {
      tier: 'tier2',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Tier 2: Proven English Search Console winner in target utility clusters.',
    };
  }

  if (TIER_2_FLAGSHIP_TOOL_SLUGS.has(slug)) {
    return {
      tier: 'tier2',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Tier 2: Flagship PDF, image, XML, EML, audio, or developer utility.',
    };
  }

  return {
    tier: 'tier3',
    indexable: false,
    inSitemap: false,
    robots: { index: false, follow: true },
    reason: 'Tier 3: Finance, health, pet, everyday, or zero-click non-core calculator.',
  };
}

export function getGuideIndexability(
  slug: string,
  options?: { policyMode?: SeoPolicyMode },
): RouteIndexabilityDecision {
  const mode = getSeoPolicyMode(options?.policyMode);

  if (mode === 'legacy') {
    return {
      tier: 'tier2',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Legacy policy: all published English guides indexable.',
    };
  }

  if (TIER_1_GUIDE_SLUGS.has(slug)) {
    return {
      tier: 'tier1',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Tier 1: Supporting guide for CAD, CorelDRAW, print, prepress, or vector workflows.',
    };
  }

  if (TIER_2_GUIDE_SLUGS.has(slug)) {
    return {
      tier: 'tier2',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Tier 2: Proven or supporting guide for core PDF, image, XML/EML, developer, or estimating workflows.',
    };
  }

  return {
    tier: 'tier3',
    indexable: false,
    inSitemap: false,
    robots: { index: false, follow: true },
    reason: 'Tier 3: Consumer tech, Mac/iPhone, health, finance, or off-topic guide.',
  };
}

export function getLocalizedToolIndexability(
  locale: string,
  slug: string,
  options?: { policyMode?: SeoPolicyMode },
): RouteIndexabilityDecision {
  const mode = getSeoPolicyMode(options?.policyMode);
  const path = `/${locale}/tools/${slug}`;

  if (mode === 'legacy') {
    return {
      tier: 'tier2',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Legacy policy: all localized tool pages indexable.',
    };
  }

  if (PROTECTED_LOCALIZED_TOOL_PATHS.has(path)) {
    return {
      tier: 'tier2',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Protected localized CAD/CorelDRAW/vector/print winner (>= 5 historical clicks).',
    };
  }

  return {
    tier: 'tier3',
    indexable: false,
    inSitemap: false,
    robots: { index: false, follow: true },
    reason: 'Tier 3: Non-English page outside the protected CAD/CorelDRAW/vector/print winners.',
  };
}

export function getRouteIndexability(
  pathOrUrl: string,
  options?: { policyMode?: SeoPolicyMode },
): RouteIndexabilityDecision {
  const mode = getSeoPolicyMode(options?.policyMode);
  const path = normalizePath(pathOrUrl);

  if (path === '/debug') {
    return {
      tier: 'tier3',
      indexable: false,
      inSitemap: false,
      robots: { index: false, follow: false },
      reason: 'Internal debug route.',
    };
  }

  if (path === '/search') {
    return {
      tier: 'tier3',
      indexable: false,
      inSitemap: false,
      robots: { index: false, follow: true },
      reason: 'Internal search route.',
    };
  }

  if (path === '/sitemap') {
    return {
      tier: mode === 'legacy' ? 'tier2' : 'tier3',
      indexable: mode === 'legacy',
      inSitemap: mode === 'legacy',
      robots: { index: mode === 'legacy', follow: true },
      reason: mode === 'legacy'
        ? 'Legacy policy: HTML sitemap indexable.'
        : 'Tier 3: HTML sitemap remains crawlable for discovery with noindex, follow.',
    };
  }

  if (path === '/hubs/cad-print-vector') {
    return {
      tier: 'tier1',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Tier 1: Dedicated CAD, CorelDRAW, Print & Vector topical authority hub.',
    };
  }

  if (ESSENTIAL_SITE_PATHS.has(path)) {
    return {
      tier: 'tier2',
      indexable: true,
      inSitemap: true,
      robots: { index: true, follow: true },
      reason: 'Tier 2: Essential homepage, trust, legal, or primary navigation page.',
    };
  }

  if (path === '/hubs/finance') {
    return {
      tier: mode === 'legacy' ? 'tier2' : 'tier3',
      indexable: mode === 'legacy',
      inSitemap: mode === 'legacy',
      robots: { index: mode === 'legacy', follow: true },
      reason: mode === 'legacy'
        ? 'Legacy policy: finance hub indexable.'
        : 'Tier 3: Finance hub consolidated to noindex, follow.',
    };
  }

  if (path === '/paper-sizes' || path === '/paper-size-converter' || path.startsWith('/paper-sizes/')) {
    return {
      tier: mode === 'legacy' ? 'tier2' : 'tier3',
      indexable: mode === 'legacy',
      inSitemap: mode === 'legacy',
      robots: { index: mode === 'legacy', follow: true },
      reason: mode === 'legacy'
        ? 'Legacy policy: paper size pages indexable.'
        : 'Tier 3: Paper size pages consolidated to noindex, follow.',
    };
  }

  if (path.startsWith('/categories/')) {
    const slug = path.slice('/categories/'.length);
    const keep = mode === 'legacy' || INDEXABLE_CATEGORY_SLUGS.has(slug);
    return {
      tier: keep ? 'tier2' : 'tier3',
      indexable: keep,
      inSitemap: keep,
      robots: { index: keep, follow: true },
      reason: keep
        ? 'Core topical category page.'
        : 'Tier 3: Non-core category page (finance, health, or everyday).',
    };
  }

  if (path.startsWith('/toolkits/')) {
    const slug = path.slice('/toolkits/'.length);
    const keep = mode === 'legacy' || INDEXABLE_TOOLKIT_SLUGS.has(slug);
    return {
      tier: keep ? 'tier2' : 'tier3',
      indexable: keep,
      inSitemap: keep,
      robots: { index: keep, follow: true },
      reason: keep
        ? 'Core topical toolkit page.'
        : 'Tier 3: Non-core toolkit page.',
    };
  }

  if (path.startsWith('/guides/')) {
    const slug = path.slice('/guides/'.length);
    return getGuideIndexability(slug, options);
  }

  if (path.startsWith('/tools/')) {
    const rest = path.slice('/tools/'.length);
    if (rest.includes('/')) {
      const legacyExcluded =
        rest.startsWith('taxation-compliance-deck/') ||
        rest.endsWith('/fd-calculator') ||
        rest.endsWith('/ppf-calculator') ||
        rest === 'loan-amortization-suite/emi-calculator';
      const keep = mode === 'legacy' && !legacyExcluded;
      return {
        tier: 'tier3',
        indexable: mode === 'legacy',
        inSitemap: keep,
        robots: { index: mode === 'legacy', follow: true },
        reason: mode === 'legacy'
          ? 'Legacy policy: finance sub-tool route.'
          : 'Tier 3: Finance suite sub-tool consolidated to noindex, follow.',
      };
    }
    return getToolIndexability(rest, options);
  }

  const segments = path.split('/').filter(Boolean);
  if (segments.length >= 1) {
    const first = segments[0];
    if (isLocale(first) || first === 'id') {
      if (segments.length === 3 && segments[1] === 'tools') {
        return getLocalizedToolIndexability(first, segments[2], options);
      }
      const keep = mode === 'legacy' && isLocale(first);
      return {
        tier: keep ? 'tier2' : 'tier3',
        indexable: keep,
        inSitemap: keep,
        robots: { index: keep, follow: true },
        reason: keep
          ? 'Legacy policy: localized homepage, trust, or guide route indexable.'
          : 'Tier 3: Non-English page outside protected localized CAD/CorelDRAW/vector/print winners.',
      };
    }
  }

  return {
    tier: 'tier3',
    indexable: false,
    inSitemap: false,
    robots: { index: false, follow: true },
    reason: 'Unclassified route defaults to noindex, follow.',
  };
}

export function isIndexableRoute(pathOrUrl: string, options?: { policyMode?: SeoPolicyMode }): boolean {
  return getRouteIndexability(pathOrUrl, options).indexable;
}

export function getRobotsForRoute(
  pathOrUrl: string,
  options?: { policyMode?: SeoPolicyMode },
): { index: boolean; follow: boolean } {
  return getRouteIndexability(pathOrUrl, options).robots;
}

export function getProtectedLocalizedLocalesForTool(
  slug: string,
  options?: { policyMode?: SeoPolicyMode },
): Locale[] {
  const mode = getSeoPolicyMode(options?.policyMode);
  if (!isTranslatedTool(slug)) return [];
  if (mode === 'legacy') return [...locales];
  return locales.filter((locale) => PROTECTED_LOCALIZED_TOOL_PATHS.has(`/${locale}/tools/${slug}`));
}

/**
 * Returns hreflang alternates containing ONLY indexable URLs (never linking to noindexed pages).
 * Returns undefined when only English is indexable so no superfluous hreflang tags are emitted.
 */
export function getIndexableLanguageAlternates(
  slug?: TranslatedTool,
  options?: { policyMode?: SeoPolicyMode },
): Record<string, string> | undefined {
  const mode = getSeoPolicyMode(options?.policyMode);
  if (mode === 'legacy') {
    return languageAlternates(slug);
  }
  const enPath = localizedPath('en', slug);
  if (!isIndexableRoute(enPath, options)) {
    return undefined;
  }
  const protectedLocales = slug ? getProtectedLocalizedLocalesForTool(slug, options) : [];
  if (protectedLocales.length === 0) {
    return undefined;
  }
  const entries: Array<[string, string]> = [
    ['en', `${BASE_URL}${enPath}`],
    ...protectedLocales.map((locale): [string, string] => [
      locale,
      `${BASE_URL}${localizedPath(locale, slug)}`,
    ]),
    ['x-default', `${BASE_URL}${enPath}`],
  ];
  return Object.fromEntries(entries);
}

/**
 * Returns hreflang alternates for public trust pages only when localized equivalents are indexable.
 */
export function getIndexablePublicPageAlternates(
  path: string,
  options?: { policyMode?: SeoPolicyMode },
): Record<string, string> | undefined {
  const mode = getSeoPolicyMode(options?.policyMode);
  if (mode === 'legacy') {
    return publicPageAlternates(path);
  }
  const norm = path.startsWith('/') ? path : `/${path}`;
  const localizedEquivalents = locales.filter((locale) =>
    isIndexableRoute(`/${locale}${norm}`, options),
  );
  if (localizedEquivalents.length === 0) {
    return undefined;
  }
  return Object.fromEntries([
    ['en', `${BASE_URL}${norm}`],
    ...localizedEquivalents.map((locale) => [locale, `${BASE_URL}/${locale}${norm}`]),
    ['x-default', `${BASE_URL}${norm}`],
  ]);
}
