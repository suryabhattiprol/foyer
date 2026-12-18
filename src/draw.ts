import { DOOR, FLOOR, WALL, regions, type Building, type Floor, type Walker } from './plan';
import type { Spot } from './route';

export const FLOOR_COLORS = ['#0f766e', '#1d4ed8', '#7e22ce', '#b45309', '#be123c', '#0e7490', '#4d7c0f', '#86198f'];
export const floorColor = (i: number) => FLOOR_COLORS[i % FLOOR_COLORS.length];

const INK = '#141b26', HERE = '#e11d2e';
const FONT = '"Schibsted Grotesk Variable", system-ui, sans-serif';

const tint = (hex: string, amount: number) => {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v: number) => Math.round(255 + (v - 255) * amount);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
};

export interface Scene {
  walker?: Walker;
  route?: Spot[] | null;
  cursor?: { x: number; y: number };
  picture?: HTMLCanvasElement | null;
  labels?: boolean;
}

/** Draws one floor as an architectural drawing into a box w*c by h*c. */
export function paintFloor(g: CanvasRenderingContext2D, f: Floor, index: number, c: number, scene: Scene = {}): void {
  const color = floorColor(index);
  const { list } = regions(f);
  const outdoors = list.some((r) => r.exterior);
  const edge = (x: number, y: number) => x === 0 || y === 0 || x === f.w - 1 || y === f.h - 1;
  // When the drawing has open ground around it, the map's own border is not a real wall.
  const wall = (x: number, y: number) => x >= 0 && y >= 0 && x < f.w && y < f.h && f.cells[y * f.w + x] === WALL && !(outdoors && edge(x, y));

  g.fillStyle = outdoors ? '#e7eaee' : '#fff';
  g.fillRect(0, 0, f.w * c, f.h * c);
  const rooms = f.places.filter((p) => p.kind === 'room');
  for (const region of list) {
    if (region.exterior) continue;
    const named = rooms.find((p) => region.cells.includes(p.y * f.w + p.x));
    const hall = !named || /hall|corridor|lobby|foyer/i.test(named.name);
    g.fillStyle = hall ? '#fff' : tint(color, 0.09);
    for (const i of region.cells) g.fillRect((i % f.w) * c - c * 0.4, Math.floor(i / f.w) * c - c * 0.4, c * 1.8, c * 1.8);
  }
  if (scene.picture) {
    g.globalAlpha = 0.16;
    g.drawImage(scene.picture, 0, 0, f.w * c, f.h * c);
    g.globalAlpha = 1;
  }

  const r = c * 0.26;
  g.fillStyle = INK;
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      if (!wall(x, y)) continue;
      const cx = (x + 0.5) * c, cy = (y + 0.5) * c;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
      if (wall(x + 1, y)) g.fillRect(cx, cy - r, c, r * 2);
      if (wall(x, y + 1)) g.fillRect(cx - r, cy, r * 2, c);
      if (wall(x + 1, y) && wall(x, y + 1) && wall(x + 1, y + 1)) g.fillRect(cx, cy, c, c);
    }
  }

  // Doors: a leaf hinged at one side, with its swing.
  g.strokeStyle = color;
  const door = (x: number, y: number) => x >= 0 && y >= 0 && x < f.w && y < f.h && f.cells[y * f.w + x] === DOOR;
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      if (!door(x, y)) continue;
      const flat = wall(x - 1, y) || wall(x + 1, y) || door(x - 1, y) || door(x + 1, y);
      if (flat ? door(x - 1, y) : door(x, y - 1)) continue;
      let n = 1;
      while (flat ? door(x + n, y) : door(x, y + n)) n++;
      const len = n * c, hx = flat ? x * c : (x + 0.5) * c, hy = flat ? (y + 0.5) * c : y * c;
      g.lineWidth = Math.max(1.5, c * 0.16);
      g.beginPath();
      g.moveTo(hx, hy);
      g.lineTo(flat ? hx : hx + len, flat ? hy + len : hy);
      g.stroke();
      g.lineWidth = Math.max(1, c * 0.07);
      g.beginPath();
      g.arc(hx, hy, len, 0, Math.PI / 2);
      g.stroke();
    }
  }

  for (const p of f.places) {
    if (p.kind !== 'stairs' && p.kind !== 'lift') continue;
    const s = c * 2.6, x0 = (p.x + 0.5) * c - s / 2, y0 = (p.y + 0.5) * c - s / 2;
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x0, y0, s, s, c * 0.3);
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = Math.max(1.2, c * 0.14);
    g.beginPath();
    if (p.kind === 'stairs') {
      for (let i = 0; i < 4; i++) {
        const px = x0 + s * (0.16 + i * 0.18), py = y0 + s * (0.82 - i * 0.18);
        g.moveTo(px, py);
        g.lineTo(px + s * 0.18, py);
        g.lineTo(px + s * 0.18, py - s * 0.18);
      }
    } else {
      g.rect(x0 + s * 0.22, y0 + s * 0.18, s * 0.56, s * 0.64);
      g.moveTo(x0 + s * 0.5, y0 + s * 0.18);
      g.lineTo(x0 + s * 0.5, y0 + s * 0.82);
    }
    g.stroke();
  }

  const route = scene.route?.filter((s) => s.floor === index);
  if (route && route.length > 1) {
    g.strokeStyle = HERE;
    g.lineWidth = Math.max(2, c * 0.3);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.setLineDash([c * 0.05, c * 0.65]);
    g.beginPath();
    route.forEach((s, i) => g[i ? 'lineTo' : 'moveTo']((s.x + 0.5) * c, (s.y + 0.5) * c));
    g.stroke();
    g.setLineDash([]);
  }

  if (scene.labels !== false) {
    const size = Math.max(12, Math.min(16, c * 1.1));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const p of f.places) {
      const room = p.kind === 'room';
      g.font = `${room ? 700 : 600} ${room ? size : size * 0.9}px ${FONT}`;
      const half = g.measureText(p.name).width / 2 + 3;
      const x = Math.max(half, Math.min(f.w * c - half, (p.x + 0.5) * c));
      const y = (p.y + 0.5) * c + (p.kind === 'stairs' || p.kind === 'lift' ? c * 2 : 0);
      g.strokeStyle = 'rgba(255,255,255,0.92)';
      g.lineWidth = 4;
      g.strokeText(p.name, x, y);
      g.fillStyle = room ? INK : color;
      g.fillText(p.name, x, y);
    }
  }

  const w = scene.walker;
  if (w && w.floor === index) {
    const cx = (w.x + 0.5) * c, cy = (w.y + 0.5) * c, facing = ((w.heading - 1) * Math.PI) / 2;
    const view = g.createRadialGradient(cx, cy, 0, cx, cy, c * 5);
    view.addColorStop(0, 'rgba(225,29,46,0.34)');
    view.addColorStop(1, 'rgba(225,29,46,0)');
    g.fillStyle = view;
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, c * 5, facing - 0.55, facing + 0.55);
    g.fill();
    g.fillStyle = HERE;
    g.strokeStyle = '#fff';
    g.lineWidth = Math.max(2, c * 0.2);
    g.beginPath();
    g.arc(cx, cy, Math.max(5, c * 0.62), 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  if (scene.cursor) {
    g.strokeStyle = HERE;
    g.lineWidth = 2.5;
    g.strokeRect(scene.cursor.x * c, scene.cursor.y * c, c, c);
  }
}

