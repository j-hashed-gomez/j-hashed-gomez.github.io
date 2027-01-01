// node _cv/move/linkcheck.mjs            every local link and #anchor of the site's pages resolves
// node _cv/move/linkcheck.mjs --unused   which files of the old site nothing refers to
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const PAGES = ['index.html', 'es/index.html', 'resume.html', 'paquete.html', 'holoflota.html', 'platform.html'];

if (process.argv.includes('--unused')) {
  const walk = (d) => (existsSync(join(root, d)) ? readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);
  // what is still served: the pages and everything they run
  const live = [...PAGES, ...walk('paquete').filter((f) => f.endsWith('.js') || f.endsWith('.css')), 'assets/page.js', 'assets/page.css', 'resume-data.js'];
  // a file named only in a comment is not used
  const code = (f) => read(f).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const text = live.filter((f) => existsSync(join(root, f))).map(code).join('\n');
  const old = [...readdirSync(root).filter((f) => /\.(js|css|svg|png|jpg)$/.test(f)), ...walk('img')];
  const unused = old.filter((f) => f !== 'resume-data.js' && !text.includes(basename(f)));
  console.log(unused.map((f) => `  ${f}`).join('\n') || '  none');
} else {
  const bad = [];
  let links = 0;
  const ids = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const page of PAGES) {
    // scripts build addresses at run time: only the markup is read
    const html = read(page).replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '');
    for (const [, url] of html.matchAll(/(?:src|srcset|href)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|data:|\/\/)/.test(url)) continue;
      links++;
      const [path, hash] = url.split('#');
      const clean = path.split('?')[0];
      let target = clean ? relative(root, join(root, clean.startsWith('/') ? '' : dirname(page), clean)) : page;
      if (!target || (existsSync(join(root, target)) && statSync(join(root, target)).isDirectory())) target = join(target, 'index.html');
      if (!existsSync(join(root, target))) bad.push(`${page}: ${url} (no file)`);
      else if (hash && target.endsWith('.html') && !ids(read(target)).has(hash)) bad.push(`${page}: ${url} (no anchor)`);
    }
  }
  // every anchor of the old CV leads to an id of the new page
  const map = [...read('resume.html').matchAll(/(\w+): '([\w-]+)'/g)];
  for (const [, from, to] of map) for (const page of ['index.html', 'es/index.html']) if (!ids(read(page)).has(to)) bad.push(`resume.html#section-${from} -> ${page}#${to} (no anchor)`);
  console.log(`${links} local links, ${map.length} old anchors, ${bad.length} broken`);
  if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
}
