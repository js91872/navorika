import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isLocale, locales } from '@/lib/i18n/config';
import { getIndexablePublicPageAlternates, getRouteIndexability } from '@/lib/seo/indexability';
import { aboutContent } from '@/lib/i18n/trustPages';
import { getDictionary } from '@/lib/i18n/dictionaries';
import { replaceStaticToolCounts } from '@/lib/i18n/dictionaries';
import { TOTAL_ACTIVE_TOOLS } from '@/data/registry';
import { LocalizedTrustPage } from '@/components/i18n/LocalizedTrustPage';

type Props = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = replaceStaticToolCounts(aboutContent[locale], new Intl.NumberFormat(locale).format(TOTAL_ACTIVE_TOOLS));
  const indexability = getRouteIndexability(`/${locale}/about`);
  const languages = indexability.indexable ? getIndexablePublicPageAlternates('/about') : undefined;
  return {
    title: content.title,
    description: content.description,
    robots: indexability.robots,
    alternates: {
      canonical: `https://navorika.com/${locale}/about`,
      ...(languages ? { languages } : {}),
    },
    openGraph: {
      title: content.title,
      description: content.description,
      url: `https://navorika.com/${locale}/about`,
      siteName: 'Navorika',
      type: 'website',
    },
  };
}

export default async function AboutRoute({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = replaceStaticToolCounts(aboutContent[locale], new Intl.NumberFormat(locale).format(TOTAL_ACTIVE_TOOLS));
  const d = await getDictionary(locale);

  return <LocalizedTrustPage locale={locale} content={content} homeLabel={d.ui.home} />;
}
