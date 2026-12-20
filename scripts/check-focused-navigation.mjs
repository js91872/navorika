// Run with node --import tsx scripts/check-focused-navigation.mjs
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sitemap = require("../src/app/sitemap").default;

async function check() {
  const paths = new Set((await sitemap()).map(({ url }) => new URL(url).pathname));
  const directories = ['/tools', '/guides', '/categories', '/toolkits'];
  const pages = ['/sitemap', ...directories, ...[...paths].filter(path => /^\/(categories|toolkits)\//.test(path))];
  for (const path of pages) {
    const [, section, slug] = path.split('/');
    const page = require(`../src/app/(english)/${section}${slug ? '/[slug]' : ''}/page`).default;
    const html = renderToStaticMarkup(await page({ params: Promise.resolve({ slug }) }));
    const links = new Set([...html.matchAll(/<a\b[^>]*?href="(\/[^"#?]*)/g)].map(match => match[1]));
    for (const link of links) assert.ok(paths.has(link), `${path} links outside sitemap to ${link}`);
    if (!slug) {
      const expected = [...paths].filter(url => path === '/sitemap' || url.startsWith(path + '/'));
      for (const url of expected) assert.ok(links.has(url), `${path} missing ${url}`);
      console.log(path, expected.length);
    }
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
