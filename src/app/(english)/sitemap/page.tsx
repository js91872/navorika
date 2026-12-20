import Link from 'next/link';
import sitemap from '@/app/sitemap';
import { categories, tools } from '@/data/registry';
import { toolkits } from '@/data/taxonomy';
import { guidesMetadata } from '@/lib/guidesMetadata';

const labels = new Map<string, string>([
  ['/', 'Home'],
  ['/hubs/cad-print-vector', 'CAD, print and vector workflows'],
  ['/guides/how-to-convert-jpg-to-dxf', 'How to convert JPG to DXF'],
]);
for (const item of tools) labels.set(`/tools/${item.slug}`, item.title);
for (const item of categories) labels.set(`/categories/${item.slug}`, item.name);
for (const item of toolkits) labels.set(`/toolkits/${item.slug}`, item.name);
for (const item of guidesMetadata) labels.set(`/guides/${item.slug}`, item.title);

export default async function SitemapPage() {
  const groups = new Map<string, { href: string; label: string }[]>();
  for (const { url } of await sitemap()) {
    const href = new URL(url).pathname;
    const locale = href.match(/^\/([a-z]{2})\//)?.[1];
    const path = locale ? href.slice(locale.length + 1) : href;
    const section = locale ? 'Localized pages' : path.includes('/', 1) ? path.split('/')[1] : 'Site pages';
    const label = labels.get(path) ?? path.slice(1).replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());
    const links = groups.get(section) ?? [];
    links.push({ href, label: locale ? `${locale.toUpperCase()} · ${label}` : label });
    groups.set(section, links);
  }

  return (
    <div className="mx-auto max-w-6xl px-5 pt-24 pb-16">
      <h1 className="text-4xl font-black">Sitemap</h1>
      {Array.from(groups, ([section, links]) => (
        <section key={section} className="mt-10 border-t border-zinc-300 pt-6 dark:border-zinc-700">
          <h2 className="mb-4 text-xl font-bold first-letter:uppercase">{section} ({links.length})</h2>
          <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {links.map(({ href, label }) => (
              <li key={href}>
                <Link href={href} prefetch={false} className="text-sm hover:underline">{label}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
