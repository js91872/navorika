import type { Metadata } from 'next';
import { getRouteIndexability } from '@/lib/seo/indexability';

export const metadata: Metadata = {
  title: 'Navorika Sitemap',
  description: 'Browse Navorika pages, tool categories, calculators, online utilities, and how-to guides from one sitemap page.',
  alternates: { canonical: 'https://navorika.com/sitemap' },
  robots: getRouteIndexability('/sitemap').robots,
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
