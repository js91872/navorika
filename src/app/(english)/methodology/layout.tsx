import type { Metadata } from 'next';
import { getIndexablePublicPageAlternates } from '@/lib/seo/indexability';

const methodologyLanguages = getIndexablePublicPageAlternates('/methodology');

export const metadata: Metadata = {
  title: 'How Our Calculators Work – Formulas, Sources & Testing',
  description: 'Learn how Navorika chooses calculator formulas, uses data sources, handles files, tests results, and explains important tool limitations.',
  alternates: {
    canonical: 'https://navorika.com/methodology',
    ...(methodologyLanguages ? { languages: methodologyLanguages } : {}),
  },
};

export default function MethodologyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