function prepare(canvas: HTMLCanvasElement, width: number, height: number) {
  const ratio = window.devicePixelRatio || 1;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const g = canvas.getContext('2d')!;
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { g, ratio };
}

/** One floor, as large as fits the box. */
export function drawPlan(canvas: HTMLCanvasElement, f: Floor, index: number, box: { w: number; h: number }, scene: Scene): void {
  const c = Math.max(3, Math.min(box.w / f.w, box.h / f.h));
  const { g } = prepare(canvas, f.w * c, f.h * c);
  paintFloor(g, f, index, c, scene);
}

/** Every floor stacked in three quarter view, with the route climbing between them. */
export function drawStack(canvas: HTMLCanvasElement, b: Building, box: { w: number; h: number }, scene: Scene, current: number): void {
  const cos = Math.cos(Math.PI / 6), sin = 0.5;
  const unit = 12, n = b.floors.length;
  const W = Math.max(...b.floors.map((f) => f.w)), H = Math.max(...b.floors.map((f) => f.h));
  const rise = (W + H) * sin * 0.56;
  const wide = (W + H) * cos, tall = (W + H) * sin + rise * (n - 1) + 2;
  const s = Math.min((box.w - 90) / wide, box.h / tall);
  const { g, ratio } = prepare(canvas, box.w, box.h);
  const left = (box.w - wide * s) / 2 + 40, top = (box.h - tall * s) / 2;
  const origin = (i: number) => ({ x: left + b.floors[i].h * cos * s, y: top + (n - 1 - i) * rise * s });
  const project = (i: number, x: number, y: number) => {
    const o = origin(i);
    return [o.x + (x - y) * cos * s, o.y + (x + y) * sin * s] as const;
  };

  b.floors.forEach((f, i) => {
    const sheet = document.createElement('canvas');
    sheet.width = f.w * unit;
    sheet.height = f.h * unit;
    paintFloor(sheet.getContext('2d')!, f, i, unit, { walker: scene.walker, route: scene.route, labels: false });
    const o = origin(i), k = (s / unit) * ratio;
    // The slab's edge, then the drawing on top of it.
    g.setTransform(cos * k, sin * k, -cos * k, sin * k, o.x * ratio, (o.y + 9) * ratio);
    g.fillStyle = floorColor(i);
    g.fillRect(0, 0, sheet.width, sheet.height);
    g.setTransform(cos * k, sin * k, -cos * k, sin * k, o.x * ratio, o.y * ratio);
    g.drawImage(sheet, 0, 0);
    g.strokeStyle = floorColor(i);
    g.lineWidth = unit * (i === current ? 0.7 : 0.2);
    g.strokeRect(0, 0, sheet.width, sheet.height);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const [lx, ly] = project(i, 0, f.h);
    g.fillStyle = floorColor(i);
    g.font = `800 15px ${FONT}`;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.fillText(f.name, lx - 10, ly);
    // Where the route changes floor, a line joins the two levels.
    const route = scene.route ?? [];
    for (let j = 1; j < route.length; j++) {
      if (route[j].floor !== i || route[j - 1].floor >= i) continue;
      const a = project(route[j - 1].floor, route[j - 1].x + 0.5, route[j - 1].y + 0.5), z = project(i, route[j].x + 0.5, route[j].y + 0.5);
      g.strokeStyle = HERE;
      g.lineWidth = 3;
      g.setLineDash([2, 6]);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...z);
      g.stroke();
      g.setLineDash([]);
    }
  });
}

export const isFloorSquare = (f: Floor, x: number, y: number) => x >= 0 && y >= 0 && x < f.w && y < f.h && f.cells[y * f.w + x] === FLOOR;
