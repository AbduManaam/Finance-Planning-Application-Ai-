// Builds the PayPlan website into dist/: plain HTML and CSS, one small script,
// no third-party requests, no cookies, no tracking.
//
//   node build.mjs            preview build; details not yet decided show as [PLACEHOLDERS]
//   node build.mjs --strict   release build; fails if a placeholder or a legal page is missing
//
// Colours come from design/tokens.json, the legal pages from docs/legal/*.md,
// and contact and operator details from site.config.json.
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked, Renderer } from 'marked';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');

export const DEFAULTS = {
  configPath: join(here, 'site.config.json'),
  tokensPath: join(repo, 'design', 'tokens.json'),
  legalDir: join(repo, 'docs', 'legal'),
  srcDir: join(here, 'src'),
  outDir: join(here, 'dist'),
};

// Placeholder used in docs/legal → key in site.config.json.
export const PLACEHOLDERS = {
  OPERATOR_LEGAL_NAME: 'operatorLegalName',
  OPERATOR_ADDRESS: 'operatorAddress',
  CONTACT_EMAIL: 'contactEmail',
  GRIEVANCE_OFFICER_NAME: 'grievanceOfficerName',
  JURISDICTION_CITY: 'jurisdictionCity',
  WEBSITE_URL: 'siteUrl',
  EFFECTIVE_DATE: 'effectiveDate',
};

export const LEGAL_PAGES = [
  { file: 'privacy-policy.md', slug: 'privacy', label: 'Privacy policy' },
  { file: 'terms-and-conditions.md', slug: 'terms', label: 'Terms of use' },
];

const PAGES = [
  { src: 'index.html', slug: '', title: 'PayPlan: know what you can spend today', nav: 'home' },
  { src: 'delete-account.html', slug: 'delete-account', title: 'Delete your PayPlan account and data', nav: 'delete' },
  { src: '404.html', slug: null, out: '404.html', title: 'Page not found · PayPlan' },
];

const ASSETS = ['main.js', 'favicon.svg', 'logo.svg'];

const has = (value) => value !== null && value !== undefined && value !== '';

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const mark = (name) => `<mark class="placeholder">[${name}]</mark>`;

/** Splits `---` front matter (flat `key: value` lines) from the body. */
export function parseFrontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { data: {}, body: text };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (kv) data[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1');
  }
  return { data, body: text.slice(match[0].length) };
}

/** "https://x.github.io/repo" → "/repo/"; no URL → "/". */
export function basePathOf(siteUrl) {
  if (!has(siteUrl)) return '/';
  const path = new URL(siteUrl).pathname.replace(/\/+$/, '');
  return `${path}/`;
}

/** Replaces each known [PLACEHOLDER] that has a value; reports the ones left. */
export function fillPlaceholders(text, config) {
  const missing = new Set();
  const filled = text.replace(/\[([A-Z][A-Z_]+)\]/g, (whole, name) => {
    const key = PLACEHOLDERS[name];
    if (!key) return whole;
    if (!has(config[key])) {
      missing.add(name);
      return whole;
    }
    return config[key];
  });
  return { text: filled, missing };
}

