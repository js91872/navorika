import type { Metadata } from 'next';
import WealthMatrixTool from './[suboption]/page';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const wealthLanguages = getIndexableLanguageAlternates('wealth-inflation-matrix');

export const metadata: Metadata = {
  title: 'Inflation & Future Value Calculator',
  description: 'See how inflation changes the future buying power of your money and savings over time.',
  alternates: {
    canonical: 'https://navorika.com/tools/wealth-inflation-matrix',
    ...(wealthLanguages ? { languages: wealthLanguages } : {}),
  },
  robots: getToolIndexability('wealth-inflation-matrix').robots,
};

export default function Page() {
  return <WealthMatrixTool />;
}
