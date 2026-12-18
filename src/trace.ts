import { DOOR, FLOOR, WALL, regions, type Floor, type Kind } from './plan';

/** Picks the grey level that best separates ink from paper (Otsu's method). */
export function threshold(rgba: Uint8ClampedArray): number {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < rgba.length; i += 4) hist[grey(rgba, i)]++;
  const total = rgba.length / 4;
  const sum = hist.reduce((s, n, v) => s + n * v, 0);
  let below = 0, belowSum = 0, best = 0, at = 128;
  for (let v = 0; v < 256; v++) {
    below += hist[v];
    belowSum += v * hist[v];
    if (!below || below === total) continue;
    const gap = belowSum / below - (sum - belowSum) / (total - below);
    const score = below * (total - below) * gap * gap;
    if (score > best) { best = score; at = v + 1; }
  }
  return at;
}

function grey(d: Uint8ClampedArray, i: number): number {
  const a = d[i + 3] / 255;
  return Math.round((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * a + 255 * (1 - a));
}

export const inkMask = (rgba: Uint8ClampedArray, level: number): Uint8Array =>
  Uint8Array.from({ length: rgba.length / 4 }, (_, i) => (grey(rgba, i * 4) < level ? 1 : 0));

/** Removes marks too small to be walls, such as lettering and symbols. */
export function despeck(mask: Uint8Array, w: number, h: number, minSide: number): Uint8Array {
  const out = mask.slice(), seen = new Uint8Array(mask.length), stack: number[] = [];
  for (let first = 0; first < mask.length; first++) {
    if (!mask[first] || seen[first]) continue;
    const part = [first];
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    seen[first] = 1;
    stack.push(first);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          const j = ny * w + nx;
          if (mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); part.push(j); }
        }
      }
    }
    if (Math.max(x1 - x0, y1 - y0) < minSide) for (const i of part) out[i] = 0;
  }
  return out;
}

/** Drops hairlines (door swings, furniture, dimension lines) when the plan has thicker walls. */
export function dropThinLines(mask: Uint8Array, w: number, h: number): Uint8Array {
  const pass = (src: Uint8Array, want: number) => src.map((v, i) => {
    const x = i % w, y = (i - x) / w;
    const hit = (x > 0 && src[i - 1] === want) || (x < w - 1 && src[i + 1] === want) || (y > 0 && src[i - w] === want) || (y < h - 1 && src[i + w] === want);
    return hit ? want : v;
  });
  const opened = pass(pass(mask, 0), 1);
  const ink = (m: Uint8Array) => m.reduce((n, v) => n + v, 0);
  return ink(opened) > ink(mask) * 0.45 ? opened : mask;
}

export function toGrid(mask: Uint8Array, w: number, h: number, cols: number, rows: number): Uint8Array {
  const dark = new Uint32Array(cols * rows), total = new Uint32Array(cols * rows);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cell = Math.floor((y * rows) / h) * cols + Math.floor((x * cols) / w);
      total[cell]++;
      dark[cell] += mask[y * w + x];
    }
  }
  return Uint8Array.from(dark, (n, i) => (total[i] && n / total[i] > 0.14 ? WALL : FLOOR));
}

/** A short gap in a long straight wall, with open floor either side of it, is a door. */
export function findDoors(f: Floor, widest = Math.max(4, Math.round(Math.max(f.w, f.h) * 0.085))): number {
  let doors = 0;
  for (const [along, across, lines, length] of [[1, f.w, f.h, f.w], [f.w, 1, f.w, f.h]]) {
    for (let line = 1; line < lines - 1; line++) {
      const at = (n: number) => line * across + n * along;
      for (let n = 2; n < length - 2; n++) {
        if (f.cells[at(n)] !== FLOOR || f.cells[at(n - 1)] !== WALL || f.cells[at(n - 2)] !== WALL) continue;
        let end = n;
        while (end < length - 2 && f.cells[at(end)] === FLOOR && end - n <= widest) end++;
        const gap = end - n;
        if (gap > widest || f.cells[at(end)] !== WALL || f.cells[at(end + 1)] !== WALL) continue;
        const open = Array.from({ length: gap }, (_, i) => at(n + i)).every((i) => f.cells[i - across] === FLOOR && f.cells[i + across] === FLOOR);
        if (!open) continue;
        // A hallway also looks like a gap: two walls end where other walls run straight across them.
        const crossed = (i: number) => f.cells[i - across] === WALL && f.cells[i + across] === WALL;
        if (crossed(at(n - 1)) && crossed(at(end))) continue;
        for (let i = n; i < end; i++) f.cells[at(i)] = DOOR;
        doors++;
      }
    }
  }
  return doors;
}

export interface Label { x: number; y: number; text: string }

export const kindOf = (text: string): Kind =>
  /stair/i.test(text) ? 'stairs' : /elevator|\blift\b/i.test(text) ? 'lift' : /entrance|exit|fountain|desk/i.test(text) ? 'spot' : 'room';

/** Names rooms from the plan's own lettering, and numbers any enclosed room left without a name. */
export function nameRooms(f: Floor, labels: Label[], floorNumber: number): void {
  const { of, list } = regions(f);
  const named = new Set<number>();
  for (const label of labels) {
    let { x, y } = label;
    // Lettering can sit on a wall square; move it to the nearest open one.
    for (let r = 1; r <= 3 && f.cells[y * f.w + x] !== FLOOR; r++) {
      const near = [[r, 0], [-r, 0], [0, r], [0, -r]].find(([dx, dy]) => f.cells[(y + dy) * f.w + x + dx] === FLOOR);
      if (near) { x += near[0]; y += near[1]; }
    }
    const region = of[y * f.w + x];
    if (region === undefined || region < 0 || list[region].exterior) continue;
    const text = /^\d+[A-Z]?$/.test(label.text) ? `Room ${label.text}` : label.text;
    const kind = kindOf(text);
    if (kind === 'room' && named.has(region)) continue;
    if (kind === 'room') named.add(region);
    f.places.push({ x, y, name: text, kind });
  }
  let n = 1;
  for (const [id, region] of list.entries()) {
    if (region.exterior || named.has(id) || region.cells.length < 12) continue;
    const middle = region.cells[Math.floor(region.cells.length / 2)];
    f.places.push({ x: middle % f.w, y: Math.floor(middle / f.w), name: `Room ${floorNumber * 100 + n++}`, kind: 'room' });
  }
}
