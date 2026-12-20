import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Free Online Tool Categories',
  description: 'Browse tools for CAD, print preparation, PDFs, images, workshop calculations and web development.',
  alternates: { canonical: 'https://navorika.com/categories' },
  openGraph: {
    type: 'website',
    url: 'https://navorika.com/categories',
    title: 'Free Online Tool Categories',
    description: 'Browse tools for CAD, print preparation, PDFs, images, workshop calculations and web development.',
    siteName: 'Navorika',
  },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
