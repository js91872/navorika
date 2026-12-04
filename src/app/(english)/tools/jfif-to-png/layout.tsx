import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const jfifLanguages = getIndexableLanguageAlternates('jfif-to-png');

export const metadata: Metadata = {
  title: 'Convert JFIF to PNG Online Free | Navorika',
  description: 'Upload a JFIF or JPEG image and download a PNG in your browser.',
  alternates: {
    canonical: 'https://navorika.com/tools/jfif-to-png',
    ...(jfifLanguages ? { languages: jfifLanguages } : {}),
  },
  robots: getToolIndexability('jfif-to-png').robots,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PageHelp path="/tools/jfif-to-png" /></>;
}