export function slugify(html) {
  return html
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z#0-9]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Legal Markdown → HTML with heading anchors, scrollable tables and site links. */
export function renderLegal(markdown, base) {
  const toc = [];
  const plain = new Renderer();
  const md = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        if (depth === 1) return `<h1>${html}</h1>\n`;
        const id = slugify(html);
        if (depth === 2) toc.push({ id, html });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${html}</h${depth}>\n`;
      },
      table(token) {
        plain.parser = this.parser;
        return `<div class="table-wrap" tabindex="0">${plain.table(token)}</div>\n`;
      },
    },
  });
  let html = md.parse(markdown);
  for (const page of LEGAL_PAGES) {
    html = html.replaceAll(`href="${page.file}`, `href="${base}${page.slug}/`);
  }
  html = html.replace(/\[([A-Z][A-Z_]+)\]/g, (_, name) => mark(name));
  return { html, toc };
}

/** CSS custom properties for both colour schemes, from design/tokens.json. */
export function themeCss(tokens) {
  const vars = (scheme, indent) =>
    Object.entries(tokens.color[scheme])
      .map(([name, value]) => `${indent}--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${value};`)
      .join('\n');
  return `/* Colours generated from design/tokens.json by website/build.mjs. */
:root {
  color-scheme: light dark;
${vars('light', '  ')}
}
@media (prefers-color-scheme: dark) {
  :root {
${vars('dark', '    ')}
  }
}
`;
}

function layout({ title, description, body, base, config, nav, canonicalPath, emailHtml, mailto }) {
  const year = new Date().getUTCFullYear();
  const owner = has(config.operatorLegalName) ? escapeHtml(config.operatorLegalName) : 'PayPlan';
  const canonical =
    has(config.siteUrl) && canonicalPath !== null
      ? `\n<link rel="canonical" href="${escapeHtml(`${config.siteUrl}/${canonicalPath}`)}">`
      : '';
  const current = (key) => (nav === key ? ' aria-current="page"' : '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="theme-color" content="#1F5C45">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">${canonical}
<link rel="icon" href="${base}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${base}styles.css">
<script src="${base}main.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-row">
    <a class="brand" href="${base}" aria-label="PayPlan home"><img src="${base}logo.svg" alt="" width="32" height="32"><span>PayPlan</span></a>
    <nav class="main-nav" aria-label="Main">
      <ul>
        <li><a href="${base}#features">Features</a></li>
        <li><a href="${base}#how">How it works</a></li>
        <li><a href="${base}#pricing">Pricing</a></li>
        <li><a href="${base}#privacy">Privacy</a></li>
        <li><a class="nav-cta" href="${base}#contact">Contact</a></li>
      </ul>
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div>
      <a class="brand" href="${base}"><img src="${base}logo.svg" alt="" width="28" height="28"><span>PayPlan</span></a>
      <p class="muted">A money planner for India. PayPlan never holds, moves or pays money, and gives no investment, tax or legal advice.</p>
    </div>
    <nav aria-label="Legal and contact">
      <ul class="footer-links">
        <li><a href="${base}privacy/"${current('privacy')}>Privacy policy</a></li>
        <li><a href="${base}terms/"${current('terms')}>Terms of use</a></li>
        <li><a href="${base}delete-account/"${current('delete')}>Delete your account</a></li>
        <li><a href="${mailto}">${emailHtml}</a></li>
      </ul>
    </nav>
  </div>
  <div class="wrap fine">© ${year} ${owner}. Google Play is a trademark of Google LLC.</div>
</footer>
</body>
</html>
`;
}

function fillTemplate(html, vars) {
  return html.replace(/\{\{(\w+)\}\}/g, (whole, key) => {
    if (!(key in vars)) throw new Error(`Unknown template variable {{${key}}}`);
    return vars[key];
  });
}

export async function build(options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const config = options.config ?? JSON.parse(await readFile(opts.configPath, 'utf8'));
  const tokens = JSON.parse(await readFile(opts.tokensPath, 'utf8'));
  const base = basePathOf(config.siteUrl);
  const missing = new Set();
  const problems = [];

  await rm(opts.outDir, { recursive: true, force: true });
  await mkdir(opts.outDir, { recursive: true });
  const write = async (rel, content) => {
    const file = join(opts.outDir, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  };

  const css = await readFile(join(opts.srcDir, 'styles.css'), 'utf8');
  await write('styles.css', themeCss(tokens) + css);
  for (const asset of ASSETS) await copyFile(join(opts.srcDir, 'assets', asset), join(opts.outDir, asset));

  const email = has(config.contactEmail) ? escapeHtml(config.contactEmail) : null;
  if (!email) missing.add('CONTACT_EMAIL');
  if (!has(config.operatorLegalName)) missing.add('OPERATOR_LEGAL_NAME');
  const emailHtml = email ?? mark('CONTACT_EMAIL');
  const mailto = (subject) => (email ? `mailto:${email}?subject=${encodeURIComponent(subject)}` : '#contact');

  const vars = {
    base,
    email: emailHtml,
    mailtoContact: mailto('PayPlan question'),
    mailtoDelete: mailto('Delete my PayPlan account'),
    mailtoBackup: mailto('Delete my PayPlan backup'),
    developer: has(config.operatorLegalName) ? escapeHtml(config.operatorLegalName) : mark('OPERATOR_LEGAL_NAME'),
    playCta: has(config.playStoreUrl)
      ? `<a class="btn btn-primary" href="${escapeHtml(config.playStoreUrl)}" rel="noopener">Get it on Google Play</a>`
      : '<span class="btn btn-primary is-soon" aria-disabled="true">Coming soon to Google Play</span>',
  };
  const shared = { base, config, emailHtml, mailto: mailto('PayPlan question') };

  for (const page of PAGES) {
    const raw = await readFile(join(opts.srcDir, 'pages', page.src), 'utf8');
    const { data, body } = parseFrontMatter(raw);
    await write(
      page.out ?? join(page.slug, 'index.html'),
      layout({
        ...shared,
        title: page.title,
        description: data.description ?? '',
        body: fillTemplate(body, vars),
        nav: page.nav,
        canonicalPath: page.slug === null ? null : page.slug ? `${page.slug}/` : '',
      }),
    );
  }

  for (const page of LEGAL_PAGES) {
    const source = join(opts.legalDir, page.file);
    let body;
    if (existsSync(source)) {
      const { data, body: markdown } = parseFrontMatter(await readFile(source, 'utf8'));
      const filled = fillPlaceholders(markdown, config);
      filled.missing.forEach((name) => missing.add(name));
      const { html, toc } = renderLegal(filled.text, base);
      const tocHtml = toc.map((h) => `<li><a href="#${h.id}">${h.html}</a></li>`).join('');
      body = `<div class="wrap legal-layout">
<aside class="toc" aria-label="On this page"><p class="toc-title">On this page</p><ol>${tocHtml}</ol></aside>
<article class="legal prose">
${html}<p class="version muted">Version ${escapeHtml(data.version ?? '')}</p>
</article>
</div>`;
    } else {
      problems.push(`${page.file} not found in ${opts.legalDir}`);
      body = `<section class="wrap narrow section"><h1>${page.label}</h1><p>This page is being finalised and will be published before PayPlan launches. Questions? Write to <a href="${mailto('PayPlan question')}">${emailHtml}</a>.</p></section>`;
    }
    await write(
      join(page.slug, 'index.html'),
      layout({
        ...shared,
        title: `${page.label} · PayPlan`,
        description: `How PayPlan handles this: the ${page.label.toLowerCase()} for the PayPlan Android app.`,
        body,
        nav: page.slug,
        canonicalPath: `${page.slug}/`,
      }),
    );
  }

  if (has(config.siteUrl)) {
    const urls = ['', 'privacy/', 'terms/', 'delete-account/'].map(
      (p) => `  <url><loc>${escapeHtml(`${config.siteUrl}/${p}`)}</loc></url>`,
    );
    await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
    await write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
  } else {
    missing.add('WEBSITE_URL');
    await write('robots.txt', 'User-agent: *\nAllow: /\n');
  }
  // GitHub Pages: serve the files as they are, without Jekyll.
  await write('.nojekyll', '');

  if (missing.size) problems.push(`no value yet in site.config.json for: ${[...missing].sort().join(', ')}`);
  return { outDir: opts.outDir, base, missing: [...missing].sort(), problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Flags: --strict, and --config=, --legal=, --out= to build from other files (used by the tests).
  const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const strict = process.argv.includes('--strict');
  const result = await build({
    ...(flag('config') && { configPath: resolve(flag('config')) }),
    ...(flag('legal') && { legalDir: resolve(flag('legal')) }),
    ...(flag('out') && { outDir: resolve(flag('out')) }),
  });
  for (const problem of result.problems) console.warn(`${strict ? 'error' : 'warning'}: ${problem}`);
  if (strict && result.problems.length) {
    console.error('Release build refused: fill site.config.json and publish docs/legal first.');
    process.exit(1);
  }
  console.log(`Built ${result.outDir} (base path ${result.base})`);
}
