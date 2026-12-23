import {
  locales,
  localizedPath,
  translatedTools,
  isTranslatedTool,
} from '@/lib/i18n/config';
import type { MetadataRoute } from 'next';
import { categories, tools } from '@/data/registry';
import { getFinanceSuiteUrls } from '@/lib/seo/financeSuite';
import { toolsUnderReview } from '@/lib/seo/toolReview';
import { guidesMetadata } from '@/lib/guidesMetadata';
import { toolkits } from '@/data/taxonomy';
import {
  BASE_URL,
  FINANCE_SUITE_ROOT_SLUGS,
  NON_CANONICAL_TOOL_SLUGS,
  getGuideIndexability,
  getIndexableLanguageAlternates,
  getIndexablePublicPageAlternates,
  getLocalizedToolIndexability,
  getRouteIndexability,
  getToolIndexability,
} from '@/lib/seo/indexability';

const baseUrl = BASE_URL;
const trustSlugs = ['about', 'contact', 'privacy', 'terms', 'disclaimer', 'methodology', 'glossary'] as const;
const financeSuiteRoots = FINANCE_SUITE_ROOT_SLUGS;
const nonCanonicalToolSlugs = NON_CANONICAL_TOOL_SLUGS;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPaths = [
    '',
    '/tools',
    '/categories',
    '/toolkits',
    '/guides',
    '/guides/how-to-convert-jpg-to-dxf',
    '/guides/how-does-a-3d-printer-work',
    '/guides/can-chatgpt-make-videos',
    '/guides/how-to-clean-phone-speaker',
    '/guides/shopify-profit-margin-calculator',
    '/hubs/cad-print-vector',
    '/about',
    '/contact',
    '/glossary',
    '/privacy',
    '/terms',
    '/disclaimer',
    '/methodology',
    '/sitemap',
    '/hubs/finance',
    '/paper-sizes',
    '/paper-size-converter',
    '/paper-sizes/a4',
    '/paper-sizes/a3',
    '/paper-sizes/us-letter-vs-a4',
  ];

  const staticPages = staticPaths
    .filter((path) => getRouteIndexability(path || '/').inSitemap)
    .map((path) => ({ url: `${baseUrl}${path}` }));

  // Significant changes to English tools only. Never use the build date.
  const toolUpdates = new Map([
    ['pdf-to-cdr-converter', '2026-12-21'],
    ['cdr-to-pdf-converter', '2026-12-21'],
    ['cdr-viewer', '2026-12-21'],
    ['rgb-cmyk-image-checker', '2026-12-21'],
    ['step-to-3d-pdf-converter', '2026-12-22'],
  ]);

  const toolPages = tools
    .filter(
      ({ slug }) =>
        !financeSuiteRoots.has(slug) &&
        !toolsUnderReview.has(slug) &&
        !nonCanonicalToolSlugs.has(slug) &&
        getToolIndexability(slug).inSitemap,
    )
    .map(({ slug }) => {
      const url = `${baseUrl}/tools/${slug}`;
      const lastModified = toolUpdates.get(slug);
      return lastModified ? { url, lastModified } : { url };
    });

  const financeSuitePages = getFinanceSuiteUrls()
    .filter((path) => getRouteIndexability(path).inSitemap)
    .map((path) => ({ url: `${baseUrl}${path}` }));

  const categoryPages = categories
    .filter(({ slug }) => getRouteIndexability(`/categories/${slug}`).inSitemap)
    .map(({ slug }) => ({ url: `${baseUrl}/categories/${slug}` }));

  const guidePages = guidesMetadata.map(({ slug, dateModified }) =>
    getGuideIndexability(slug).inSitemap
      ? {
          url: `${baseUrl}/guides/${slug}`,
          lastModified: new Date(dateModified),
        }
      : null
  ).filter((entry): entry is { url: string; lastModified: Date } => entry !== null);

  const toolkitPages = toolkits
    .filter(({ slug }) => getRouteIndexability(`/toolkits/${slug}`).inSitemap)
    .map(({ slug }) => ({ url: `${baseUrl}/toolkits/${slug}` }));

  const englishPages = [...staticPages, ...toolPages, ...financeSuitePages, ...categoryPages, ...toolkitPages, ...guidePages]
    .map((page) => {
      const toolSlug = page.url.startsWith(`${baseUrl}/tools/`)
        ? page.url.slice(`${baseUrl}/tools/`.length)
        : '';
      const path = page.url.replace(baseUrl, '') || '/';
      const trustSlug = trustSlugs.find((s) => path === `/${s}`);

      if (path === '/guides/webp-to-png-guide') {
        const languages = getIndexablePublicPageAlternates('/guides/webp-to-png-guide');
        return languages ? { ...page, alternates: { languages } } : page;
      }

      if (page.url === baseUrl || isTranslatedTool(toolSlug)) {
        const languages = getIndexableLanguageAlternates(isTranslatedTool(toolSlug) ? toolSlug : undefined);
        return languages ? { ...page, alternates: { languages } } : page;
      }

      if (trustSlug) {
        const languages = getIndexablePublicPageAlternates(`/${trustSlug}`);
        return languages ? { ...page, alternates: { languages } } : page;
      }

      return page;
    });

  const localizedGuidePages = locales
    .filter((locale) => getRouteIndexability(`/${locale}/guides/webp-to-png-guide`).inSitemap)
    .map((locale) => {
      const languages = getIndexablePublicPageAlternates('/guides/webp-to-png-guide');
      return {
        url: `${baseUrl}/${locale}/guides/webp-to-png-guide`,
        lastModified: new Date('2026-11-13'),
        ...(languages ? { alternates: { languages } } : {}),
      };
    });

  const localizedPages = locales.flatMap((locale) => {
    const entries: MetadataRoute.Sitemap = [];

    if (getRouteIndexability(localizedPath(locale)).inSitemap) {
      const languages = getIndexableLanguageAlternates();
      entries.push({
        url: `${baseUrl}${localizedPath(locale)}`,
        ...(languages ? { alternates: { languages } } : {}),
      });
    }

    for (const slug of translatedTools) {
      if (getLocalizedToolIndexability(locale, slug).inSitemap) {
        const languages = getIndexableLanguageAlternates(slug);
        entries.push({
          url: `${baseUrl}${localizedPath(locale, slug)}`,
          ...(languages ? { alternates: { languages } } : {}),
        });
      }
    }

    for (const slug of trustSlugs) {
      if (getRouteIndexability(`/${locale}/${slug}`).inSitemap) {
        const languages = getIndexablePublicPageAlternates(`/${slug}`);
        entries.push({
          url: `${baseUrl}/${locale}/${slug}`,
          ...(languages ? { alternates: { languages } } : {}),
        });
      }
    }

    return entries;
  });

  const uniquePages = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const page of [...englishPages, ...localizedPages, ...localizedGuidePages]) {
    uniquePages.set(page.url, page);
  }
  return [...uniquePages.values()];
}
