import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const markdownToPdfLanguages = getIndexableLanguageAlternates('markdown-to-pdf');

export const metadata: Metadata = {
  title: 'Markdown to PDF Converter Online Free | Navorika',
  description: 'Convert Markdown text or MD files into a simple downloadable PDF.',
  alternates: {
    canonical: 'https://navorika.com/tools/markdown-to-pdf',
    ...(markdownToPdfLanguages ? { languages: markdownToPdfLanguages } : {}),
  },
  robots: getToolIndexability('markdown-to-pdf').robots,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PageHelp path="/tools/markdown-to-pdf" /></>;
}

