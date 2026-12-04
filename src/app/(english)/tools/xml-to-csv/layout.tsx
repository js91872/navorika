import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const xmlToCsvLanguages = getIndexableLanguageAlternates('xml-to-csv');

export const metadata: Metadata = {
  title: 'XML to CSV Converter Online Free | Navorika',
  description: 'Turn flat XML records into CSV rows for spreadsheets and downloads.',
  alternates: {
    canonical: 'https://navorika.com/tools/xml-to-csv',
    ...(xmlToCsvLanguages ? { languages: xmlToCsvLanguages } : {}),
  },
  robots: getToolIndexability('xml-to-csv').robots,
};
export default function Layout({ children }: { children: React.ReactNode }) { return <>{children}<PageHelp path="/tools/xml-to-csv" /></>; }
