import PageHelp from '@/components/seo/PageHelp';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Grid3x3, ArrowRight } from 'lucide-react';
import { categories, tools } from '@/data/registry';
import { toolsUnderReview } from '@/lib/seo/toolReview';
import { getRouteIndexability } from '@/lib/seo/indexability';

export const metadata: Metadata = {
  title: 'Tool Categories – CAD, CorelDRAW, PDF, Image & Developer Tools',
  description: 'Explore Navorika core categories: CAD & Print Hub, PDF tools, image & vector utilities, developer tools, and construction estimating calculators.',
  alternates: { canonical: 'https://navorika.com/categories' },
};

export default function CategoriesPage() {
  const activeTools = tools.filter((tool) => !toolsUnderReview.has(tool.slug));
  const coreCategories = categories.filter((c) => getRouteIndexability(`/categories/${c.slug}`).indexable);
  const secondaryCategories = categories.filter((c) => !getRouteIndexability(`/categories/${c.slug}`).indexable);
  return (
    <div className="pb-16 pt-8 text-[#18181b] dark:text-[#f4f4f5]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-3 rounded-xl bg-[#fff1f1] dark:bg-[#e5322d]/10 text-[#e5322d]">
              <Grid3x3 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[#18181b] dark:text-white">
                Tool Categories
              </h1>
              <p className="text-[#5b5b63] dark:text-[#a1a1aa] text-sm mt-0.5">
                {categories.length} categories · {activeTools.length} free online tools
              </p>
            </div>
          </div>
        </div>

        {/* Core Categories Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          <Link
            href="/hubs/cad-print-vector"
            className="group flex flex-col justify-between p-5 rounded-xl bg-white dark:bg-[#18181b] border border-[#e5322d]/40 hover:border-[#e5322d] hover:shadow-md transition-all duration-150 min-h-[160px]"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono text-xs font-bold text-[#e5322d] bg-[#fff1f1] dark:bg-[#e5322d]/10 px-2 py-0.5 rounded-md">
                  Core Hub
                </span>
                <span className="text-[#5b5b63] dark:text-[#a1a1aa] group-hover:text-[#e5322d] group-hover:translate-x-0.5 transition-all">
                  →
                </span>
              </div>
              <h2 className="text-lg font-bold text-[#18181b] dark:text-white group-hover:text-[#e5322d] transition-colors leading-snug">
                CAD, Print &amp; Vector Hub
              </h2>
              <p className="text-sm text-[#5b5b63] dark:text-[#a1a1aa] mt-1.5 leading-relaxed line-clamp-2">
                CorelDRAW conversion, STEP 3D PDF, vector inspection, color profiles, and print prepress workflows.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-[#e4e4e8] dark:border-[#27272a]/60 flex items-center justify-between text-xs font-semibold text-[#e5322d]">
              <span>Open hub</span>
              <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>

          {coreCategories.map((category) => {
            const count = activeTools.filter((t) => t.category === category.slug).length;

            return (
              <Link
                key={category.slug}
                href={`/categories/${category.slug}`}
                className="group flex flex-col justify-between p-5 rounded-xl bg-white dark:bg-[#18181b] border border-[#e4e4e8] dark:border-[#27272a] hover:border-[#e5322d] hover:shadow-md transition-all duration-150 min-h-[160px]"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono text-xs font-bold text-[#e5322d] bg-[#fff1f1] dark:bg-[#e5322d]/10 px-2 py-0.5 rounded-md">
                      {count} {count === 1 ? 'tool' : 'tools'}
                    </span>
                    <span className="text-[#5b5b63] dark:text-[#a1a1aa] group-hover:text-[#e5322d] group-hover:translate-x-0.5 transition-all">
                      →
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-[#18181b] dark:text-white group-hover:text-[#e5322d] transition-colors leading-snug">
                    {category.name}
                  </h2>
                  <p className="text-sm text-[#5b5b63] dark:text-[#a1a1aa] mt-1.5 leading-relaxed line-clamp-2">
                    {category.description}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-[#e4e4e8] dark:border-[#27272a]/60 flex items-center justify-between text-xs font-semibold text-[#e5322d]">
                  <span>Explore category</span>
                  <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            );
          })}
        </div>

        {/* Secondary Archive Categories */}
        {secondaryCategories.length > 0 && (
          <section className="mt-10 rounded-xl border border-[#e4e4e8] dark:border-[#27272a] bg-white dark:bg-[#18181b] p-5 sm:p-6">
            <h2 className="text-base font-bold text-[#18181b] dark:text-white mb-2">
              Additional Calculator Directories
            </h2>
            <p className="text-xs text-[#5b5b63] dark:text-[#a1a1aa] mb-4">
              Legacy finance, health, and everyday calculators remain available via direct links and the full tools directory.
            </p>
            <div className="flex flex-wrap gap-3">
              {secondaryCategories.map((category) => (
                <Link
                  key={category.slug}
                  href={`/categories/${category.slug}`}
                  className="rounded-lg border border-[#e4e4e8] dark:border-[#27272a] bg-[#f7f7f8] dark:bg-[#202023] px-3.5 py-2 text-xs font-semibold text-[#18181b] dark:text-white hover:border-[#e5322d] hover:text-[#e5322d] transition-colors"
                >
                  {category.name}
                </Link>
              ))}
              <Link
                href="/tools"
                className="rounded-lg border border-[#e4e4e8] dark:border-[#27272a] bg-[#f7f7f8] dark:bg-[#202023] px-3.5 py-2 text-xs font-semibold text-[#e5322d] hover:border-[#e5322d] transition-colors"
              >
                Full Tools Directory →
              </Link>
            </div>
          </section>
        )}

        {/* Information Callout */}
        <section className="mt-12 rounded-xl border border-[#e4e4e8] dark:border-[#27272a] bg-white dark:bg-[#18181b] p-6 sm:p-8 shadow-xs">
          <h2 className="text-xl font-bold text-[#18181b] dark:text-white mb-2">
            Choosing the right tool
          </h2>
          <div className="grid gap-4 text-sm leading-relaxed text-[#5b5b63] dark:text-[#a1a1aa] md:grid-cols-2">
            <p>
              Use PDF and image tools for daily document and image tasks such as compressing, resizing, converting, and merging. Construction and everyday calculators help calculate material takeoffs, financial estimates, health screening formulas, and unit conversions.
            </p>
            <p>
              Developer tools process JSON, YAML, Base64, regular expressions, and tokens locally in your browser. Choose any category above to see the complete list of tools, related workflow toolkits, and helpful guides.
            </p>
          </div>
        </section>
      </div>
    <PageHelp path="/categories" />
    </div>
  );
}
