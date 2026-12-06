import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:8766';
const artifacts = new URL('../test-artifacts/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const fixture = catalog.records.find((record) => record.code === 'HA-P30-900') || catalog.records.find((record) => record.variantCodes?.length);
assert(fixture, 'A source-backed example is required.');
const exactCode = fixture.variantCodes[0];
let server;
let browser;

try {
  if (!process.env.TEST_BASE_URL) {
    server = spawn('python3', ['-m', 'http.server', '8766', '--bind', '127.0.0.1'], { cwd: new URL('../', import.meta.url), stdio: 'ignore' });
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      try { if ((await fetch(base)).ok) { ready = true; break; } } catch {}
      await delay(100);
    }
    assert(ready, 'The local server should start.');
  }
  await mkdir(artifacts, { recursive: true });
  browser = await chromium.launch({ headless: true, executablePath: process.env.TEST_BROWSER_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const contextOptions = { viewport: { width: 1440, height: 1050 }, reducedMotion: 'reduce', timezoneId: 'America/New_York', ignoreHTTPSErrors: process.env.TEST_IGNORE_HTTPS_ERRORS === '1' };
  const context = await browser.newContext(contextOptions);
  // Keep the layout checks independent of retailer image availability.
  await context.route('https://**/*', (route) => route.request().resourceType() === 'image'
    ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="125"><rect width="100" height="125" fill="#ddd"/></svg>' })
    : route.continue());
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  let catalogRequests = 0;
  page.on('request', (request) => { if (request.url().endsWith('/data/catalog.json')) catalogRequests++; });
  await page.goto(base);
  await page.locator('#code-input').fill('FD-J05');
  await page.locator('#code-input').press('Enter');
  assert.equal(await page.locator('#result-title').innerText(), 'FD-J05');
  assert.equal(catalogRequests, 0, 'A model-only lookup skips the garment check');
  assert.equal(await page.locator('#google-search').innerText(), 'Search model on Google');
  await page.locator('#code-input').fill('YT-B15-208');
  await page.locator('#code-input').press('Enter');
  assert.equal(await page.locator('#result-title').innerText(), 'YT-B15-208');
  assert.deepEqual(await page.locator('#breakdown-fields dd').allInnerTexts(), ['Y’s', 'Blouse / Shirt', '15', '208']);
  assert.equal(await page.locator('#season-estimate').innerText(), 'Possible seasons for T · 2007 S/S · 2000 A/W · 1994 S/S');
  assert.match(await page.locator('#season-note').innerText(), /Resort 2021 and Resort 2025/);
  await page.locator('#tag-size').selectOption('number');
  await page.locator('#tag-symbols').selectOption('legacy');
  assert.equal(await page.locator('#care-tag-result').innerText(), 'Number sizes point to after 2000 S/S. Possible seasons for T · 2007 S/S · 2000 A/W');
  await page.locator('#tag-symbols').selectOption('modern');
  assert.match(await page.locator('#care-tag-result').innerText(), /No chart dates for T match the selected tag details/);
  await page.locator('#source-status').filter({ hasText: 'Checking garment records' }).waitFor({ state: 'hidden' });
  assert.equal(catalogRequests, 1, 'Full serials share one catalog request');
  await page.locator('#code-input').fill('HC-C23-100');
  await page.locator('#code-input').press('Enter');
  assert.equal(await page.locator('.model-panel').innerText(), 'HC-C23-100');
  assert.equal(await page.getByRole('heading', { name: 'Style code breakdown' }).isVisible(), true);
  assert.deepEqual(await page.locator('#breakdown-fields dd').allInnerTexts(), ['Yohji Yamamoto POUR HOMME', 'Coat', '23', '100']);
  assert.equal(await page.locator('#fabric-note').isVisible(), true);
  assert.equal(await page.locator('#care-tag-result').innerText(), '');
  assert.equal(await page.locator('#tag-symbols').inputValue(), '');
  const searchURL = new URL(await page.getByRole('link', { name: 'Search serial on Google' }).getAttribute('href'));
  assert.equal(searchURL.origin, 'https://www.google.com');
  assert.equal(searchURL.searchParams.get('q'), '"HC-C23-100" "Yohji Yamamoto"');
  await page.locator('#tag-size').selectOption('letter');
  assert.equal(await page.locator('#care-tag-result').innerText(), 'Letter sizes point to before 1999 A/W. Possible seasons for C · 1999 S/S');
  await page.locator('#tag-size').selectOption('number');
  assert.equal(await page.locator('#care-tag-result').innerText(), 'Number sizes point to after 2000 S/S. Possible seasons for C · 2019 A/W · 2010 A/W');
  await page.locator('#tag-size').selectOption('');
  assert.equal(await page.getByRole('searchbox').count(), 1);
  assert.equal(await page.getByText('Garment database', { exact: true }).count(), 0);
  assert.equal(await page.locator('#garment-sources').isVisible(), false);
  assert.equal(await page.locator('#reference-title').innerText(), 'Reference Chart');
  assert.equal(await page.getByText('Sui Generis season chart', { exact: true }).count(), 0);
  await page.screenshot({ path: new URL('desktop.png', artifacts).pathname, fullPage: true });

  async function lookup(code) {
    await page.locator('#code-input').fill(code);
    await page.locator('#code-input').press('Enter');
  }
  await lookup(exactCode.toLowerCase().replaceAll('-', '–'));
  assert.equal(await page.locator('#result-title').innerText(), exactCode);
  assert.equal(await page.locator('#code-input').inputValue(), exactCode);
  assert.equal(await page.locator('.match-badge').first().textContent(), 'Exact recorded code');
  assert.match(await page.locator('.result-card').first().innerText(), new RegExp(fixture.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(new URL(page.url()).searchParams.get('code'), exactCode);
  assert.equal(await page.locator('.result-source-link').first().getAttribute('href'), fixture.sourceUrl);
  assert.equal(await page.locator('#breakdown-fields dd').last().innerText(), exactCode.split('-').slice(3).join('-'));
  assert.equal(new URL(await page.locator('#google-search').getAttribute('href')).searchParams.get('q'), `"${exactCode}" "Yohji Yamamoto"`);
  await page.screenshot({ path: new URL('match.png', artifacts).pathname, fullPage: true });
  await lookup(`${fixture.code}-99-99`);
  assert.equal(await page.locator('.match-badge').first().textContent(), 'Variant unconfirmed');
  assert.equal(await page.locator('.match-badge:not(.unconfirmed)').count(), 0);
  await lookup(fixture.code);
  assert.equal(await page.locator('.match-badge').first().textContent(), 'Product code match');
  await lookup('ZZ-Z99-999');
  assert.equal(await page.locator('#garment-sources').isVisible(), false);
  assert.equal(await page.locator('#result-title').innerText(), 'ZZ-Z99-999');
  await lookup('FD-J05-102');
  assert.equal(await page.locator('#garment-sources').isVisible(), false);
  assert.equal(await page.locator('#result-title').innerText(), 'FD-J05-102');
  assert.equal(await page.locator('.result-card').count(), 0);
  await lookup('FD-J05-200-1');
  assert.match(await page.locator('#result-grid').innerText(), /runway archive.*Look 11/s);
  assert.match(await page.locator('#result-grid').innerText(), /Not vintage.*2021 collection/);
  await lookup('FJ-J34-109');
  assert.match(await page.locator('#result-grid').innerText(), /MODESCAPE resale listing/);
  assert.match(await page.locator('#result-grid').innerText(), /Likely vintage.*seller/);
  await lookup('fdj05');
  assert.equal(await page.locator('#code-input').inputValue(), 'FD-J05');
  assert.equal(await page.locator('#result-title').innerText(), 'FD-J05');
  assert.equal(await page.locator('#garment-sources').isVisible(), false);
  assert.deepEqual(await page.locator('#breakdown-fields dd').allInnerTexts(), ['Yohji Yamamoto Femme', 'Jacket', '05']);
  await lookup('GK-J05-102');
  assert.equal(await page.locator('#result-title').innerText(), 'GK-J05-102');
  await lookup('HCC');
  assert.equal(await page.locator('#result-title').innerText(), 'Add the model digits.');
  assert.equal(await page.locator('.result-card').count(), 0);
  assert.deepEqual(await page.locator('#breakdown-fields dd').allInnerTexts(), ['Yohji Yamamoto POUR HOMME', 'Coat']);
  assert.equal(await page.locator('#google-search').isVisible(), false);
  await lookup('<img src=x onerror=alert(1)>');
  assert.equal(await page.locator('#code-input').getAttribute('aria-invalid'), 'true');
  assert.equal(await page.locator('#results').isVisible(), false);
  assert.equal(new URL(page.url()).searchParams.has('code'), false);
  await page.locator('.history-button').filter({ hasText: fixture.code }).first().click();
  assert.equal(await page.locator('#results').isVisible(), true);

  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(`${base}/?code=${encodeURIComponent(exactCode)}`);
  assert.equal(await mobile.locator('#result-title').innerText(), exactCode);
  await mobile.locator('.match-badge').filter({ hasText: 'Exact recorded code' }).first().waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No mobile horizontal overflow.');
  await mobile.screenshot({ path: new URL('mobile.png', artifacts).pathname, fullPage: true });
  await mobile.setViewportSize({ width: 320, height: 740 });
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No narrow-screen horizontal overflow.');

  const scanContext = await browser.newContext(contextOptions);
  await scanContext.addInitScript(() => {
    window.Tesseract = {
      createWorker: async () => ({
        setParameters: async () => {},
        recognize: async (file) => ({
          data: { text: file.name.startsWith('two')
            ? 'FD-J05-102\nGK-J05-102' : 'YOHJI YAMAMOTO\nFD-J05-102\nSIZE 2' },
        }),
        terminate: async () => {},
      }),
    };
  });
  const scanPage = await scanContext.newPage();
  await scanPage.goto(base);
  const photo = scanPage.locator('#label-photo');
  const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQioAAAAASUVORK5CYII=', 'base64');
  const upload = name => photo.setInputFiles({ name, mimeType: 'image/png', buffer: pixels });
  await upload('one.png');
  await scanPage.getByRole('heading', { name: 'FD-J05-102', exact: true }).waitFor();
  assert.equal(await scanPage.locator('#code-input').inputValue(), 'FD-J05-102');
  assert.equal(new URL(scanPage.url()).searchParams.get('code'), 'FD-J05-102');
  await upload('two.png');
  await scanPage.locator('#scan-choices button').last().waitFor();
  assert.equal(await scanPage.locator('#code-input').inputValue(), 'FD-J05-102');
  await scanPage.locator('#scan-choices').getByRole('button', { name: 'GK-J05-102' }).click();
  await scanPage.getByRole('heading', { name: 'GK-J05-102', exact: true }).waitFor();
  assert.equal(new URL(scanPage.url()).searchParams.get('code'), 'GK-J05-102');
  await scanContext.close();

  const corrupt = await browser.newContext(contextOptions);
  await corrupt.addInitScript(() => {
    localStorage.setItem('yohjiLookupHistory.v2', '{broken');
    localStorage.setItem('yohjiHistory', JSON.stringify([{ serial: '<img src=x onerror=alert(1)>' }, { serial: 'HA-P30-900', season: 'made-up year' }]));
  });
  const corruptPage = await corrupt.newPage();
  await corruptPage.goto(base);
  await corruptPage.locator('#history-list').waitFor();
  assert.equal(await corruptPage.locator('#history-list img').count(), 0);
  assert.equal(await corruptPage.locator('.history-button').count(), 1);

  const offline = await browser.newContext(contextOptions);
  let block = true;
  await offline.route('**/data/catalog.json', (route) => block ? route.abort() : route.continue());
  const offlinePage = await offline.newPage();
  await offlinePage.goto(`${base}/?code=${encodeURIComponent(exactCode)}`);
  assert.equal(await offlinePage.locator('#result-title').innerText(), exactCode);
  await offlinePage.getByText('Garment records could not be checked.').waitFor();
  assert.equal(await offlinePage.locator('#result-title').innerText(), exactCode);
  block = false;
  await offlinePage.getByRole('button', { name: 'Retry garment search', exact: true }).click();
  await offlinePage.locator('.match-badge').filter({ hasText: 'Exact recorded code' }).first().waitFor();
  assert.equal(await offlinePage.locator('#result-title').innerText(), exactCode);
  assert.deepEqual(pageErrors, []);
  console.log(`Browser checks passed: ${catalog.records.length} source records; exact, base, variant, absent, partial, invalid, history, single search field, mobile, and failed-load recovery.`);
} finally {
  await browser?.close();
  server?.kill();
}
