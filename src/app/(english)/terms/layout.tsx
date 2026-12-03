import type { Metadata } from 'next';
import { getIndexablePublicPageAlternates } from '@/lib/seo/indexability';

const termsLanguages = getIndexablePublicPageAlternates('/terms');

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'Terms and conditions governing the use of Navorika calculators, document utilities, and browser-based software tools.',
  alternates: {
    canonical: 'https://navorika.com/terms',
    ...(termsLanguages ? { languages: termsLanguages } : {}),
  },
};

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
