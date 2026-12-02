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
  await page.locator('#code-input').fill('FD-J05-102');
  await page.locator('#code-input').press('Enter');
  assert.equal(await page.locator('#result-title').innerText(), 'FD-J05');
  assert.equal(catalogRequests, 0, 'Basic lookup does not request the catalog');
  await page.locator('#code-input').fill('YT-B15-208');
  await page.locator('#code-input').press('Enter');
  assert.equal(await page.locator('#result-title').innerText(), 'YT-B15');
  assert.equal(await page.locator('#season-clue').innerText(), 'Season letter T: 2007 S/S · 2000 A/W · 1994 S/S');
  assert.match(await page.locator('#season-note').innerText(), /clues only.*Resort 2021 and Resort 2025/);
  assert.deepEqual(await page.locator('#clue-content dt').allTextContents(), ['Line · Y', 'Category · B', 'Pattern number', 'Fabric code']);
  assert.deepEqual(await page.locator('#clue-content dd').allTextContents(), ['Y’s', 'Blouse / Shirt', '15', '208']);
  assert.equal(catalogRequests, 0, 'Season clues do not request the catalog');
  await page.locator('#care-tag > summary').click();
  await page.locator('#tag-size').selectOption('number');
  await page.locator('#tag-symbols').selectOption('legacy');
  assert.equal(await page.locator('#care-tag-result').innerText(), 'Consistent with your tag clues: 2007 S/S · 2000 A/W. Not a confirmed date.');
  assert.match(await page.locator('#season-clue').innerText(), /1994/);
  await page.locator('#tag-symbols').selectOption('modern');
  assert.match(await page.locator('#care-tag-result').innerText(), /None of the listed chart dates/);
  assert.equal(catalogRequests, 0, 'Care-tag clues do not request the catalog');
  await page.locator('#code-input').fill('FD-J05-102');
  await page.locator('#code-input').press('Enter');
  assert.equal(await page.locator('#garment-sources').getAttribute('open'), null);
  assert.equal(await page.locator('#catalog').getAttribute('open'), null);
  await page.locator('#catalog-title').click();
  await page.waitForFunction(() => !document.getElementById('catalog-filter').disabled);
  assert.equal(await page.locator('.product-card').count(), 12);
  assert.match(await page.locator('#catalog-total').textContent(), /source records/);
  assert.equal(await page.locator('#code-input').inputValue(), 'FD-J05-102');
  assert.equal((await page.locator('h1').innerText()).replaceAll('\u00a0', ' '), 'Yohji Yamamoto Serial Lookup');
  assert.equal(await page.locator('#reference-title').innerText(), 'Reference Chart');
  await page.locator('#catalog-grid .product-image img').first().waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('#catalog-grid img')].slice(0, 4).every((img) => img.complete), null, { timeout: 15000 });
  await page.screenshot({ path: new URL('desktop.png', artifacts).pathname, fullPage: true });

  async function lookup(code, checkSources = true) {
    await page.locator('#code-input').fill(code);
    await page.locator('#code-input').press('Enter');
    if (checkSources && await page.locator('#garment-sources').isVisible()) {
      await page.locator('#garment-sources > summary').click();
      await page.waitForFunction(() => document.getElementById('source-kicker').textContent !== '');
    }
  }
  await lookup(exactCode.toLowerCase().replaceAll('-', '–'));
  assert.equal(await page.locator('#code-input').inputValue(), exactCode);
  assert.equal(await page.locator('#source-kicker').textContent(), 'Exact recorded code');
  assert.match(await page.locator('.result-card').first().innerText(), new RegExp(fixture.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(new URL(page.url()).searchParams.get('code'), exactCode);
  assert.equal(await page.locator('.result-source-link').first().getAttribute('href'), fixture.sourceUrl);
  await page.locator('#catalog-title').click();
  await page.screenshot({ path: new URL('match.png', artifacts).pathname, fullPage: true });
  await page.locator('#catalog-title').click();
  await lookup(`${fixture.code}-99-99`);
  assert.equal(await page.locator('#source-kicker').textContent(), 'Variant unconfirmed');
  assert.equal(await page.locator('.match-badge:not(.unconfirmed)').count(), 0);
  await lookup(fixture.code);
  assert.equal(await page.locator('#source-kicker').textContent(), 'Product code match');
  await lookup('ZZ-Z99-999');
  assert.equal(await page.locator('#source-kicker').textContent(), 'No source match');
  assert.equal(await page.locator('#result-title').innerText(), 'ZZ-Z99');
  assert.equal(await page.locator('#search-links a').count(), 5);
  await lookup('FD-J05-102');
  assert.equal(await page.locator('#source-kicker').textContent(), 'No source match');
  assert.equal(await page.locator('#result-title').innerText(), 'FD-J05');
  assert.match(await page.locator('#clue-content').innerText(), /Yohji Yamamoto Femme[\s\S]*Jacket[\s\S]*05[\s\S]*102/);
  assert.equal(await page.locator('.result-card').count(), 0);
  assert.equal(await page.locator('#code-clues').isVisible(), true);
  assert.match(await page.locator('#source-description').innerText(), /Vintage status is unverified/);
  assert.match(await page.locator('#result-actions').innerText(), /FD-J05-200-1.*Look 11/s);
  assert.match(await page.locator('#result-actions').innerText(), /do not identify or date/);
  await lookup('FD-J05-200-1');
  assert.match(await page.locator('#result-grid').innerText(), /runway archive.*Look 11/s);
  assert.match(await page.locator('#result-grid').innerText(), /Not vintage.*2021 collection/);
  await lookup('FJ-J34-109');
  assert.match(await page.locator('#result-grid').innerText(), /MODESCAPE resale listing/);
  assert.match(await page.locator('#result-grid').innerText(), /Likely vintage.*seller/);
  await lookup('fdj05', false);
  assert.equal(await page.locator('#code-input').inputValue(), 'FD-J05');
  assert.equal(await page.locator('#result-title').innerText(), 'FD-J05');
  assert.equal(await page.locator('#garment-sources').isVisible(), false);
  assert.doesNotMatch(await page.locator('#clue-content').innerText(), /Fabric code/);
  await lookup('GK-J05-102', false);
  assert.equal(await page.locator('#result-title').innerText(), 'GK-J05');
  await lookup('HCC');
  assert.equal(await page.locator('#result-kicker').textContent(), 'Label clues only');
  assert.equal(await page.locator('.result-card').count(), 0);
  assert.equal(await page.locator('#code-clues').isVisible(), true);
  await lookup('<img src=x onerror=alert(1)>');
  assert.equal(await page.locator('#code-input').getAttribute('aria-invalid'), 'true');
  assert.equal(await page.locator('#results').isVisible(), false);
  assert.equal(new URL(page.url()).searchParams.has('code'), false);
  await page.locator('.history-button').filter({ hasText: fixture.code }).first().click();
  assert.equal(await page.locator('#results').isVisible(), true);

  await page.locator('#catalog-filter').fill('KURO TRACK');
  assert(await page.locator('.product-card').count() > 0);
  assert.match(await page.locator('#catalog-grid').innerText(), /KURO TRACK/);
  await page.locator('#catalog-filter').fill('no-matching-garment-9382');
  assert.equal(await page.locator('.product-card').count(), 0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.locator('#brand-filter').selectOption(fixture.brand);
  assert((await page.locator('.card-brand').allInnerTexts()).every((brand) => brand === fixture.brand));
  await page.locator('#next-page').click();
  assert.match(await page.locator('#page-label').innerText(), /Page 2 of/);
  await page.locator('#previous-page').click();
  assert.match(await page.locator('#page-label').innerText(), /Page 1 of/);

  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(`${base}/?code=${encodeURIComponent(exactCode)}`);
  assert.match(await mobile.locator('#result-title').innerText(), /^[A-Z]{2}-[A-Z]\d{2}$/);
  await mobile.locator('#garment-sources > summary').click();
  await mobile.waitForFunction(() => document.getElementById('source-kicker').textContent === 'Exact recorded code');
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
  const scanRequests = [];
  scanPage.on('request', request => scanRequests.push(request.url()));
  await scanPage.goto(base);
  const photo = scanPage.locator('#label-photo');
  const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQioAAAAASUVORK5CYII=', 'base64');
  const upload = name => photo.setInputFiles({ name, mimeType: 'image/png', buffer: pixels });
  await upload('one.png');
  await scanPage.getByRole('heading', { name: 'FD-J05', exact: true }).waitFor();
  assert.equal(await scanPage.locator('#code-input').inputValue(), 'FD-J05-102');
  assert.equal(new URL(scanPage.url()).searchParams.get('code'), 'FD-J05-102');
  assert.equal(scanRequests.some(url => url.endsWith('/data/catalog.json')), false);
  await upload('two.png');
  await scanPage.locator('#scan-choices button').last().waitFor();
  assert.equal(await scanPage.locator('#code-input').inputValue(), 'FD-J05-102');
  await scanPage.locator('#scan-choices').getByRole('button', { name: 'GK-J05-102' }).click();
  await scanPage.getByRole('heading', { name: 'GK-J05', exact: true }).waitFor();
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
  const expectedModel = exactCode.split('-').slice(0, 2).join('-');
  assert.equal(await offlinePage.locator('#result-title').innerText(), expectedModel);
  await offlinePage.locator('#garment-sources > summary').click();
  await offlinePage.waitForFunction(() => document.getElementById('source-kicker').textContent === 'Catalog unavailable');
  assert.equal(await offlinePage.locator('#result-title').innerText(), expectedModel);
  assert.match(await offlinePage.locator('#source-description').innerText(), /could not be checked/);
  block = false;
  await offlinePage.getByRole('button', { name: 'Retry loading the catalog', exact: true }).click();
  await offlinePage.waitForFunction(() => document.getElementById('source-kicker').textContent === 'Exact recorded code');
  assert.equal(await offlinePage.locator('#result-title').innerText(), expectedModel);
  assert.deepEqual(pageErrors, []);
  console.log(`Browser checks passed: ${catalog.records.length} source records; exact, base, variant, absent, partial, invalid, history, filters, pagination, mobile, and failed-load recovery.`);
} finally {
  await browser?.close();
  server?.kill();
}
