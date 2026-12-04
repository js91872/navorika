import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const vcfToCsvLanguages = getIndexableLanguageAlternates('vcf-to-csv');

export const metadata: Metadata = {
  title: 'VCF to CSV Converter – Convert vCard Contacts Online Free | Navorika',
  description: 'Convert a VCF vCard file to CSV for Excel or Google Sheets. Upload contacts, preview results and download CSV free. No signup or contact uploads.',
  alternates: {
    canonical: 'https://navorika.com/tools/vcf-to-csv',
    ...(vcfToCsvLanguages ? { languages: vcfToCsvLanguages } : {}),
  },
  robots: getToolIndexability('vcf-to-csv').robots,
};
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
