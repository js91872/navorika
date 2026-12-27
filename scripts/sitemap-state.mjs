// Run in the staged worktree. The previous release is read-only, and rollback
// restores the old snapshot together with its .next directory.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { latestDate } from '../src/lib/seo/sitemapLastmod.ts';
import sitemapModule from '../src/app/sitemap.ts';
import { tools, categories } from '../src/data/registry.ts';
import { toolkits } from '../src/data/taxonomy.ts';
import { getGuideContent } from '../src/lib/guideContent.ts';
import { guidesMetadata } from '../src/lib/guidesMetadata.ts';

const cache = new Map();
function source(file) {
  if (!existsSync(file)) return '';
  if (!cache.has(file)) {
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.Preserve, removeComments: true },
    }).outputText;
    cache.set(file, code.replace(/\sclassName=(?:"[^"]*"|'[^']*')/g, '').replace(/\s+/g, ' '));
  }
  return cache.get(file);
}

export function snapshot(entries, previous, release, inputs) {
  const pages = {};
  for (const { url, lastModified } of entries) {
    const path = new URL(url).pathname;
    const digest = createHash('sha256').update(JSON.stringify(inputs(path))).digest('hex');
    const old = previous?.[path];
    // Bootstrap from reviewed dates. A missing snapshot is never a site-wide update.
    const changed = old ? old.digest !== digest : previous != null;
    const date = latestDate(path, lastModified, old?.date, changed ? release : undefined);
    pages[path] = { digest, date };
  }
  return pages;
}

async function run() {
  const [prior, output, release] = process.argv.slice(2);
  const sitemap = typeof sitemapModule === 'function' ? sitemapModule : sitemapModule.default;
  const content = {};
  for (const name of readdirSync('src/data/tool-pages')) {
    if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
    const data = await import('../src/data/tool-pages/' + name);
    Object.assign(content, ...Object.values(data.default ?? data));
  }
  const dictionaries = new Map();
  const entries = await sitemap();
  const paths = new Set(entries.map(entry => new URL(entry.url).pathname));
  const visible = tools.filter(tool => paths.has('/tools/' + tool.slug));
  const previous = existsSync(prior) ? JSON.parse(readFileSync(prior, 'utf8')) : null;
  const pages = snapshot(entries, previous, release, path => {
    const [, section, slug, translated] = path.split('/');
    if (slug === 'tools' && translated && /^[a-z]{2}$/.test(section)) {
      if (!dictionaries.has(section)) {
        dictionaries.set(section, JSON.parse(readFileSync('src/lib/i18n/dictionaries/' + section + '.json', 'utf8')));
      }
      return [dictionaries.get(section).tools[translated],
        engine(translated)];
    }
    const file = 'src/app/(english)' + (path === '/' ? '' : path) + '/page.tsx';
    const page = source(file);
    if (section === 'tools' && slug) {
      const components = [...page.matchAll(/from ['"]@\/(components\/tools\/[\w/-]+)['"]/g)]
        .map(match => source('src/' + match[1] + '.tsx'));
      return [page, components, engine(slug), content[slug], visible.find(item => item.slug === slug)];
    }
    if (section === 'guides' && slug) return [page, getGuideContent(slug), guidesMetadata.find(g => g.slug === slug)];
    if (section === 'categories' && slug) return [categories.find(c => c.slug === slug),
      visible.filter(t => t.category === slug).map(t => t.slug)];
    if (section === 'toolkits' && slug) return toolkits.filter(t => t.slug === slug);
    if (['tools', 'categories', 'toolkits', 'guides'].includes(section)) {
      return [page, [...paths].filter(p => p.startsWith(path + '/')).sort()];
    }
    return [page];
  });
  writeFileSync(output, JSON.stringify(pages));
  process.stdout.write(JSON.stringify(Object.fromEntries(Object.entries(pages).map(([p, row]) => [p, row.date]))));
}

// Add dependencies here for processing changes outside route components.
// For other shared updates, record affected paths explicitly in sitemapDates.json.
function engine(slug) {
  if (slug === 'rgb-cmyk-image-checker') return source('src/lib/calculations/rgbCmykImage.ts');
  if (slug === 'step-to-3d-pdf-converter') return ['conversion-pipeline', 'validation']
    .map(name => source('src/lib/converters/step-3dpdf/' + name + '.ts'));
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run().catch(error => { console.error(error); process.exitCode = 1; });
