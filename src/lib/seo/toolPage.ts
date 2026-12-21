import { toolContext } from '@/lib/seo/toolContext';
import type { Metadata } from 'next';
import { isTranslatedTool } from '@/lib/i18n/config';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

export interface ToolPageContent {
  slug: string;
  name: string;
  description: string;
  longTailKeywords: string[];
  category: string;
  applicationCategory:
    | 'HealthApplication'
    | 'FinanceApplication'
    | 'UtilitiesApplication'
    | 'DeveloperApplication'
    | 'DesignApplication';
  intro: string[];
  formula?: { title: string; body: string }[];
  steps: string[];
  interpretation: string[];
  examples?: { title: string; input: string; result: string; note?: string }[];
  specifications?: { label: string; value: string }[];
  troubleshooting?: { issue: string; solution: string }[];
  limitations: string[];
  faqs: { question: string; answer: string }[];
  relatedTools: { slug: string; name: string }[];
  relatedGuides: string[];
}

const baseUrl = 'https://navorika.com';

export function createToolMetadata(tool: ToolPageContent, canonicalOverride?: string): Metadata {
  const url = `${baseUrl}/tools/${tool.slug}`;
  const canonicalUrl = canonicalOverride || url;
  const indexability = getToolIndexability(tool.slug);
  const languages = isTranslatedTool(tool.slug)
    ? getIndexableLanguageAlternates(tool.slug)
    : undefined;

  return {
    title: tool.name,
    description: tool.description,
    keywords: tool.longTailKeywords,
    alternates: {
      canonical: canonicalOverride ?? url, // canonical: url
      ...(languages ? { languages } : {}),
    },
    robots: indexability.robots,
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      title: tool.name,
      description: tool.description,
      siteName: 'Navorika',
    },
    twitter: {
      card: 'summary_large_image',
      title: tool.name,
      description: tool.description,
    },
  };
}

export function createToolJsonLd(tool: ToolPageContent) {
  const url = `${baseUrl}/tools/${tool.slug}`;
  const context = toolContext[tool.slug];
  const categorySlug = tool.category.toLowerCase().replaceAll(' ', '-');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${url}#application`,
        name: tool.name,
        url,
        description: tool.description,
        applicationCategory: tool.applicationCategory,
        operatingSystem: 'Any',
        browserRequirements: 'JavaScript enabled',
        isAccessibleForFree: true,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: baseUrl,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: context?.hub ?? tool.category,
            item: context ? baseUrl + context.href : `${baseUrl}/categories/${categorySlug}`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: context?.label ?? tool.name,
            item: url,
          },
        ],
      },
    ],
  };
}
