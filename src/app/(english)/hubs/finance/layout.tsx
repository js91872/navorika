import type { Metadata } from 'next';
import { getRouteIndexability } from '@/lib/seo/indexability';

export const metadata: Metadata = {
  title: 'Free Finance Calculators & Money Tools',
  description: 'Browse free finance calculators for loans, savings, investing, budgets, property, business metrics, and everyday money planning.',
  alternates: { canonical: 'https://navorika.com/hubs/finance' },
  robots: getRouteIndexability('/hubs/finance').robots,
  openGraph: {
    type: 'website',
    url: 'https://navorika.com/hubs/finance',
    title: 'Free Finance Calculators & Money Guides',
    description: 'Free calculators and guides for loans, savings, investing, budgets, property, and everyday money decisions.',
    siteName: 'Navorika',
  },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
