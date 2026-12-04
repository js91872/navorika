import {
  PROTECTED_LOCALIZED_TOOL_PATHS,
  TRUST_SLUGS,
  getProtectedLocalizedLocalesForTool,
  getToolIndexability,
} from '../src/lib/seo/indexability.ts';
import { translatedTools } from '../src/lib/i18n/config.ts';

const englishTools = Object.fromEntries(
  translatedTools.map((slug) => {
    const idx = getToolIndexability(slug);
    return [
      slug,
      {
        indexable: idx.indexable,
        includeInSitemap: idx.inSitemap,
        protectedLocales: getProtectedLocalizedLocalesForTool(slug),
      },
    ];
  }),
);

process.stdout.write(
  JSON.stringify({
    protectedLocalizedPaths: [...PROTECTED_LOCALIZED_TOOL_PATHS],
    trustSlugs: [...TRUST_SLUGS],
    englishTools,
  }),
);
