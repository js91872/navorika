import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const webpToIcoLanguages = getIndexableLanguageAlternates('webp-to-ico');

export const metadata: Metadata = {
  title: 'Convert WebP to ICO Favicon Online Free | Navorika',
  description: 'Turn a WebP image into a 64 × 64 ICO favicon without uploading it.',
  alternates: {
    canonical: 'https://navorika.com/tools/webp-to-ico',
    ...(webpToIcoLanguages ? { languages: webpToIcoLanguages } : {}),
  },
  robots: getToolIndexability('webp-to-ico').robots,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PageHelp path="/tools/webp-to-ico" /></>;
}

