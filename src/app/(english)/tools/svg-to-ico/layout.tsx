import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const svgToIcoLanguages = getIndexableLanguageAlternates('svg-to-ico');

export const metadata: Metadata = {
  title: 'SVG to ICO Converter – Make a Favicon | Navorika',
  description: 'Convert your SVG logo or artwork into a 64px ICO favicon online.',
  alternates: {
    canonical: 'https://navorika.com/tools/svg-to-ico',
    ...(svgToIcoLanguages ? { languages: svgToIcoLanguages } : {}),
  },
  robots: getToolIndexability('svg-to-ico').robots,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PageHelp path="/tools/svg-to-ico" /></>;
}

