import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Free Online Tools & Calculators',
  description: 'Browse tools for CAD, print preparation, PDFs, images, workshop calculations and web development.',
  alternates: { canonical: 'https://navorika.com/tools' },
  openGraph: {
    type: 'website',
    url: 'https://navorika.com/tools',
    title: 'Free Online Tools & Calculators',
    description: 'Browse tools for CAD, print preparation, PDFs, images, workshop calculations and web development.',
    siteName: 'Navorika',
  },
};

export default function ToolsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
