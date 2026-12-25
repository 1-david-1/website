/* Hält Kopfdaten, Navigation und Footer auf allen Seiten gleich.
   Quelle ist site.config.json. Geändert wird nur, was zwischen den Markierungen
   <!-- head:start --> … <!-- head:end --> (ebenso nav, footer) steht;
   der eigentliche Seiteninhalt bleibt unberührt.

   Aufruf:  npm run sync                                                      */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const file = p => fileURLToPath(new URL(p, root));
const cfg = JSON.parse(await readFile(file('site.config.json'), 'utf8'));
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const plain = s => s.replace(/<[^>]+>/g, '').replace(/&shy;/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const logo = `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 32 34 8M14 6l20 2-2 20M20 22l-2 10 5-6"/></svg>`;

/* Versionsnummer aus dem Inhalt von CSS und Skripten: nach jeder Änderung laden
   Besucher die neuen Dateien, statt alte aus dem Zwischenspeicher zu mischen */
const scripts = ['js/site.js', 'js/scene.js', 'js/scene-materials.js', 'js/bewegung.js', 'js/himmel.js', 'js/fahrzeug.js', 'js/wetter.js'];
const hash = createHash('sha256');
for (const p of ['css/site.css', 'js/vendor/three.min.js', ...scripts]) hash.update((await readFile(file(p), 'utf8')).replace(/\?v=\w+/g, ''));
const version = hash.digest('hex').slice(0, 8);
for (const p of scripts) await writeFile(file(p), (await readFile(file(p), 'utf8')).replace(/\?v=\w+/g, `?v=${version}`));

function schemas(page, html) {
  const org = { '@type': 'Organization', name: cfg.siteName, url: cfg.url, email: cfg.email, sameAs: [cfg.linkedin] };
  const out = [];
  for (const type of page.schema) {
    if (type === 'organization') out.push({ ...org, logo: `${cfg.url}/assets/logo-mark.svg`, description: cfg.tagline });
    if (type === 'website') out.push({ '@type': 'WebSite', name: cfg.siteName, url: cfg.url, inLanguage: 'de' });
    if (type === 'service') out.push({ '@type': 'Service', serviceType: page.serviceType, description: page.description, provider: org });
    if (type === 'breadcrumb') out.push({ '@type': 'BreadcrumbList', itemListElement: page.crumbs.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: cfg.url + path })) });
    if (type === 'faq') {
      const qa = [...html.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)];
      if (qa.length) out.push({ '@type': 'FAQPage', mainEntity: qa.map(m => ({ '@type': 'Question', name: plain(m[1]), acceptedAnswer: { '@type': 'Answer', text: plain(m[2]) } })) });
    }
  }
  return out.length ? `\n  <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': out }).replace(/</g, '\\u003c')}</script>` : '';
}

const head = (page, html) => `
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script>document.documentElement.classList.add('js')</script>
  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.description)}">
  ${page.noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${cfg.url}${page.path}">`}
  <meta property="og:type" content="website">
  <meta property="og:locale" content="de_DE">
  <meta property="og:site_name" content="${cfg.siteName}">
  <meta property="og:title" content="${esc(page.title)}">
  <meta property="og:description" content="${esc(page.description)}">
  <meta property="og:url" content="${cfg.url}${page.path}">
  <meta property="og:image" content="${cfg.url}${cfg.ogImage}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="${cfg.themeColor}">
  <link rel="icon" type="image/svg+xml" href="/assets/logo-mark.svg">
  <link rel="preload" href="/assets/fonts/bricolage-grotesque.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/css/site.css?v=${version}">
  <script type="module" src="/js/site.js?v=${version}"></script>${schemas(page, html)}
  `;

/* Hintergrundformen im Menü: je Menüpunkt eine, erscheint beim Zeigen darauf */
const dots = [[50, 50, 8], [150, 50, 8], [250, 50, 8], [350, 50, 8], [100, 150, 12], [200, 150, 12], [300, 150, 12], [50, 250, 10], [150, 250, 10], [250, 250, 10], [350, 250, 10], [100, 350, 6], [200, 350, 6], [300, 350, 6]];
const g = a => `rgba(29,186,110,${a})`;
const shapes = [
  [[80, 120, 40, 0.12], [300, 80, 60, 0.09], [200, 300, 80, 0.07], [350, 280, 30, 0.12]].map(([x, y, r, a]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${g(a)}"/>`),
  [`<path d="M0 200 Q100 100 200 200T400 200" stroke="${g(0.18)}" stroke-width="60"/>`, `<path d="M0 280 Q100 180 200 280T400 280" stroke="${g(0.12)}" stroke-width="40"/>`],
  dots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${g(r === 12 ? 0.22 : 0.28)}"/>`),
  [`<path d="M100 100Q150 50 200 100Q250 150 200 200Q150 250 100 200Q50 150 100 100" fill="${g(0.1)}"/>`, `<path d="M250 200Q300 150 350 200Q400 250 350 300Q300 350 250 300Q200 250 250 200" fill="${g(0.08)}"/>`],
  [`<path d="M0 100 300 400" stroke="${g(0.13)}" stroke-width="30"/>`, `<path d="M100 0 400 300" stroke="${g(0.1)}" stroke-width="25"/>`, `<path d="M200 0 400 200" stroke="${g(0.08)}" stroke-width="20"/>`]
].map(els => `<svg class="menue-form" viewBox="0 0 400 400" fill="none">${els.join('')}</svg>`).join('');

