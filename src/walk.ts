import { DOOR, DX, DY, FLOOR, WALL, cellAt, connectorNear, roomAt, the, type Building, type Floor, type Walker } from './plan';

export const COMPASS = ['north', 'east', 'south', 'west'];

export type StepResult = { walker: Walker; event: 'step' | 'door' | 'bump' };

export function step(f: Floor, w: Walker, backwards = false): StepResult {
  const h = backwards ? (w.heading + 2) % 4 : w.heading;
  const x = w.x + DX[h], y = w.y + DY[h];
  const cell = cellAt(f, x, y);
  if (cell === WALL) return { walker: w, event: 'bump' };
  return { walker: { ...w, x, y }, event: cell === DOOR ? 'door' : 'step' };
}

export const turn = (w: Walker, quarter: 1 | -1): Walker => ({ ...w, heading: (w.heading + quarter + 4) % 4 });

/** What lies straight along a heading: how many clear steps, then a wall or a door. */
export function scan(f: Floor, w: Walker, heading: number) {
  for (let n = 1; ; n++) {
    const x = w.x + DX[heading] * n, y = w.y + DY[heading] * n;
    const cell = cellAt(f, x, y);
    if (cell !== FLOOR) {
      const beyond = cell === DOOR ? roomAt(f, x + DX[heading], y + DY[heading]) : null;
      return { kind: cell === DOOR ? ('door' as const) : ('wall' as const), steps: n - 1, x, y, beyond };
    }
  }
}

const count = (n: number) => `${n} step${n === 1 ? '' : 's'}`;

const describe = (s: ReturnType<typeof scan>): string => {
  if (s.kind === 'door') {
    const what = s.beyond ? `door to ${the(s.beyond)}` : 'door';
    return s.steps === 0 ? `${what} right there` : `${what} in ${count(s.steps)}`;
  }
  return s.steps === 0 ? 'wall' : `clear for ${count(s.steps)}`;
};

export const lookAround = (f: Floor, w: Walker): string =>
  ([['Ahead', 0], ['Left', 3], ['Right', 1]] as const)
    .map(([label, q]) => `${label}: ${describe(scan(f, w, (w.heading + q) % 4))}.`)
    .join(' ');

export function placeName(f: Floor, w: Walker): string {
  const link = connectorNear(f, w.x, w.y);
  if (link) return link.name;
  return cellAt(f, w.x, w.y) === DOOR ? 'Doorway' : (roomAt(f, w.x, w.y) ?? 'Open area');
}

export const whereAmI = (b: Building, w: Walker): string => {
  const f = b.floors[w.floor];
  const name = placeName(f, w);
  const spot = name === 'Doorway' ? 'in a doorway' : name === 'Open area' ? 'in an open area' : `${connectorNear(f, w.x, w.y) ? 'at' : 'in'} ${the(name)}`;
  return `${f.name}. You are ${spot}, facing ${COMPASS[w.heading]}.`;
};

/** A target seen from the walker: x to the right, z behind (negative is ahead), as Web Audio wants it. */
export function relative(w: Walker, x: number, y: number) {
  const dx = x - w.x, dy = y - w.y, right = (w.heading + 1) % 4;
  return { x: dx * DX[right] + dy * DY[right], z: -(dx * DX[w.heading] + dy * DY[w.heading]) };
}

export function pointing(w: Walker, x: number, y: number): string {
  const r = relative(w, x, y);
  if (!r.x && !r.z) return 'right here';
  const names = ['ahead', 'ahead to the right', 'to your right', 'behind to the right', 'behind you', 'behind to the left', 'to your left', 'ahead to the left'];
  const eighth = Math.round(Math.atan2(r.x, -r.z) / (Math.PI / 4));
  return `${names[(eighth + 8) % 8]}, about ${Math.round(Math.hypot(r.x, r.z))} steps in a straight line`;
}
