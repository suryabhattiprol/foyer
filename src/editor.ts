import { demoBuilding } from './demo';
import { drawPlan, floorColor } from './draw';
import { readFiles, startFor, traceFloor, type Page } from './import';
import { DOOR, DX, DY, FLOOR, WALL, blankFloor, cellAt, decodeBuilding, encodeBuilding, regions, type Building, type Floor, type Kind } from './plan';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('edit');
const nameField = $<HTMLInputElement>('placename');

type Tool = 'wall' | 'floor' | 'door' | Kind | 'start';
interface Sheet { floor: Floor; page?: Page; picture?: HTMLCanvasElement }

let sheets: Sheet[] = [{ floor: blankFloor(60, 36, 'Floor 1') }];
let start = { floor: 0, x: 2, y: 2, heading: 1 };
let buildingName = 'My building';
let current = 0;
let tool: Tool = 'wall';
let cursor = { x: 2, y: 2 };
let painting = false;
const undo: { sheet: Sheet; cells: Uint8Array; places: Floor['places'] }[] = [];

const note = (text: string) => { $('editnote').textContent = text; };
const settings = () => ({ detail: Number($<HTMLInputElement>('detail').value), darkness: Number($<HTMLInputElement>('darkness').value) });

export const building = (): Building => ({ name: buildingName, floors: sheets.map((s) => s.floor), start });

function redraw() {
  const board = $('editboard');
  const { floor, picture } = sheets[current];
  drawPlan(canvas, floor, current, { w: board.clientWidth, h: board.clientHeight || board.clientWidth * 0.7 }, {
    walker: start, cursor: document.activeElement === canvas ? cursor : undefined, picture,
  });
}

function renderFloors() {
  $('editfloors').replaceChildren(...sheets.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'level';
    b.style.setProperty('--level', floorColor(i));
    b.textContent = String(i + 1);
    b.title = s.floor.name;
    b.setAttribute('aria-label', `Edit ${s.floor.name}`);
    b.setAttribute('aria-pressed', String(i === current));
    b.addEventListener('click', () => { current = i; refresh(); });
    return b;
  }).reverse());
}

