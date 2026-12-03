import { getIndexablePublicPageAlternates } from '@/lib/seo/indexability';

export const metadata = {
  title: 'About Navorika – Free Online Tools & Calculators',
  description: 'Learn about Navorika’s privacy-first calculators, PDF editors, image converters, and developer utilities. Most tools process locally, with no signup required.',
  keywords: 'about, free online tools, client-side computing, privacy-first tools, no data uploads, free calculators, PDF tools online',
  alternates: {
    canonical: 'https://navorika.com/about',
    ...(getIndexablePublicPageAlternates('/about') ? { languages: getIndexablePublicPageAlternates('/about') } : {}),
  },
  openGraph: {
    title: 'About Navorika – Free Online Tools & Calculators',
    description: 'Learn about Navorika’s privacy-first tools. Most process data locally, and tools using live external data identify their source.',
    url: 'https://navorika.com/about',
    siteName: 'Navorika',
    images: [
      {
        url: 'https://navorika.com/og-image.png',
        width: 1200,
        height: 630,
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About Navorika – Free Online Tools & Calculators',
    description: 'Learn about Navorika’s privacy-first calculators and utilities.',
    images: ['https://navorika.com/og-image.png'],
  },
};
