import { blankFloor, openSquare, type Floor } from './plan';
import { despeck, dropThinLines, findDoors, inkMask, nameRooms, threshold, toGrid, type Label } from './trace';

/** One floor's picture, with any lettering the file itself carried. */
export interface Page { canvas: HTMLCanvasElement; labels: Label[] }

export interface TraceSettings { detail: number; darkness: number }

const LONG_SIDE = 1600;

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, g };
}

async function readImage(file: File): Promise<Page> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, LONG_SIDE / Math.max(image.width, image.height));
  const { canvas, g } = sheet(image.width * scale, image.height * scale);
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return { canvas, labels: [] };
}

async function readPdf(file: File): Promise<Page[]> {
  // The PDF reader is large, so it is only fetched when a PDF is chosen.
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const doc = await task.promise;
  const pages: Page[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, 8); n++) {
    const page = await doc.getPage(n);
    const flat = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: LONG_SIDE / Math.max(flat.width, flat.height) });
    const { canvas, g } = sheet(viewport.width, viewport.height);
    await page.render({ canvasContext: g, canvas, viewport }).promise;
    const words = (await page.getTextContent()).items.flatMap((item) => {
      if (!('str' in item) || !item.str.trim()) return [];
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const size = Math.hypot(item.transform[0], item.transform[1]) * viewport.scale;
      return [{ text: item.str.trim(), x, y: y - size * 0.35, width: item.width * viewport.scale, size }];
    });
    pages.push({ canvas, labels: joinWords(words).filter((l) => l.text.length <= 32 && /[a-z]|^\d{2,4}$/i.test(l.text)) });
  }
  await task.destroy();
  return pages;
}

type Word = Label & { width: number; size: number };

/** PDFs often split one room name into pieces; join pieces that sit on the same line. */
function joinWords(words: Word[]): Label[] {
  const lines: Word[] = [];
  for (const word of words.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const before = lines.find((l) => Math.abs(l.y - word.y) < word.size * 0.4 && word.x - (l.x + l.width) < word.size * 0.8 && word.x >= l.x);
    if (before) {
      before.text += ` ${word.text}`;
      before.width = word.x + word.width - before.x;
    } else lines.push({ ...word });
  }
  return lines.map((l) => ({ text: l.text.replace(/\s+/g, ' '), x: l.x + l.width / 2, y: l.y }));
}

export async function readFiles(files: File[]): Promise<Page[]> {
  const pages: Page[] = [];
  for (const file of files) {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) pages.push(...(await readPdf(file)));
    else pages.push(await readImage(file));
  }
  return pages.slice(0, 8);
}

/** Turns a plan page into a walkable floor: walls, doors and named rooms. */
export function traceFloor(page: Page, settings: TraceSettings, index: number): { floor: Floor; picture: HTMLCanvasElement; doors: number } {
  // A white margin keeps the outside of the building separate from its rooms.
  const pad = Math.round(Math.max(page.canvas.width, page.canvas.height) * 0.035);
  const { canvas, g } = sheet(page.canvas.width + pad * 2, page.canvas.height + pad * 2);
  g.drawImage(page.canvas, pad, pad);
  const { width: w, height: h } = canvas;
  const rgba = g.getImageData(0, 0, w, h).data;
  const level = Math.max(40, Math.min(245, threshold(rgba) + settings.darkness));
  const clean = dropThinLines(despeck(inkMask(rgba, level), w, h, Math.max(w, h) * 0.035), w, h);
  const cols = w >= h ? settings.detail : Math.max(12, Math.round((settings.detail * w) / h));
  const rows = w >= h ? Math.max(12, Math.round((settings.detail * h) / w)) : settings.detail;
  const floor = blankFloor(cols, rows, `Floor ${index + 1}`);
  toGrid(clean, w, h, cols, rows).forEach((v, i) => { if (v) floor.cells[i] = v; });
  const doors = findDoors(floor);
  nameRooms(floor, page.labels.map((l) => ({
    text: l.text,
    x: Math.max(1, Math.min(cols - 2, Math.floor(((l.x + pad) * cols) / w))),
    y: Math.max(1, Math.min(rows - 2, Math.floor(((l.y + pad) * rows) / h))),
  })), index + 1);
  return { floor, picture: canvas, doors };
}

export const startFor = (floors: Floor[]) => {
  const entrance = floors[0].places.find((p) => /entrance/i.test(p.name));
  const at = entrance ?? openSquare(floors[0]);
  return { floor: 0, x: at.x, y: at.y, heading: 1 };
};
