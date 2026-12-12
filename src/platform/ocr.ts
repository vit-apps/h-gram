/**
 * On-device Hebrew OCR (tesseract.js 7, self-hosted under ./ocr/, see
 * scripts/fetch-ocr-assets.mjs). Used only by the parents' photo screen.
 * tesseract.js is loaded with a dynamic import so it never weighs on the game
 * bundle, and the worker is terminated after every recognition (memory).
 *
 * Rejects with OcrError on failure; the caller shows a Hebrew message.
 */

export class OcrError extends Error {
  override readonly name = 'OcrError';
}

export const OCR_MAX_SIDE = 2000;

/** Scale (w,h) down so the longer side is at most `max`; never scales up. */
export function fitWithin(w: number, h: number, max: number = OCR_MAX_SIDE): { w: number; h: number } {
  const longest = Math.max(w, h);
  if (longest <= max) return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  const k = max / longest;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/**
 * In place: RGBA -> grayscale, then stretch the 1st..99th percentile of the
 * brightness histogram to 0..255 (flattens faint paper/pencil photos).
 */
export function grayscaleStretch(rgba: Uint8ClampedArray): void {
  const hist = new Uint32Array(256);
  const n = rgba.length >> 2;
  for (let i = 0; i < rgba.length; i += 4) {
    const g = (rgba[i]! * 299 + rgba[i + 1]! * 587 + rgba[i + 2]! * 114) / 1000 | 0;
    rgba[i] = g;
    hist[g]!++;
  }
  const cut = n * 0.01;
  let lo = 0;
  let acc = 0;
  while (lo < 255 && acc + hist[lo]! <= cut) acc += hist[lo++]!;
  let hi = 255;
  acc = 0;
  while (hi > 0 && acc + hist[hi]! <= cut) acc += hist[hi--]!;
  const range = hi - lo;
  for (let i = 0; i < rgba.length; i += 4) {
    const g = range < 8 ? rgba[i]! : Math.max(0, Math.min(255, Math.round(((rgba[i]! - lo) * 255) / range)));
    rgba[i] = rgba[i + 1] = rgba[i + 2] = g;
    rgba[i + 3] = 255;
  }
}

/** Overall progress 0..1 across tesseract's phases (loading is quick, recognizing is the bulk). */
export function mapOcrProgress(status: string, p: number): number | null {
  const x = Math.max(0, Math.min(1, p));
  switch (status) {
    case 'loading tesseract core': return 0.1 * x;
    case 'loading language traineddata': return 0.1 + 0.15 * x;
    case 'initializing api': return 0.25 + 0.05 * x;
    case 'recognizing text': return 0.3 + 0.7 * x;
    default: return null;
  }
}

/** Downscale + grayscale + contrast-stretch on a canvas. Falls back to the original blob. */
export async function preprocessImage(image: Blob): Promise<Blob> {
  try {
    if (typeof createImageBitmap !== 'function') return image;
    const bmp = await createImageBitmap(image, { imageOrientation: 'from-image' });
    const { w, h } = fitWithin(bmp.width, bmp.height);
    const canvas: HTMLCanvasElement | OffscreenCanvas =
      typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) { bmp.close?.(); return image; }
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const data = ctx.getImageData(0, 0, w, h);
    grayscaleStretch(data.data);
    ctx.putImageData(data, 0, 0);
    if ('convertToBlob' in canvas) return await canvas.convertToBlob({ type: 'image/png' });
    return await new Promise<Blob>((resolve, reject) =>
      (canvas as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'));
  } catch {
    return image;
  }
}

export async function recognizeHebrew(image: Blob, onProgress?: (p: number) => void): Promise<string> {
  let worker: { recognize(img: Blob): Promise<{ data: { text: string } }>; terminate(): Promise<unknown> } | undefined;
  try {
    onProgress?.(0);
    const [{ createWorker }, prepared] = await Promise.all([import('tesseract.js'), preprocessImage(image)]);
    let last = 0;
    worker = await createWorker('heb', 1, {
      workerPath: './ocr/worker.min.js',
      corePath: './ocr/',
      langPath: './ocr/',
      cacheMethod: 'none', // the model is already local (and cached by the service worker)
      logger: (m: { status: string; progress: number }) => {
        const p = mapOcrProgress(m.status, m.progress);
        if (p !== null && p >= last) { last = p; onProgress?.(p); }
      },
    });
    const { data } = await worker.recognize(prepared);
    onProgress?.(1);
    return data.text.trim();
  } catch (e) {
    throw new OcrError(e instanceof Error ? e.message : String(e));
  } finally {
    try { await worker?.terminate(); } catch { /* ignore */ }
  }
}
