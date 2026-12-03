import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import { getIndexableLanguageAlternates, getToolIndexability } from '@/lib/seo/indexability';

const txtToImageLanguages = getIndexableLanguageAlternates('txt-to-image');

export const metadata: Metadata = {
  title: 'Text to Image Converter – Save Text as PNG Free | Navorika',
  description: 'Turn plain text into a downloadable PNG image with font-size and background options.',
  alternates: {
    canonical: 'https://navorika.com/tools/txt-to-image',
    ...(txtToImageLanguages ? { languages: txtToImageLanguages } : {}),
  },
  robots: getToolIndexability('txt-to-image').robots,
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PageHelp path="/tools/txt-to-image" /></>;
}
