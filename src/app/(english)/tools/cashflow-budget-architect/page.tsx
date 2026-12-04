import type { Metadata } from 'next';
import CashflowArchitectTool from './[suboption]/page';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const cashflowLanguages = getIndexableLanguageAlternates('cashflow-budget-architect');

export const metadata: Metadata = {
  title: 'Budget Planner & Cash Flow Calculator',
  description: 'Plan a monthly budget, track income and expenses, and see how much money is left.',
  alternates: {
    canonical: 'https://navorika.com/tools/cashflow-budget-architect',
    ...(cashflowLanguages ? { languages: cashflowLanguages } : {}),
  },
  robots: getToolIndexability('cashflow-budget-architect').robots,
};

export default function Page() {
  return <CashflowArchitectTool />;
}