function renderNames() {
  const { floor } = sheets[current];
  $<HTMLInputElement>('floorname').value = floor.name;
  $('names').replaceChildren(...floor.places.map((p) => {
    const item = document.createElement('li');
    const input = document.createElement('input');
    input.type = 'text';
    input.value = p.name;
    input.maxLength = 40;
    input.setAttribute('aria-label', `Name of ${p.kind} ${p.name}`);
    input.addEventListener('change', () => {
      if (input.value.trim()) p.name = input.value.trim();
      redraw();
    });
    input.addEventListener('focus', () => { cursor = { x: p.x, y: p.y }; redraw(); });
    const kind = document.createElement('span');
    kind.textContent = p.kind === 'spot' ? 'landmark' : p.kind;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove ${p.name}`);
    remove.addEventListener('click', () => {
      remember();
      floor.places = floor.places.filter((q) => q !== p);
      refresh();
    });
    item.append(input, kind, remove);
    return item;
  }));
}

function refresh() {
  renderFloors();
  renderNames();
  redraw();
}

function remember() {
  const sheet = sheets[current];
  undo.push({ sheet, cells: sheet.floor.cells.slice(), places: sheet.floor.places.map((p) => ({ ...p })) });
  if (undo.length > 60) undo.shift();
}

function defaultName(kind: Kind): string {
  if (kind === 'stairs') return 'Stair A';
  if (kind === 'lift') return 'Lift';
  return '';
}

function apply(x: number, y: number) {
  const f = sheets[current].floor;
  if (x < 0 || y < 0 || x >= f.w || y >= f.h) return;
  const i = y * f.w + x;
  if (tool === 'wall' || tool === 'floor' || tool === 'door') {
    f.cells[i] = { wall: WALL, floor: FLOOR, door: DOOR }[tool];
    redraw();
    return;
  }
  if (cellAt(f, x, y) !== FLOOR) return note('That square is a wall or a door. Pick an open square.');
  if (tool === 'start') {
    start = { floor: current, x, y, heading: start.heading };
    note(`Walkers now start here on ${f.name}.`);
    return redraw();
  }
  const name = nameField.value.trim() || defaultName(tool);
  if (!name) {
    nameField.focus();
    return note('Type a name first, then pick the square.');
  }
  remember();
  if (tool === 'room') {
    // One name per room: naming a room again replaces the old name.
    const { of } = regions(f);
    f.places = f.places.filter((p) => p.kind !== 'room' || of[p.y * f.w + p.x] !== of[i]);
  }
  f.places = f.places.filter((p) => p.name !== name);
  f.places.push({ x, y, name, kind: tool });
  nameField.value = '';
  note(tool === 'stairs' || tool === 'lift' ? `Added ${name}. Use the same name on another floor to connect them.` : `Added ${name}.`);
  refresh();
}

const squareAt = (e: PointerEvent) => {
  const rect = canvas.getBoundingClientRect(), size = rect.width / sheets[current].floor.w;
  return { x: Math.floor((e.clientX - rect.left) / size), y: Math.floor((e.clientY - rect.top) / size) };
};

function replaceWith(next: Sheet[], name: string) {
  sheets = next;
  buildingName = name;
  current = 0;
  undo.length = 0;
  $<HTMLInputElement>('buildingname').value = name;
  start = startFor(sheets.map((s) => s.floor));
  cursor = { x: start.x, y: start.y };
  refresh();
}

async function upload(files: File[], append: boolean): Promise<string | null> {
  if (!files.length) return null;
  note('Reading the plan…');
  $('drop').setAttribute('aria-busy', 'true');
  try {
    const pages = await readFiles(files);
    let doors = 0;
    const offset = append ? sheets.length : 0;
    const traced = pages.map((page, i) => {
      const result = traceFloor(page, settings(), offset + i);
      doors += result.doors;
      return { floor: result.floor, page, picture: result.picture };
    });
    if (append) {
      sheets = [...sheets, ...traced].slice(0, 8);
      current = offset;
      refresh();
    } else {
      replaceWith(traced, files[0].name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 40) || 'My building');
    }
    const rooms = traced.reduce((n, s) => n + s.floor.places.filter((p) => p.kind === 'room').length, 0);
    const linked = sheets.length < 2 || sheets.every((s) => s.floor.places.some((p) => p.kind === 'stairs' || p.kind === 'lift'));
    const summary = `Found ${traced.length} floor${traced.length === 1 ? '' : 's'}, ${rooms} rooms and ${doors} doors. Check the names, then walk it.${linked ? '' : ' Add stairs or a lift to each floor to connect them.'}`;
    note(summary);
    return summary;
  } catch (error) {
    console.warn(error);
    note('That file could not be read. Use a PDF, PNG or JPEG of a floor plan.');
    return null;
  } finally {
    $('drop').removeAttribute('aria-busy');
  }
}

export function initEditor(walk: (b: Building) => void) {
  canvas.addEventListener('pointerdown', (e) => {
    painting = tool === 'wall' || tool === 'floor' || tool === 'door';
    if (painting) remember();
    cursor = squareAt(e);
    apply(cursor.x, cursor.y);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!painting) return;
    cursor = squareAt(e);
    apply(cursor.x, cursor.y);
  });
  window.addEventListener('pointerup', () => { if (painting) renderNames(); painting = false; });
  canvas.addEventListener('focus', redraw);
  canvas.addEventListener('blur', redraw);
  canvas.addEventListener('keydown', (e) => {
    const d = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
    const f = sheets[current].floor;
    if (d >= 0) {
      cursor = { x: Math.max(0, Math.min(f.w - 1, cursor.x + DX[d])), y: Math.max(0, Math.min(f.h - 1, cursor.y + DY[d])) };
      const v = cellAt(f, cursor.x, cursor.y);
      note(`Column ${cursor.x + 1}, row ${cursor.y + 1}: ${v === WALL ? 'wall' : v === DOOR ? 'door' : 'open'}.`);
      redraw();
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (tool === 'wall' || tool === 'floor' || tool === 'door') remember();
      apply(cursor.x, cursor.y);
    } else return;
    e.preventDefault();
  });

  const files = $<HTMLInputElement>('files'), more = $<HTMLInputElement>('morefiles'), drop = $('drop');
  files.addEventListener('change', () => { void upload([...(files.files ?? [])], false); files.value = ''; });
  more.addEventListener('change', () => { void upload([...(more.files ?? [])], true); more.value = ''; });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    drop.classList.remove('over');
    void upload([...(e.dataTransfer?.files ?? [])], false);
  });
  $('sample').addEventListener('click', async () => {
    const data = await (await fetch(`${import.meta.env.BASE_URL}sample-plan.pdf`)).blob();
    await upload([new File([data], 'Riverside Centre.pdf', { type: 'application/pdf' })], false);
  });

  const retrace = () => {
    const sheet = sheets[current];
    if (!sheet.page) return;
    remember();
    const result = traceFloor(sheet.page, settings(), current);
    Object.assign(sheet.floor, result.floor, { name: sheet.floor.name });
    sheet.picture = result.picture;
    refresh();
    note(`Traced ${sheet.floor.name} again. Undo brings back your edits.`);
  };
  $('detail').addEventListener('change', retrace);
  $('darkness').addEventListener('change', retrace);

  $('undo').addEventListener('click', () => {
    const last = undo.pop();
    if (!last) return note('Nothing to undo.');
    if (last.cells.length !== last.sheet.floor.cells.length) return note('The floor was traced at another size, so that step cannot be undone.');
    last.sheet.floor.cells = last.cells;
    last.sheet.floor.places = last.places;
    current = Math.max(0, sheets.indexOf(last.sheet));
    refresh();
  });
  $('addfloor').addEventListener('click', () => {
    if (sheets.length >= 8) return note('Eight floors is the most a building can have here.');
    const below = sheets[sheets.length - 1].floor;
    const floor = blankFloor(below.w, below.h, `Floor ${sheets.length + 1}`);
    // Stairs and lifts usually sit in the same place on every floor.
    floor.places = below.places.filter((p) => p.kind === 'stairs' || p.kind === 'lift').map((p) => ({ ...p }));
    sheets.push({ floor });
    current = sheets.length - 1;
    refresh();
  });
  $('removefloor').addEventListener('click', () => {
    if (sheets.length === 1) return note('A building needs at least one floor.');
    const [gone] = sheets.splice(current, 1);
    if (start.floor >= sheets.length || start.floor === current) start = startFor(sheets.map((s) => s.floor));
    else if (start.floor > current) start.floor--;
    current = Math.max(0, current - 1);
    refresh();
    note(`Removed ${gone.floor.name}.`);
  });
  $<HTMLInputElement>('floorname').addEventListener('change', (e) => {
    const value = (e.target as HTMLInputElement).value.trim();
    if (value) sheets[current].floor.name = value;
    renderFloors();
  });
  $<HTMLInputElement>('buildingname').addEventListener('change', (e) => {
    buildingName = (e.target as HTMLInputElement).value.trim() || 'My building';
  });
  $('copydemo').addEventListener('click', () => {
    const demo = demoBuilding();
    replaceWith(demo.floors.map((floor) => ({ floor })), demo.name);
    start = demo.start;
    redraw();
    note('Practice school loaded. Change anything you like.');
  });
  document.querySelectorAll<HTMLInputElement>('input[name="tool"]').forEach((input) =>
    input.addEventListener('change', () => { tool = input.value as Tool; }),
  );

  $('use').addEventListener('click', () => {
    if (cellAt(sheets[start.floor].floor, start.x, start.y) !== FLOOR) return note('The start is inside a wall. Choose Start and pick an open square.');
    walk(decodeBuilding(encodeBuilding(building()))!);
  });
  $('share').addEventListener('click', async () => {
    const link = `${location.origin}${location.pathname}#b=${encodeBuilding(building())}`;
    const field = $<HTMLInputElement>('link');
    field.value = link;
    field.hidden = false;
    field.select();
    try {
      await navigator.clipboard.writeText(link);
      note('Link copied. The map is inside the link, so send it only to people who should have it.');
    } catch {
      note('Copy the link from the box. The map is inside it, so send it only to people who should have it.');
    }
  });
  $('save').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([encodeBuilding(building())], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${buildingName}.foyer` });
    a.click();
    URL.revokeObjectURL(url);
  });
  $<HTMLInputElement>('open').addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    const b = file && decodeBuilding((await file.text()).trim());
    if (!b) return note('That is not a Foyer building file.');
    replaceWith(b.floors.map((floor) => ({ floor })), b.name);
    start = b.start;
    redraw();
    note(`Opened ${b.name}.`);
  });

  new ResizeObserver(() => { if (!$('make').hidden) redraw(); }).observe($('editboard'));
  return { show: refresh, upload, building };
}
