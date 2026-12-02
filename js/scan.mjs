import { decodeModel, normalizeCode } from './lookup.mjs?v=model-20261202';

const OCR_ROOT = 'https://cdn.jsdelivr.net/npm/';
const OCR_DIST = OCR_ROOT + 'tesseract.js@6.0.1/dist/';
let loadingOCR;

function loadOCR() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (loadingOCR) return loadingOCR;
  loadingOCR = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = OCR_DIST + 'tesseract.min.js';
    script.onload = () => globalThis.Tesseract ? resolve(globalThis.Tesseract) : reject(new Error('OCR unavailable'));
    script.onerror = () => { script.remove(); reject(new Error('OCR unavailable')); };
    document.head.append(script);
  }).finally(() => { loadingOCR = null; });
  return loadingOCR;
}

export function readProductCodes(text) {
  const codes = new Set();
  if (typeof text !== 'string') return [];
  const lines = text.normalize('NFKC').toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[ \t]*-[ \t]*\r?\n(?=[ \t]*\d)/g, '-')
    .split(/\r?\n/);
  for (const line of lines) {
    const matches = line.matchAll(/(?<![A-Z0-9-])[A-Z]{2}(?:\s*-\s*|\s*)[A-Z]\d{2}(?:\s*-\s*|\s*)\d{3}(?:(?:\s*-\s*)[A-Z0-9]{1,12}){0,4}(?![A-Z0-9]|\s*-)/g);
    for (const [candidate] of matches) {
      // OCR may erase spaces around hyphens or insert spaces between code groups.
      const parsed = normalizeCode(candidate.replace(/\s+/g, ''));
      if (parsed.valid && parsed.kind === 'product') codes.add(parsed.normalized);
    }
  }
  return [...codes];
}

export function readLabelCodes(text) {
  if (typeof text !== 'string') return [];
  const full = readProductCodes(text);
  const fullModels = new Set(full.map(code => decodeModel(normalizeCode(code)).modelKey));
  const models = text.split(/\r?\n/).map(line => normalizeCode(line.trim()));
  return [...new Set([...full, ...models
    .filter(parsed => parsed.valid && parsed.kind === 'model' && !fullModels.has(parsed.normalized))
    .map(parsed => parsed.normalized)])];
}

// If sparse OCR misses a close-up, try the center as a high-contrast single line.
async function centerStrip(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const w = bitmap.width, h = bitmap.height;
    const band = Math.max(1, Math.round(h * 0.48));
    const canvas = document.createElement('canvas');
    const scale = Math.min(1800 / w, 2);
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(band * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.filter = 'grayscale(1) contrast(1.6)';
    ctx.drawImage(bitmap, 0, Math.floor((h - band) / 2), w, band, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export function setupCodeScanner({ button, photo, input, status, choices, onDetected }) {
  let inputRevision = 0;
  input.addEventListener('input', () => { inputRevision++; choices.replaceChildren(); });
  const openCode = (code) => {
    choices.replaceChildren();
    onDetected(code);
    status.textContent = 'Scanned ' + code + '.';
  };
  button.addEventListener('click', () => photo.click());
  photo.addEventListener('change', async () => {
    const file = photo.files[0];
    photo.value = '';
    if (!file) return;
    const originalCode = input.value;
    const originalRevision = inputRevision;
    let worker;
    let timer;
    let expired = false;
    button.disabled = true;
    choices.replaceChildren();
    status.textContent = 'Reading the serial…';
    const findCodes = async () => {
      const ocr = await loadOCR();
      if (expired) return [];
      const created = await ocr.createWorker('eng', 1, {
        workerPath: OCR_DIST + 'worker.min.js',
        corePath: OCR_ROOT + 'tesseract.js-core@6.0.0',
        langPath: OCR_ROOT + '@tesseract.js-data/eng@1.0.0/4.0.0_best_int',
        errorHandler: () => {},
      });
      if (expired) {
        await created.terminate().catch(() => {});
        return [];
      }
      worker = created;
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      const result = await worker.recognize(file);
      const codes = readLabelCodes(result.data.text);
      if (codes.length || expired) return codes;
      const strip = await centerStrip(file).catch(() => null);
      if (!strip || expired) return [];
      await worker.setParameters({ tessedit_pageseg_mode: '7' });
      const closeup = await worker.recognize(strip);
      return readLabelCodes(closeup.data.text);
    };

    try {
      const codes = await Promise.race([findCodes(), new Promise((_, reject) => {
        timer = setTimeout(() => { expired = true; reject(new Error('Scan timed out')); }, 35000);
      })]);
      if (!codes.length) {
        status.textContent = 'No serial found. Try a close-up with the full code centered, or type it in.';
      } else if (inputRevision !== originalRevision || input.value !== originalCode || codes.length > 1) {
        status.textContent = codes.length > 1 ? 'More than one serial found. Choose the one on your tag.' : 'Serial found. Tap it to use it instead of your current entry.';
        for (const code of codes.slice(0, 12)) {
          const choice = document.createElement('button');
          choice.type = 'button';
          choice.className = 'example-button';
          choice.textContent = code;
          choice.addEventListener('click', () => openCode(code));
          choices.append(choice);
        }
      } else {
        openCode(codes[0]);
      }
    } catch {
      status.textContent = 'Couldn’t read this photo. Try another photo or type the serial.';
    } finally {
      clearTimeout(timer);
      if (worker) void worker.terminate().catch(() => {});
      button.disabled = false;
    }
  });
}
