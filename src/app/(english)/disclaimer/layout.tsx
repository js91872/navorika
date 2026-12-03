import type { Metadata } from 'next';
import { getIndexablePublicPageAlternates } from '@/lib/seo/indexability';

const disclaimerLanguages = getIndexablePublicPageAlternates('/disclaimer');

export const metadata: Metadata = {
  title: 'Disclaimer',
  description: 'Legal and calculation disclaimers for Navorika financial, health, construction, and document utility tools.',
  alternates: {
    canonical: 'https://navorika.com/disclaimer',
    ...(disclaimerLanguages ? { languages: disclaimerLanguages } : {}),
  },
};

export default function DisclaimerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
