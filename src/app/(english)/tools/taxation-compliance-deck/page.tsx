import type { Metadata } from 'next';
import TaxationDeckTool from './[suboption]/page';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const taxDeckLanguages = getIndexableLanguageAlternates('taxation-compliance-deck');

export const metadata: Metadata = {
  title: 'Tax Calculators & Planning Tools',
  description: 'Use free tax calculators to estimate taxes, deductions, and common tax-planning scenarios.',
  alternates: {
    canonical: 'https://navorika.com/tools/taxation-compliance-deck',
    ...(taxDeckLanguages ? { languages: taxDeckLanguages } : {}),
  },
  robots: getToolIndexability('taxation-compliance-deck').robots,
};

export default function Page() {
  return <TaxationDeckTool />;
}
