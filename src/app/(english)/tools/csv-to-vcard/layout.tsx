import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const csvToVcardLanguages = getIndexableLanguageAlternates('csv-to-vcard');

export const metadata: Metadata = {
  title: 'CSV to vCard Converter – Convert CSV to VCF Online Free | Navorika',
  description: 'Convert CSV contact lists to VCF (vCard 3.0) online free. Upload CSV, preview contacts and download a VCF file. No signup or contact uploads.',
  alternates: {
    canonical: 'https://navorika.com/tools/csv-to-vcard',
    ...(csvToVcardLanguages ? { languages: csvToVcardLanguages } : {}),
  },
  robots: getToolIndexability('csv-to-vcard').robots,
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
