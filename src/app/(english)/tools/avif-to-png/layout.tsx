import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const avifLanguages = getIndexableLanguageAlternates('avif-to-png');

export const metadata: Metadata = {
  title: 'Convert AVIF to PNG Online Free | Navorika',
  description: 'Convert AVIF image files into PNG images online without uploading files.',
  alternates: {
    canonical: 'https://navorika.com/tools/avif-to-png',
    ...(avifLanguages ? { languages: avifLanguages } : {}),
  },
  robots: getToolIndexability('avif-to-png').robots,
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PageHelp path="/tools/avif-to-png" /></>;
}
