// Run in the staged worktree. The previous release is read-only, and rollback
// restores the old snapshot together with its .next directory.
const { createHash } = require('node:crypto');
const { existsSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const ts = require('typescript');
const { latestDate } = require('../src/lib/seo/sitemapLastmod.ts');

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

function snapshot(entries, previous, release, inputs) {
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
  const sitemap = require('../src/app/sitemap.ts').default;
  const { tools, categories } = require('../src/data/registry.ts');
  const { toolkits } = require('../src/data/taxonomy.ts');
  const { getGuideContent } = require('../src/lib/guideContent.ts');
  const { guidesMetadata } = require('../src/lib/guidesMetadata.ts');
  const content = Object.assign({}, ...readdirSync('src/data/tool-pages')
    .filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .flatMap(name => Object.values(require('../src/data/tool-pages/' + name))));
  const entries = await sitemap();
  const paths = new Set(entries.map(entry => new URL(entry.url).pathname));
  const visible = tools.filter(tool => paths.has('/tools/' + tool.slug));
  const previous = existsSync(prior) ? JSON.parse(readFileSync(prior, 'utf8')) : null;
  const pages = snapshot(entries, previous, release, path => {
    const [, section, slug, translated] = path.split('/');
    if (slug === 'tools' && translated && /^[a-z]{2}$/.test(section)) {
      return [require('../src/lib/i18n/dictionaries/' + section + '.json').tools[translated],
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

module.exports = { snapshot };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
