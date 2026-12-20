import type { Metadata } from 'next';
import { getIndexablePublicPageAlternates } from '@/lib/seo/indexability';

const glossaryLanguages = getIndexablePublicPageAlternates('/glossary');

export const metadata: Metadata = {
  title: 'CAD, Print & File Format Glossary',
  description: 'Plain-English definitions of CAD, colour, print, PDF and developer terms.',
  alternates: {
    canonical: 'https://navorika.com/glossary',
    ...(glossaryLanguages ? { languages: glossaryLanguages } : {}),
  },
  openGraph: {
    type: 'website',
    url: 'https://navorika.com/glossary',
    title: 'Navorika Glossary – Common Terms Explained',
    description: 'Plain-English definitions for CAD, colour, print, PDF and developer terms.',
    siteName: 'Navorika',
  },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
