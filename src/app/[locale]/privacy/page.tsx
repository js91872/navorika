import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isLocale, locales } from '@/lib/i18n/config';
import { getIndexablePublicPageAlternates, getRouteIndexability } from '@/lib/seo/indexability';
import { privacyContent } from '@/lib/i18n/trustPages';
import { getDictionary } from '@/lib/i18n/dictionaries';
import { LocalizedTrustPage } from '@/components/i18n/LocalizedTrustPage';

type Props = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = privacyContent[locale];
  const indexability = getRouteIndexability(`/${locale}/privacy`);
  const languages = indexability.indexable ? getIndexablePublicPageAlternates('/privacy') : undefined;
  return {
    title: content.title,
    description: content.description,
    robots: indexability.robots,
    alternates: {
      canonical: `https://navorika.com/${locale}/privacy`,
      ...(languages ? { languages } : {}),
    },
    openGraph: {
      title: content.title,
      description: content.description,
      url: `https://navorika.com/${locale}/privacy`,
      siteName: 'Navorika',
      type: 'website',
    },
  };
}

export default async function PrivacyRoute({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = privacyContent[locale];
  const d = await getDictionary(locale);

  return <LocalizedTrustPage locale={locale} content={content} homeLabel={d.ui.home} />;
}
