import type { Metadata } from 'next';
import InvestmentProfilerTool from './[suboption]/page';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const investmentLanguages = getIndexableLanguageAlternates('investment-return-profiler');

export const metadata: Metadata = {
  title: 'Investment Return Calculator',
  description: 'Calculate investment growth, return on investment (ROI), and annual growth rate (CAGR).',
  alternates: {
    canonical: 'https://navorika.com/tools/investment-return-profiler',
    ...(investmentLanguages ? { languages: investmentLanguages } : {}),
  },
  robots: getToolIndexability('investment-return-profiler').robots,
};

export default function Page() {
  return <InvestmentProfilerTool />;
}
