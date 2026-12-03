import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen, Layers } from 'lucide-react';
import { categories, tools } from '@/data/registry';
import { toolsUnderReview } from '@/lib/seo/toolReview';
import { toolkits } from '@/data/taxonomy';
import { toolDescriptions } from '@/lib/toolDescriptions';
import {
  getIndexableLanguageAlternates,
  getRouteIndexability,
  getToolIndexability,
} from '@/lib/seo/indexability';
import HomeToolCatalog, { type CatalogTool } from '@/components/home/HomeToolCatalog';
import RecentTools from '@/components/home/RecentTools';

const homeLanguages = getIndexableLanguageAlternates();

export const metadata: Metadata = {
  title: 'Navorika – CAD, CorelDRAW, PDF, Image & File Conversion Tools',
  description:
    'Free online CAD, CorelDRAW interchange, print prepress, vector, PDF, image conversion, and developer utilities. Most tools process files locally in your browser.',
  alternates: {
    canonical: 'https://navorika.com',
    ...(homeLanguages ? { languages: homeLanguages } : {}),
  },
};

export default function HomePage() {
  const activeTools = tools.filter((tool) => !toolsUnderReview.has(tool.slug));
  const displayCount = `${activeTools.length}`;

  const popularSlugs = [
    'pdf-to-cdr-converter',
    'step-to-3d-pdf-converter',
    'rgb-cmyk-image-checker',
    'jpg-to-cdr-converter',
    'png-to-cdr-converter',
    'cdr-version-converter',
    'cdr-viewer',
    'word-to-cdr-converter',
    'pdf-bleed-trim-checker',
    'coreldraw-tools',
    'svg-dimensions-checker',
    'eps-to-cdr-converter',
  ];
  const popularityRank = new Map(popularSlugs.map((slug, index) => [slug, index]));
  const catalogTools: CatalogTool[] = activeTools
    .filter((tool) => getToolIndexability(tool.slug).indexable)
    .map((tool) => ({
      ...tool,
      displayDescription: toolDescriptions[tool.slug] || tool.description,
    }))
    .sort(
      (a, b) =>
        (popularityRank.get(a.slug) ?? Number.MAX_SAFE_INTEGER) -
        (popularityRank.get(b.slug) ?? Number.MAX_SAFE_INTEGER),
    );

  const helpfulGuides = [
    {
      title: 'How to Open CDR Without CorelDRAW',
      href: '/guides/open-cdr-without-coreldraw',
      description: 'Inspect and convert supported .cdr files to PDF, SVG, or PNG without installing CorelDRAW.',
    },
    {
      title: 'Open Newer CDR in Older CorelDRAW Versions',
      href: '/guides/newer-cdr-older-coreldraw',
      description: 'Understand RIFF vs ZIP CDR containers and preserve editable artwork across CorelDRAW releases.',
    },
    {
      title: 'STEP to 3D PDF Conversion & Viewer Guide',
      href: '/guides/step-to-3d-pdf-conversion-guide',
      description: 'Share AP203, AP214, and AP242 CAD assemblies as interactive PRC 3D PDFs.',
    },
    {
      title: 'Print Bleed, Trim & Safe Area Guide',
      href: '/guides/print-bleed-trim-safe-area-guide',
      description: 'Verify MediaBox, TrimBox, and BleedBox geometry before commercial press output.',
    },
    {
      title: 'PDF to CorelDRAW Editing Guide',
      href: '/guides/pdf-to-cdr-editing-guide',
      description: 'Prepare multi-page PDFs, SVG vectors, and embedded fonts for clean CorelDRAW import.',
    },
    {
      title: 'How to Convert JPG to DXF',
      href: '/guides/how-to-convert-jpg-to-dxf',
      description: 'Prepare raster artwork and trace JPG images into clean DXF CAD vectors.',
    },
  ];

  const coreCategories = categories.filter((c) => getRouteIndexability(`/categories/${c.slug}`).indexable);
  const coreToolkits = toolkits.filter((tk) => getRouteIndexability(`/toolkits/${tk.slug}`).indexable);

  const faqs = [
    {
      q: 'What does Navorika specialize in?',
      a: 'Navorika focuses on CAD and 3D engineering interchange, CorelDRAW (.cdr) compatibility and import preparation, print prepress inspection (bleed, trim, RGB vs CMYK), PDF utilities, image conversion, and developer tools.',
    },
    {
      q: 'How is file privacy handled?',
      a: 'Most PDF, image, SVG, XML, and developer tools run locally inside your browser. Server-assisted CAD and CorelDRAW conversions execute in isolated temporary directories and delete uploaded and converted files automatically once the request finishes.',
    },
    {
      q: 'Do the CorelDRAW tools create native .cdr files?',
      a: 'No. Because no verified open-source native CDR writer exists, Navorika produces clean, standards-compliant PDF, SVG, or EPS interchange files that import cleanly into CorelDRAW so you can save natively as .cdr.',
    },
    {
      q: 'Are all tools free without signup?',
      a: `Yes. All ${displayCount} active Navorika utilities remain accessible directly in your browser with no account, watermark, or subscription required.`,
    },
  ];

  return (
    <div className="pb-16 text-[#18181b] dark:text-[#f4f4f5]">
      {/* Hero Section matching approved red/white/gray visual direction */}
      <section className="text-center pt-7 pb-5 sm:pt-14 sm:pb-8 max-w-4xl mx-auto px-4">
        <h1 className="text-[clamp(1.7rem,6.2vw,2.5rem)] sm:text-5xl font-black tracking-tight leading-tight mb-3 text-[#18181b] dark:text-white">
          CAD, CorelDRAW, PDF, Image &amp; File Conversion Tools
        </h1>
        <p className="text-base sm:text-lg text-[#5b5b63] dark:text-[#a1a1aa] max-w-2xl mx-auto mb-5 sm:mb-8 leading-relaxed">
          Convert STEP CAD models to 3D PDF, prepare files for CorelDRAW, check RGB/CMYK and print bleed boxes, and process PDF, image, XML, and developer files cleanly.
        </p>

        {/* Live Search & Filter Catalogue */}
        <HomeToolCatalog tools={catalogTools} />
      </section>

      <RecentTools />

      {/* Dedicated CAD, Print & Vector Hub Callout */}
      <section className="max-w-6xl mx-auto px-4 mt-10 mb-12" aria-labelledby="cad-hub-heading">
        <div className="rounded-2xl border border-[#e5322d]/25 bg-white dark:bg-[#18181b] p-6 sm:p-8 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#e5322d] mb-2">
              <Layers className="h-4 w-4" aria-hidden="true" />
              Core Engineering &amp; Prepress Workstation
            </div>
            <h2 id="cad-hub-heading" className="text-xl sm:text-2xl font-bold text-[#18181b] dark:text-white">
              CAD, CorelDRAW, Print &amp; Vector Authority Hub
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#5b5b63] dark:text-[#a1a1aa] leading-relaxed">
              Explore structured workflows across CorelDRAW compatibility, ISO 10303-21 STEP to 3D PDF, vector SVG inspection, commercial print bleed/trim auditing, and RGB/CMYK color checks.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              href="/hubs/cad-print-vector"
              className="inline-flex items-center gap-2 rounded-xl bg-[#e5322d] px-5 py-3 text-sm font-bold text-white hover:bg-[#c92823] transition-colors"
            >
              Open CAD &amp; Print Hub <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/tools/coreldraw-tools"
              className="inline-flex items-center gap-2 rounded-xl border border-[#e4e4e8] dark:border-[#27272a] bg-[#f7f7f8] dark:bg-[#202023] px-4 py-3 text-sm font-semibold text-[#18181b] dark:text-white hover:border-[#e5322d] transition-colors"
            >
              CorelDRAW Tools
            </Link>
          </div>
        </div>
      </section>

      {/* Helpful Guides Section */}
      <section className="max-w-6xl mx-auto px-4 mt-8 mb-14" aria-labelledby="helpful-guides-heading">
        <div className="bg-white dark:bg-[#18181b] border border-[#e4e4e8] dark:border-[#27272a] rounded-xl p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <BookOpen className="h-5 w-5 text-[#e5322d]" aria-hidden="true" />
              <h2 id="helpful-guides-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[#18181b] dark:text-white">
                Technical Guides &amp; Workflows
              </h2>
            </div>
            <Link href="/guides" className="text-sm font-semibold text-[#e5322d] hover:underline">
              All guides →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {helpfulGuides.map((guide) => (
              <Link
                key={guide.href}
                href={guide.href}
                className="group block p-4 rounded-lg border border-[#e4e4e8] dark:border-[#27272a] hover:border-[#e5322d] transition-all bg-[#f7f7f8] dark:bg-[#202023]"
              >
                <h3 className="font-semibold text-sm text-[#18181b] dark:text-white group-hover:text-[#e5322d] transition-colors flex items-center justify-between gap-2">
                  <span>{guide.title}</span>
                  <span className="text-[#e5322d] shrink-0">→</span>
                </h3>
                <p className="mt-1 text-xs text-[#5b5b63] dark:text-[#a1a1aa] leading-relaxed">
                  {guide.description}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Workflow Toolkits */}
      <section className="max-w-6xl mx-auto px-4 mb-14" aria-labelledby="workflow-toolkits-heading">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div>
            <h2 id="workflow-toolkits-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[#18181b] dark:text-white">
              Workflow Toolkits
            </h2>
            <p className="text-sm text-[#5b5b63] dark:text-[#a1a1aa] mt-1">
              Move directly between tools that support the same document, image, developer, or estimating workflow.
            </p>
          </div>
          <Link href="/toolkits" className="inline-flex items-center gap-1 text-sm font-semibold text-[#e5322d] hover:underline shrink-0">
            View all toolkits <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {coreToolkits.map((toolkit) => (
            <Link
              key={toolkit.slug}
              href={`/toolkits/${toolkit.slug}`}
              className="group block rounded-xl border border-[#e4e4e8] dark:border-[#27272a] bg-white dark:bg-[#18181b] p-5 hover:border-[#e5322d] hover:shadow-xs transition-all"
            >
              <h3 className="font-semibold text-base text-[#18181b] dark:text-white group-hover:text-[#e5322d] transition-colors">
                {toolkit.name}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#5b5b63] dark:text-[#a1a1aa] line-clamp-2">
                {toolkit.description}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Core Categories Grid + Secondary Access */}
      <section className="max-w-6xl mx-auto px-4 mb-14" aria-labelledby="categories-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h2 id="categories-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[#18181b] dark:text-white">
              Browse Core Categories
            </h2>
            <p className="text-sm text-[#5b5b63] dark:text-[#a1a1aa] mt-1">
              Explore Navorika&apos;s primary file conversion, prepress, developer, and construction estimating suites
            </p>
          </div>
          <Link href="/categories" className="text-sm font-semibold text-[#e5322d] hover:underline">
            All categories →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {coreCategories.map((category) => (
            <Link
              key={category.slug}
              href={`/categories/${category.slug}`}
              className="group p-5 rounded-xl bg-white dark:bg-[#18181b] border border-[#e4e4e8] dark:border-[#27272a] hover:border-[#e5322d] hover:shadow-xs transition-all"
            >
              <h3 className="font-semibold text-base text-[#18181b] dark:text-white group-hover:text-[#e5322d] transition-colors">
                {category.name}
              </h3>
              <p className="mt-1.5 text-xs text-[#5b5b63] dark:text-[#a1a1aa] leading-relaxed line-clamp-2">
                {category.description}
              </p>
              <div className="mt-3 flex items-center gap-1 text-xs font-semibold text-[#e5322d]">
                <span>Explore tools</span>
                <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          ))}
        </div>
        <div className="mt-6 text-center">
          <Link
            href="/tools"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#5b5b63] dark:text-[#a1a1aa] hover:text-[#e5322d] transition-colors"
          >
            <span>Need one of Navorika&apos;s {displayCount} legacy calculators or secondary utilities? Browse the full tools directory →</span>
          </Link>
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section className="max-w-4xl mx-auto px-4 mb-14" aria-labelledby="faq-heading">
        <div className="text-center mb-8">
          <h2 id="faq-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[#18181b] dark:text-white">
            Frequently Asked Questions
          </h2>
          <p className="text-sm text-[#5b5b63] dark:text-[#a1a1aa] mt-1">
            Common questions about Navorika CAD, CorelDRAW, PDF, and image tools
          </p>
        </div>
        <div className="space-y-3">
          {faqs.map((faq, index) => (
            <div
              key={index}
              className="p-5 rounded-xl bg-white dark:bg-[#18181b] border border-[#e4e4e8] dark:border-[#27272a]"
            >
              <h3 className="font-semibold text-base text-[#18181b] dark:text-white mb-2">
                {faq.q}
              </h3>
              <p className="text-sm text-[#5b5b63] dark:text-[#a1a1aa] leading-relaxed">
                {faq.a}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
