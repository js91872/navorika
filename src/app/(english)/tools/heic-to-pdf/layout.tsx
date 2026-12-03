import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const heicToPdfLanguages = getIndexableLanguageAlternates('heic-to-pdf');

export const metadata: Metadata = {
  title: 'HEIC to PDF Converter Online Free | Navorika',
  description: 'Convert iPhone HEIC photos into PDF documents in your browser.',
  alternates: {
    canonical: 'https://navorika.com/tools/heic-to-pdf',
    ...(heicToPdfLanguages ? { languages: heicToPdfLanguages } : {}),
  },
  robots: getToolIndexability('heic-to-pdf').robots,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PageHelp path="/tools/heic-to-pdf" /></>;
}