const nav = page => {
  const links = cfg.nav.map(({ href, label }) => {
    const current = page.path === href ? ' aria-current="page"' : href !== '/' && page.path.startsWith(href) ? ' aria-current="true"' : '';
    return `<li><a href="${href}"${current}>${label}</a></li>`;
  });
  return `
  <a class="sprung" href="#inhalt">Zum Inhalt springen</a>
  <header class="kopf">
    <a class="marke" href="/" aria-label="${cfg.siteName}, Startseite">${logo}${cfg.siteName}</a>
    <button class="menue-schalter" type="button" aria-expanded="false" aria-controls="menue" aria-label="Menü">
      <span class="menue-wort" aria-hidden="true"><span>Menü</span><span>Schließen</span></span>
      <svg class="menue-kreuz" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 1v16M1 9h16"/></svg>
    </button>
  </header>
  <div class="menue" id="menue">
    <div class="menue-schleier"></div>
    <nav class="menue-tafel" aria-label="Hauptnavigation">
      <div class="menue-grund" aria-hidden="true"><i></i><i></i><i></i>${shapes}</div>
      <div class="menue-inhalt">
        <a class="marke" href="/" aria-label="${cfg.siteName}, Startseite">${logo}${cfg.siteName}</a>
        <ul class="menue-liste">
          ${links.join('\n          ')}
        </ul>
        <div class="menue-fuss"><a class="knopf" href="/kontakt/"${page.path === '/kontakt/' ? ' aria-current="page"' : ''}>Jetzt anfragen</a></div>
      </div>
    </nav>
  </div>
  `;
};

const list = items => `<ul>${items.map(({ href, label }) => `<li><a href="${href}">${label}</a></li>`).join('')}</ul>`;
const footer = () => `
  <footer class="fuss dunkel">
    <div class="breite">
      <div class="fuss-raster">
        <div><a class="marke" href="/" aria-label="${cfg.siteName}, Startseite">${logo}${cfg.siteName}</a><p>${cfg.tagline}</p></div>
        <div><h2>Seiten</h2>${list(cfg.nav)}</div>
        <div><h2>Leistungen</h2>${list(cfg.services)}</div>
        <div><h2>Kontakt</h2>${list([
          { href: `mailto:${cfg.email}`, label: cfg.email },
          { href: '/kontakt/', label: 'Marketing-Check anfordern' },
          { href: cfg.linkedin, label: 'LinkedIn' },
          { href: '/datenschutz/', label: 'Datenschutz' }
        ])}</div>
      </div>
      <p class="fuss-ende">© ${new Date().getFullYear()} ${cfg.siteName}</p>
    </div>
  </footer>
  `;

const swap = (html, name, content, path) => {
  const re = new RegExp(`(<!-- ${name}:start -->)[\\s\\S]*?(<!-- ${name}:end -->)`);
  if (!re.test(html)) throw new Error(`${path}: Markierung „${name}“ fehlt`);
  return html.replace(re, (_, a, b) => a + content + b);
};

for (const page of cfg.pages) {
  let html = await readFile(file(page.file), 'utf8');
  html = swap(html, 'head', head(page, html), page.file);
  html = swap(html, 'nav', nav(page), page.file);
  html = swap(html, 'footer', footer(), page.file);
  await writeFile(file(page.file), html);
}
const urls = cfg.pages.filter(p => !p.noindex).map(p => `  <url><loc>${cfg.url}${p.path}</loc></url>`).join('\n');
await writeFile(file('sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`${cfg.pages.length} Seiten synchronisiert`);
