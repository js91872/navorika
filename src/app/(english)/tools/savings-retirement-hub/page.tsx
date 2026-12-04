import type { Metadata } from 'next';
import SavingsRetirementHubTool from './[suboption]/page';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const savingsLanguages = getIndexableLanguageAlternates('savings-retirement-hub');

export const metadata: Metadata = {
  title: 'Savings Retirement Hub',
  description: 'Plan your savings and retirement online free. Calculate how much you need to save for retirement.',
  alternates: {
    canonical: 'https://navorika.com/tools/savings-retirement-hub',
    ...(savingsLanguages ? { languages: savingsLanguages } : {}),
  },
  robots: getToolIndexability('savings-retirement-hub').robots,
};

export default function Page() {
  return <SavingsRetirementHubTool />;
}
