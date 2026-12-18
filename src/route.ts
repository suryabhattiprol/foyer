import { DOOR, DX, DY, WALL, cellAt, exits, roomAt, the, type Building, type Walker } from './plan';

export interface Spot { floor: number; x: number; y: number }

/**
 * Shortest walk to the goal through every floor, preferring fewer turns.
 * A step costs 2, a quarter turn 1, a flight of stairs 16 and a lift ride 24.
 */
export function findRoute(b: Building, from: Walker, goal: Spot, noStairs = false): Spot[] | null {
  const offset: number[] = [];
  let size = 0;
  for (const f of b.floors) { offset.push(size); size += f.w * f.h; }
  const cost = new Int32Array(size * 4).fill(1e9), back = new Int32Array(size * 4).fill(-1);
  const buckets: number[][] = [];
  const spots: Spot[] = [];
  const push = (floor: number, x: number, y: number, h: number, c: number, prev: number) => {
    const at = offset[floor] + y * b.floors[floor].w + x, k = at * 4 + h;
    if (c >= cost[k]) return;
    cost[k] = c;
    back[k] = prev;
    spots[at] = { floor, x, y };
    (buckets[c] ??= []).push(k);
  };
  push(from.floor, from.x, from.y, from.heading, 0, -1);
  for (let c = 0; c < buckets.length; c++) {
    for (const k of buckets[c] ?? []) {
      if (cost[k] !== c) continue;
      const h = k % 4, { floor, x, y } = spots[(k - h) / 4];
      if (floor === goal.floor && x === goal.x && y === goal.y) {
        const path: Spot[] = [];
        for (let at = k; at >= 0; at = back[at]) {
          const s = spots[Math.floor(at / 4)];
          if (path[0] !== s) path.unshift(s);
        }
        return path;
      }
      const f = b.floors[floor];
      push(floor, x, y, (h + 1) % 4, c + 1, k);
      push(floor, x, y, (h + 3) % 4, c + 1, k);
      if (cellAt(f, x + DX[h], y + DY[h]) !== WALL) push(floor, x + DX[h], y + DY[h], h, c + 2, k);
      for (const link of f.places) {
        if (link.x !== x || link.y !== y || (link.kind !== 'stairs' && link.kind !== 'lift')) continue;
        if (noStairs && link.kind === 'stairs') continue;
        for (const e of exits(b, floor, link)) {
          push(e.floor, e.place.x, e.place.y, h, c + (link.kind === 'lift' ? 24 : 16), k);
        }
      }
    }
  }
  return null;
}

export const turnWords = (from: number, to: number): string =>
  ['', 'Turn right', 'Turn around', 'Turn left'][(to - from + 4) % 4];

export const headingOf = (a: Spot, b: Spot): number => DX.findIndex((dx, d) => dx === b.x - a.x && DY[d] === b.y - a.y);

/** Spoken directions: one sentence for each straight stretch or change of floor. */
export function directions(b: Building, path: Spot[], heading: number, goalName: string): string[] {
  const lines: string[] = [];
  for (let i = 0; i < path.length - 1; ) {
    const here = path[i], next = path[i + 1];
    if (next.floor !== here.floor) {
      const link = b.floors[here.floor].places.find((p) => p.x === here.x && p.y === here.y && (p.kind === 'stairs' || p.kind === 'lift'))!;
      let j = i + 1;
      while (j + 1 < path.length && path[j + 1].floor !== path[j].floor) j++;
      const way = path[j].floor > here.floor ? 'up' : 'down';
      lines.push(`Take ${link.kind === 'lift' ? the(link.name) : `the stairs, ${link.name},`} ${way} to ${b.floors[path[j].floor].name}.`);
      i = j;
      continue;
    }
    const h = headingOf(here, next), f = b.floors[here.floor];
    let j = i + 1;
    const notes: string[] = [];
    while (true) {
      const at = path[j];
      if (cellAt(f, at.x, at.y) === DOOR && cellAt(f, path[j - 1].x, path[j - 1].y) !== DOOR) {
        const beyond = path.slice(j + 1).find((s) => cellAt(f, s.x, s.y) !== DOOR);
        const room = beyond && roomAt(f, beyond.x, beyond.y);
        notes.push(room ? `through the door into ${the(room)} at step ${j - i}` : `through a door at step ${j - i}`);
      }
      const after = path[j + 1];
      if (!after || after.floor !== at.floor || headingOf(at, after) !== h) break;
      j++;
    }
    const turn = turnWords(heading, h);
    const walk = `${turn ? 'walk' : 'Walk'} ${j - i} step${j - i === 1 ? '' : 's'}`;
    lines.push(`${turn ? `${turn}, then ` : ''}${walk}${notes.length ? `, ${notes.join(', ')}` : ''}.`);
    heading = h;
    i = j;
  }
  lines.push(`${the(goalName).replace(/^t/, 'T')} is here.`);
  return lines;
}
