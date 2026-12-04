import type { Metadata } from 'next';
import DynamicLoanSubOptionTool from './[suboption]/page';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const loanLanguages = getIndexableLanguageAlternates('loan-amortization-suite');

export const metadata: Metadata = {
  title: 'Loan Payment & Amortization Calculator',
  description: 'Calculate loan payments, interest, payoff schedules, and how much you will repay over time.',
  alternates: {
    canonical: 'https://navorika.com/tools/loan-amortization-suite',
    ...(loanLanguages ? { languages: loanLanguages } : {}),
  },
  robots: getToolIndexability('loan-amortization-suite').robots,
};

export default function Page() {
  return <DynamicLoanSubOptionTool />;
}
