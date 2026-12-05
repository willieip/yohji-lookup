import { archiveRecords } from './archive.mjs';
import { normalizeCode, findMatches, getCodeHints, decodeModel, readHistory, saveHistory, clearHistory, vintageStatus, getSeasonCandidates, compareCareTagSeasons } from './lookup.mjs?v=care-20261202';
import { setupCodeScanner } from './scan.mjs?v=scan-20261202';

const $ = (id) => document.getElementById(id);
const seasonChartCells = [...document.querySelectorAll('#season-reference td')].map(cell => cell.textContent);
const state = { records: null, error: false, parsed: null };
let storage;
try { storage = window.localStorage; } catch { storage = null; }

function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function httpsURL(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function externalLink(url, className, label) {
  const node = element('a', className, label);
  const safe = httpsURL(url);
  if (safe) {
    node.href = safe.href;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
  }
  return node;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
    : 'Date unavailable';
}

function imageFor(record, eager = false) {
  const frame = element('div', 'product-image');
  const safe = httpsURL(record.imageUrl);
  if (!safe) {
    frame.append(element('span', 'image-fallback', 'Photograph unavailable'));
    return frame;
  }
  if (safe.hostname === 'cdn.shopify.com' || safe.hostname === 'theshopyohjiyamamoto.com') safe.searchParams.set('width', '640');
  const img = element('img');
  img.src = safe.href;
  img.alt = record.title;
  img.loading = eager ? 'eager' : 'lazy';
  img.decoding = 'async';
  img.width = 640;
  img.height = 800;
  img.addEventListener('error', () => frame.replaceChildren(element('span', 'image-fallback', 'Photograph unavailable')), { once: true });
  frame.append(img);
  return frame;
}

function actionButton(label, className, action) {
  const button = element('button', className, label);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

const MATCH_LABELS = { exact: 'Exact recorded code', style: 'Product code match', 'variant-unconfirmed': 'Variant unconfirmed' };

function resultCard({ record, matchType }, index) {
  const card = element('article', 'result-card');
  const photoLink = externalLink(record.sourceUrl, '', '');
  photoLink.setAttribute('aria-label', `View ${record.title} at the original source`);
  photoLink.append(imageFor(record, index < 2));
  const detail = element('div', 'result-detail');
  detail.append(element('span', `match-badge${matchType === 'variant-unconfirmed' ? ' unconfirmed' : ''}`, MATCH_LABELS[matchType]), element('p', 'card-code', record.productCode || record.code), element('h3', '', record.title), element('p', 'card-brand', record.brand || 'Brand line unspecified'));
  const sourceLabel = record.sourceType === 'runway' ? 'View runway details ↗' : 'View original listing ↗';
  detail.append(externalLink(record.sourceUrl, 'result-source-link', sourceLabel));
  detail.append(element('p', 'record-source', record.sourceType
    ? record.sourceName
    : `${record.sourceName || 'Official shop'} · Last seen ${formatDate(record.lastSeenAt)}`));
  if (matchType === 'variant-unconfirmed') {
    detail.append(element('p', 'record-source', 'Age unverified for the suffix you entered.'));
  } else {
    const vintage = vintageStatus(record);
    const line = element('p', 'record-source');
    line.append(element('strong', '', vintage.label), document.createTextNode(` · ${vintage.detail}`));
    detail.append(line);
  }
  const codes = [...new Set([record.productCode, ...(record.variantCodes || [])].filter(Boolean))];
  if (codes.length) {
    const disclosure = element('details', 'record-variants');
    disclosure.append(element('summary', '', `${codes.length} recorded product number${codes.length === 1 ? '' : 's'}`));
    const list = element('ul', 'variant-list');
    for (const code of codes) {
      const li = element('li');
      const codeNode = element(code === state.parsed?.normalized ? 'strong' : 'span', '', code);
      li.append(codeNode);
      list.append(li);
    }
    disclosure.append(list);
    detail.append(disclosure);
  }
  card.append(photoLink, detail);
  return card;
}

function renderHistory(codes = readHistory(storage)) {
  $('history-list').replaceChildren(...codes.map((code) => actionButton(code, 'history-button', () => submitCode(code))));
  $('history-section').hidden = codes.length === 0;
  $('clear-history').hidden = codes.length === 0;
}

function updateAddress(code, push = true) {
  const url = new URL(location.href);
  url.searchParams.set('code', code);
  url.hash = '';
  if (url.href !== location.href) {
    try { window.history[push ? 'pushState' : 'replaceState']({}, '', url); } catch { /* Lookup also works without URL history. */ }
  }
}

function renderClues(parsed) {
  const hints = getCodeHints(parsed);
  const grid = element('dl', 'clue-grid');
  const model = decodeModel(parsed);
  const [line, , category] = parsed.prefix;
  const fields = [
    [`Line · ${line}`, hints.brand || 'Not mapped'],
    [`Category · ${category}`, hints.itemType || 'Not mapped'],
    ...(model ? [['Pattern number', model.modelNumber]] : []),
    ...(model?.materialCode ? [['Fabric code', model.materialCode]] : []),
    ...(parsed.suffix.length ? [['Variant suffix', parsed.suffix.join('-')]] : []),
  ];
  for (const [label, value] of fields) {
    const group = element('div');
    group.append(element('dt', '', label), element('dd', '', value));
    grid.append(group);
  }
  $('clue-content').replaceChildren(grid);
  $('code-clues').hidden = false;
  $('fabric-note').hidden = !model?.materialCode;
}

function renderSeasonClue(parsed) {
  const { seasonCode } = getCodeHints(parsed);
  const dates = getSeasonCandidates(seasonChartCells, seasonCode);
  const clue = $('season-clue');
  const note = $('season-note');
  clue.hidden = !seasonCode;
  note.hidden = !seasonCode;
  if (!seasonCode) return;
  clue.replaceChildren(element('strong', '', `Season letter ${seasonCode}: `),
    dates.length ? dates.join(' · ') : 'not listed in the reference chart');
  note.replaceChildren('Reference chart clues only. The letter is reused.');
  if (parsed.prefix.startsWith('YT')) {
    note.append(' Y’s also used YT in ',
      externalLink('https://www.yohjiyamamoto.co.jp/collection/ys/resort-2021-ys/', '', 'Resort 2021'),
      ' and ',
      externalLink('https://www.yohjiyamamoto.co.jp/collection/ys/resort-2025/', '', 'Resort 2025'), '.');
  }
}

function renderCareTagResult() {
  const result = $('care-tag-result');
  const size = $('tag-size').value;
  const symbols = $('tag-symbols').value;
  result.hidden = !size && !symbols;
  if (result.hidden || !state.parsed) return;
  const { seasonCode } = getCodeHints(state.parsed);
  const dates = getSeasonCandidates(seasonChartCells, seasonCode);
  const consistent = compareCareTagSeasons(dates, { size, symbols });
  result.textContent = consistent.length
    ? `Consistent with your tag clues: ${consistent.join(' · ')}. Not a confirmed date.`
    : 'None of the listed chart dates fit these clues. The chart is incomplete; other releases remain possible.';
}

function renderResult() {
  const parsed = state.parsed;
  if (!parsed) { $('results').hidden = true; return; }
  const model = decodeModel(parsed);
  $('results').hidden = false;
  $('query-code').textContent = parsed.normalized;
  $('result-kicker').textContent = model ? 'Model number' : 'Label clues only';
  $('result-title').textContent = model ? model.modelKey : 'Add the model digits.';
  $('result-description').textContent = model
    ? ''
    : 'Three letters can suggest a line and garment type. Add the two model digits to get the model number.';
  $('result-status').textContent = model ? `Model number: ${model.modelKey}` : 'Label clues only.';
  $('label-details').open = !model;
  renderSeasonClue(parsed);
  $('care-tag').hidden = !model;
  $('care-tag').open = false;
  $('tag-size').value = '';
  $('tag-symbols').value = '';
  renderCareTagResult();
  renderClues(parsed);
  renderSourceResult();
  if (parsed.kind === 'product' && !state.records && !state.error) loadCatalog();
}

function renderSourceResult() {
  const sources = $('garment-sources');
  const status = $('source-status');
  const grid = $('result-grid');
  const actions = $('result-actions');
  sources.hidden = true;
  status.textContent = '';
  grid.replaceChildren();
  actions.replaceChildren();
  if (state.parsed?.kind !== 'product') return;

  if (state.error) {
    sources.hidden = false;
    status.textContent = 'Garment records could not be checked.';
    actions.append(actionButton('Retry garment search', 'button-secondary', loadCatalog));
    return;
  }
  if (!state.records) {
    sources.hidden = false;
    status.textContent = 'Checking garment records…';
    return;
  }

  const { type, matches } = findMatches(state.records, state.parsed);
  if (!matches.length) return;
  sources.hidden = false;
  status.textContent = type === 'variant-unconfirmed'
    ? 'Related garment records'
    : matches.length === 1 ? 'Matching garment' : `Matching garments (${matches.length})`;
  let shown = 0;
  function showMore() {
    const next = matches.slice(shown, shown + 12);
    grid.append(...next.map((match, index) => resultCard(match, shown + index)));
    shown += next.length;
    actions.replaceChildren();
    if (shown < matches.length) {
      actions.append(actionButton(`Show more records (${matches.length - shown} remaining)`, 'button-secondary', showMore));
    }
  }
  showMore();
}

function submitCode(value, { updateURL = true, focus = true, save = true } = {}) {
  const parsed = normalizeCode(value);
  $('code-error').hidden = parsed.valid;
  $('code-input').setAttribute('aria-invalid', String(!parsed.valid));
  if (!parsed.valid) {
    $('code-error').textContent = parsed.error;
    $('results').hidden = true;
    state.parsed = null;
    $('result-status').textContent = parsed.error;
    if (updateURL) {
      const url = new URL(location.href);
      url.searchParams.delete('code');
      if (url.href !== location.href) {
        try { window.history.pushState({}, '', url); } catch { /* Validation does not depend on URL history. */ }
      }
    }
    if (focus) $('code-input').focus();
    return;
  }
  $('code-input').value = parsed.normalized;
  state.parsed = parsed;
  if (updateURL) updateAddress(parsed.normalized);
  if (save) renderHistory(saveHistory(storage, parsed.normalized));
  renderResult();
  if (focus) {
    $('result-title').focus({ preventScroll: true });
    $('results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  }
}

function validateCatalog(data) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.records) || !data.records.length) throw new Error('Catalog schema missing.');
  const records = data.records.filter((record) => {
    const parsed = normalizeCode(record?.code);
    return parsed.valid && parsed.kind === 'product' && !parsed.suffix.length && typeof record.title === 'string' && record.title.length > 0 && httpsURL(record.sourceUrl);
  });
  // A malformed snapshot must not turn a partial validation into false no-match results.
  if (records.length !== data.records.length) throw new Error('Catalog contains invalid records.');
  return records.map((record) => ({
    ...record,
    variantCodes: Array.isArray(record.variantCodes) ? record.variantCodes.filter((code) => typeof code === 'string') : [],
  }));
}

let catalogRequest = null;
async function loadCatalog() {
  if (catalogRequest) return catalogRequest;
  state.error = false;
  renderSourceResult();
  catalogRequest = Promise.resolve().then(async () => {
    let timeout;
    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), 30000);
      const response = await fetch(new URL('../data/catalog.json', import.meta.url), { cache: 'no-cache', signal: controller.signal });
      if (!response.ok) throw new Error(`Catalog response ${response.status}`);
      const data = await response.json();
      const records = [...validateCatalog(data), ...validateCatalog({ schemaVersion: 1, records: archiveRecords })];
      state.records = records;
    } catch {
      state.error = true;
    } finally {
      clearTimeout(timeout);
      catalogRequest = null;
      renderSourceResult();
    }
  });
  return catalogRequest;
}

