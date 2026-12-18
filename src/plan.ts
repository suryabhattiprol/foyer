export const FLOOR = 0, WALL = 1, DOOR = 2;

export type Kind = 'room' | 'spot' | 'stairs' | 'lift';
export interface Place { x: number; y: number; name: string; kind: Kind }
export interface Floor { name: string; w: number; h: number; cells: Uint8Array; places: Place[] }
export interface Walker { floor: number; x: number; y: number; heading: number } // 0 north, 1 east, 2 south, 3 west
export interface Building { name: string; floors: Floor[]; start: Walker }

export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export function blankFloor(w: number, h: number, name: string): Floor {
  const f: Floor = { name, w, h, cells: new Uint8Array(w * h), places: [] };
  for (let x = 0; x < w; x++) f.cells[x] = f.cells[(h - 1) * w + x] = WALL;
  for (let y = 0; y < h; y++) f.cells[y * w] = f.cells[y * w + w - 1] = WALL;
  return f;
}

/** Outside the map counts as wall. */
export const cellAt = (f: Floor, x: number, y: number): number =>
  x < 0 || y < 0 || x >= f.w || y >= f.h ? WALL : f.cells[y * f.w + x];

export interface Region { cells: number[]; exterior: boolean }

/** Areas of floor enclosed by walls and doors. The one that wraps around the building is marked exterior. */
export function regions(f: Floor): { of: Int32Array; list: Region[] } {
  const of = new Int32Array(f.w * f.h).fill(-1);
  const list: Region[] = [];
  for (let first = 0; first < f.cells.length; first++) {
    if (f.cells[first] !== FLOOR || of[first] >= 0) continue;
    const id = list.length, cells = [first];
    of[first] = id;
    for (let n = 0; n < cells.length; n++) {
      for (let d = 0; d < 4; d++) {
        const x = (cells[n] % f.w) + DX[d], y = Math.floor(cells[n] / f.w) + DY[d], j = y * f.w + x;
        if (cellAt(f, x, y) === FLOOR && of[j] < 0) { of[j] = id; cells.push(j); }
      }
    }
    list.push({ cells, exterior: false });
  }
  const corners = [f.w + 1, 2 * f.w - 2, (f.h - 2) * f.w + 1, (f.h - 1) * f.w - 2].map((i) => of[i]);
  for (const [id, region] of list.entries()) region.exterior = corners.filter((c) => c === id).length >= 3;
  return { of, list };
}

export function roomAt(f: Floor, x: number, y: number): string | null {
  if (cellAt(f, x, y) !== FLOOR) return null;
  const { of } = regions(f);
  const here = of[y * f.w + x];
  return f.places.find((p) => p.kind === 'room' && of[p.y * f.w + p.x] === here)?.name ?? null;
}

/** A square in the biggest indoor area, for a sensible starting point. */
export function openSquare(f: Floor): { x: number; y: number } {
  const best = regions(f).list.filter((r) => !r.exterior).sort((a, b) => b.cells.length - a.cells.length)[0];
  const middle = best?.cells[Math.floor(best.cells.length / 2)] ?? f.w + 1;
  return { x: middle % f.w, y: Math.floor(middle / f.w) };
}

/** Where to stand after jumping to a floor: by its stairs or lift, else in its biggest room. */
export function arrivalSquare(f: Floor): { x: number; y: number } {
  const link = f.places.find((p) => p.kind === 'stairs') ?? f.places.find((p) => p.kind === 'lift');
  return link && cellAt(f, link.x, link.y) === FLOOR ? { x: link.x, y: link.y } : openSquare(f);
}

/** The stairs or lift within one step of a square. */
export const connectorNear = (f: Floor, x: number, y: number): Place | undefined =>
  f.places.find((p) => (p.kind === 'stairs' || p.kind === 'lift') && Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1);

/** Where stairs or a lift lead: the same name on a neighbouring floor (stairs) or any floor (lift). */
export function exits(b: Building, floor: number, from: Place): { floor: number; place: Place }[] {
  const same = (p: Place) => p.kind === from.kind && p.name.toLowerCase() === from.name.toLowerCase();
  return b.floors.flatMap((f, i) => {
    if (i === floor || (from.kind === 'stairs' && Math.abs(i - floor) !== 1)) return [];
    const place = f.places.find(same);
    return place ? [{ floor: i, place }] : [];
  });
}

/** "the Library", but "Room 104" and "Stair A". */
export const the = (name: string): string => (/^(the |room |stair|floor )|\d/i.test(name) ? name : `the ${name}`);

const MARKS = '.|+';
const KINDS: Kind[] = ['room', 'spot', 'stairs', 'lift'];

/** A whole building as text that fits in a link or a file, so it can be shared without a server. */
export function encodeBuilding(b: Building): string {
  const floors = b.floors.map((f) => {
    let rle = '';
    for (let i = 0, run = 1; i < f.cells.length; i++, run++) {
      if (f.cells[i + 1] !== f.cells[i]) { rle += run.toString(36) + MARKS[f.cells[i]]; run = 0; }
    }
    return [f.name, f.w, f.h, rle, f.places.map((p) => [p.x, p.y, p.name, KINDS.indexOf(p.kind)])];
  });
  const json = JSON.stringify([b.name, floors, [b.start.floor, b.start.x, b.start.y, b.start.heading]]);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeBuilding(text: string): Building | null {
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const [name, floors, s] = JSON.parse(new TextDecoder().decode(bytes));
    const out: Floor[] = (floors as [string, number, number, string, [number, number, string, number][]][]).map(([fname, w, h, rle, places]) => {
      if (!(w >= 3 && h >= 3 && w <= 160 && h <= 160)) throw new Error('size');
      const cells = new Uint8Array(w * h);
      let i = 0;
      for (const [, run, mark] of rle.matchAll(/([0-9a-z]+)([.|+])/g)) {
        const n = parseInt(run, 36);
        cells.fill(MARKS.indexOf(mark), i, i + n);
        i += n;
      }
      if (i !== w * h) throw new Error('length');
      return { name: String(fname), w, h, cells, places: places.map(([x, y, n, k]) => ({ x, y, name: String(n), kind: KINDS[k] ?? 'spot' })) };
    });
    if (!out.length || !out[s[0]]) return null;
    return { name: String(name), floors: out, start: { floor: s[0], x: s[1], y: s[2], heading: s[3] } };
  } catch {
    return null;
  }
}
