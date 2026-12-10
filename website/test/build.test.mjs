import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { basePathOf, build, escapeHtml, fillPlaceholders, parseFrontMatter, slugify } from '../build.mjs';

const fixtures = fileURLToPath(new URL('./fixtures/legal/', import.meta.url));
const run = promisify(execFile);

const FULL = {
  siteUrl: 'https://example.github.io/PayPlan',
  contactEmail: 'hello@example.com',
  operatorLegalName: 'Example Operator',
  operatorAddress: '1 Example Road, Kochi',
  grievanceOfficerName: 'A. Officer',
  jurisdictionCity: 'Kochi',
  effectiveDate: '1 February 2027',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=in.payplan.app',
};
const EMPTY = Object.fromEntries(Object.keys(FULL).map((k) => [k, null]));

async function buildInto(config, legalDir = fixtures) {
  const outDir = await mkdtemp(join(tmpdir(), 'payplan-site-'));
  const result = await build({ config, legalDir, outDir });
  const read = (rel) => readFile(join(outDir, rel), 'utf8');
  return { ...result, outDir, read };
}

async function htmlFiles(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = join(prefix, entry.name);
    if (entry.isDirectory()) out.push(...(await htmlFiles(join(dir, entry.name), rel)));
    else if (entry.name.endsWith('.html')) out.push(rel);
  }
  return out;
}

test('front matter is split from the body', () => {
  const { data, body } = parseFrontMatter('---\ntitle: A\neffective_date: "[X]"\n---\n# Hi\n');
  assert.deepEqual(data, { title: 'A', effective_date: '[X]' });
  assert.equal(body, '# Hi\n');
});

test('base path follows the site URL', () => {
  assert.equal(basePathOf(null), '/');
  assert.equal(basePathOf('https://payplan.example'), '/');
  assert.equal(basePathOf('https://x.github.io/Finance-Planning-Application-Ai-'), '/Finance-Planning-Application-Ai-/');
});

test('only known placeholders are filled; unfilled ones are reported', () => {
  const { text, missing } = fillPlaceholders('[CONTACT_EMAIL] [OPERATOR_ADDRESS] [OTHER]', { contactEmail: 'a@b.c' });
  assert.equal(text, 'a@b.c [OPERATOR_ADDRESS] [OTHER]');
  assert.deepEqual([...missing], ['OPERATOR_ADDRESS']);
});

test('helpers escape HTML and make stable anchors', () => {
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(slugify('2. What we use, <em>and</em> why'), '2-what-we-use-and-why');
});

test('a complete config builds every page with nothing missing', async () => {
  const site = await buildInto(FULL);
  assert.deepEqual(site.problems, []);
  for (const rel of ['index.html', 'privacy/index.html', 'terms/index.html', 'delete-account/index.html', '404.html', 'styles.css', 'main.js', 'favicon.svg', 'logo.svg', 'sitemap.xml', 'robots.txt', '.nojekyll']) {
    assert.ok(existsSync(join(site.outDir, rel)), `${rel} is built`);
  }
  const privacy = await site.read('privacy/index.html');
  assert.match(privacy, /Example Operator/);
  assert.match(privacy, /1 February 2027/);
  assert.doesNotMatch(privacy, /\[(OPERATOR_LEGAL_NAME|CONTACT_EMAIL|WEBSITE_URL|EFFECTIVE_DATE)\]/);
  assert.match(privacy, /\[NOT_A_PLACEHOLDER\]/, 'unknown brackets are left alone');
  assert.match(privacy, /href="\/PayPlan\/terms\/#5-your-data"/, 'links between legal pages point at the site');
  assert.match(privacy, /<div class="table-wrap" tabindex="0"><table>/);
  assert.match(privacy, /<a href="#2-what-we-use-and-why">/, 'table of contents');
  assert.match(privacy, /Version 9\.9/);
  const terms = await site.read('terms/index.html');
  assert.match(terms, /href="\/PayPlan\/privacy\/"/);
  const home = await site.read('index.html');
  assert.match(home, /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=in\.payplan\.app"/);
  assert.match(home, /mailto:hello@example\.com\?subject=PayPlan%20question/);
  assert.match(await site.read('sitemap.xml'), /<loc>https:\/\/example\.github\.io\/PayPlan\/delete-account\/<\/loc>/);
});

test('the account deletion page names the developer and a way to ask without the app', async () => {
  const page = await (await buildInto(FULL)).read('delete-account/index.html');
  assert.match(page, /PayPlan<\/strong> Android app by <strong>Example Operator/);
  assert.match(page, /mailto:hello@example\.com\?subject=Delete%20my%20PayPlan%20account/);
  assert.match(page, /What we delete/);
  assert.match(page, /What we keep, and for how long/);
  assert.match(page, /does <strong>not<\/strong> cancel a Google Play subscription/);
});

test('missing details show as marked placeholders and are reported', async () => {
  const site = await buildInto(EMPTY);
  assert.deepEqual(site.missing, ['CONTACT_EMAIL', 'EFFECTIVE_DATE', 'GRIEVANCE_OFFICER_NAME', 'JURISDICTION_CITY', 'OPERATOR_ADDRESS', 'OPERATOR_LEGAL_NAME', 'WEBSITE_URL']);
  assert.match(await site.read('privacy/index.html'), /<mark class="placeholder">\[OPERATOR_LEGAL_NAME\]<\/mark>/);
  const home = await site.read('index.html');
  assert.match(home, /Coming soon to Google Play/);
  assert.match(home, /href="#contact"/, 'no mailto: without an address');
  assert.ok(!existsSync(join(site.outDir, 'sitemap.xml')), 'no sitemap without a site URL');
});

test('a missing legal page is reported and replaced by a holding page', async () => {
  const site = await buildInto(FULL, join(tmpdir(), 'no-such-legal-dir'));
  assert.equal(site.problems.length, 2);
  assert.match(await site.read('privacy/index.html'), /being finalised/);
});

test('every page is self-contained: CSP, no inline script or style, no third-party requests', async () => {
  const site = await buildInto(FULL);
  for (const rel of await htmlFiles(site.outDir)) {
    const html = await site.read(rel);
    assert.match(html, /Content-Security-Policy" content="default-src 'none'; script-src 'self'/, rel);
    assert.doesNotMatch(html, /<script>|<script [^>]*>[^<]/, `${rel}: no inline script`);
    assert.doesNotMatch(html, /\sstyle="/, `${rel}: no inline style (blocked by the CSP)`);
    assert.doesNotMatch(html, /\{\{\w+\}\}/, `${rel}: no unfilled template variable`);
    const external = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
    for (const url of external) {
      assert.ok(/^https:\/\/(example\.github\.io|play\.google\.com)\//.test(url), `${rel}: only links out, never loads ${url}`);
    }
    assert.doesNotMatch(html, /<(?:script|img)[^>]+src="https?:|<link rel="(?:stylesheet|icon)"[^>]+href="https?:/, `${rel}: no third-party resource`);
  }
});

test('release build refuses while details are missing, and passes once they are filled', async () => {
  const script = fileURLToPath(new URL('../build.mjs', import.meta.url));
  const dir = await mkdtemp(join(tmpdir(), 'payplan-cli-'));
  const strict = async (config) => {
    const configPath = join(dir, 'config.json');
    await writeFile(configPath, JSON.stringify(config));
    return run(process.execPath, [script, '--strict', `--config=${configPath}`, `--legal=${fixtures}`, `--out=${join(dir, 'dist')}`]);
  };
  await assert.rejects(strict(EMPTY), /Release build refused/);
  const { stdout } = await strict(FULL);
  assert.match(stdout, /Built /);
});
