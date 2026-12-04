import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isLocale, locales } from '@/lib/i18n/config';
import { getIndexablePublicPageAlternates, getRouteIndexability } from '@/lib/seo/indexability';
import { contactContent } from '@/lib/i18n/trustPages';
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
  const content = contactContent[locale];
  const indexability = getRouteIndexability(`/${locale}/contact`);
  const languages = indexability.indexable ? getIndexablePublicPageAlternates('/contact') : undefined;
  return {
    title: content.title,
    description: content.description,
    robots: indexability.robots,
    alternates: {
      canonical: `https://navorika.com/${locale}/contact`,
      ...(languages ? { languages } : {}),
    },
    openGraph: {
      title: content.title,
      description: content.description,
      url: `https://navorika.com/${locale}/contact`,
      siteName: 'Navorika',
      type: 'website',
    },
  };
}

export default async function ContactRoute({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = contactContent[locale];
  const d = await getDictionary(locale);

  return <LocalizedTrustPage locale={locale} content={content} homeLabel={d.ui.home} />;
}