setupCodeScanner({ button: $('scan-code'), photo: $('label-photo'), input: $('code-input'), status: $('scan-status'), choices: $('scan-choices'), onDetected: submitCode });
$('tag-size').addEventListener('change', renderCareTagResult);
$('tag-symbols').addEventListener('change', renderCareTagResult);
$('lookup-form').addEventListener('submit', (event) => { event.preventDefault(); submitCode($('code-input').value); });
$('code-input').addEventListener('input', () => { $('code-error').hidden = true; $('code-input').removeAttribute('aria-invalid'); });
$('clear-history').addEventListener('click', () => renderHistory(clearHistory(storage)));
window.addEventListener('popstate', () => {
  const code = new URL(location.href).searchParams.get('code');
  if (code) submitCode(code, { updateURL: false, focus: false, save: false });
  else { state.parsed = null; $('code-input').value = ''; $('code-error').hidden = true; $('code-input').removeAttribute('aria-invalid'); renderResult(); }
});
renderHistory();
const initialCode = new URL(location.href).searchParams.get('code');
if (initialCode) submitCode(initialCode, { updateURL: false, focus: false });
const exampleCodes = ['FD-J05-102', 'HC-C23-100', 'FD-J05'];
$('example-buttons').replaceChildren(...exampleCodes.map((code) => actionButton(code, 'example-button', () => submitCode(code))));
$('examples').hidden = false;
