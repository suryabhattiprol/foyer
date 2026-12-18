import '@fontsource-variable/schibsted-grotesk';
import '@fontsource-variable/atkinson-hyperlegible-next';
import './style.css';
import { demoBuilding } from './demo';
import { drawPlan, drawStack, floorColor } from './draw';
import { initEditor } from './editor';
import { drawLanding, fillTranscript } from './landing';
import { DX, DY, arrivalSquare, connectorNear, decodeBuilding, encodeBuilding, exits, roomAt, the, type Building, type Place } from './plan';
import { directions, findRoute, headingOf, turnWords, type Spot } from './route';
import * as sound from './sound';
import { COMPASS, lookAround, placeName, pointing, relative, scan, step, turn, whereAmI } from './walk';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('map');
const spoken = $('said'), destination = $<HTMLSelectElement>('destination');
const noStairs = $<HTMLInputElement>('nostairs');

type Goal = Place & { floor: number };

let building: Building = decodeBuilding(location.hash.slice(3)) ?? demoBuilding();
let walker = { ...building.start };
let viewFloor = walker.floor;
let view: 'plan' | 'stack' = 'plan';
let goals: Goal[] = [];
let goal: Goal | null = null;
let route: Spot[] | null = null;
let voice = true;
let autoTimer = 0;

const floor = () => building.floors[walker.floor];
const cap = (text: string) => text.replace(/(^|[.?!] )([a-z])/g, (_, lead: string, c: string) => lead + c.toUpperCase());

/* Speaking and drawing */

function say(raw: string) {
  const text = cap(raw);
  spoken.textContent = text;
  // With Foyer's voice on, keep screen readers from reading the same words twice.
  spoken.setAttribute('aria-live', voice ? 'off' : 'assertive');
  if (voice && 'speechSynthesis' in window) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.1;
    speechSynthesis.speak(u);
  }
}

function redraw() {
  const board = $('board');
  const box = { w: board.clientWidth, h: board.clientHeight || board.clientWidth * 0.7 };
  if (!box.w) return;
  if (view === 'stack') drawStack(canvas, building, box, { walker, route }, walker.floor);
  else drawPlan(canvas, building.floors[viewFloor], viewFloor, box, { walker, route });
  // The sign across the top always says where the walker is.
  document.documentElement.style.setProperty('--floor', floorColor(walker.floor));
  $('signnumber').textContent = String(walker.floor + 1);
  $('signplace').textContent = placeName(floor(), walker);
  $('signfacing').textContent = `${floor().name}, facing ${COMPASS[walker.heading]}`;
  $('arrow').style.transform = `rotate(${walker.heading * 90}deg)`;
  $('floors').querySelectorAll('button').forEach((b) => {
    const i = Number(b.dataset.floor);
    b.setAttribute('aria-pressed', String(i === viewFloor));
    b.classList.toggle('here', i === walker.floor);
  });
  const link = connectorNear(floor(), walker.x, walker.y);
  const ways = link ? exits(building, walker.floor, link) : [];
  $<HTMLButtonElement>('up').disabled = !ways.some((w) => w.floor > walker.floor);
  $<HTMLButtonElement>('down').disabled = !ways.some((w) => w.floor < walker.floor);
}

/* Walking */

let lastDoors: string[] = [];

function sideDoors(): string[] {
  const found = ([['left', 3], ['right', 1]] as const).flatMap(([side, q]) => {
    const s = scan(floor(), walker, (walker.heading + q) % 4);
    if (s.kind !== 'door' || s.steps > 4) return [];
    const at = relative(walker, s.x, s.y);
    sound.doorAt(at.x, at.z, 0.12);
    return [`Door${s.beyond ? ` to ${the(s.beyond)}` : ''} on your ${side}.`];
  });
  const fresh = found.filter((text) => !lastDoors.includes(text));
  lastDoors = found;
  return fresh;
}

const arrivedAt = (g: Goal) =>
  g.floor === walker.floor &&
  ((g.kind === 'room' && roomAt(floor(), walker.x, walker.y) === g.name) || Math.max(Math.abs(g.x - walker.x), Math.abs(g.y - walker.y)) <= (g.kind === 'room' ? 0 : 1));

/** The next instruction toward the goal, with a ping from where it leads. */
function guide(speakStraight: boolean): string[] {
  if (!goal) return [];
  route = findRoute(building, walker, goal, noStairs.checked);
  if (!route) return [`There is no way to ${the(goal.name)} from here.`];
  const ahead = route.slice(0, 5).filter((s) => s.floor === walker.floor).pop()!;
  const at = relative(walker, ahead.x, ahead.y);
  sound.beacon(at.x, at.z);
  const next = directions(building, route, walker.heading, goal.name)[0];
  return speakStraight || /^(Turn|Take)/.test(next) ? [next] : [];
}

function finish(news: string[]) {
  if (goal && arrivedAt(goal)) {
    sound.arrived();
    news = news.filter((line) => !line.startsWith('You are in '));
    news.push(`You have arrived at ${the(goal.name)}.`);
    goal = null;
    route = null;
    stopAuto();
  } else news.push(...guide(false));
  if (news.length) say(news.join(' '));
  redraw();
  return news.join(' ');
}

function move(kind: 'forward' | 'back' | 'left' | 'right'): string {
  viewFloor = walker.floor;
  if (kind === 'left' || kind === 'right') {
    walker = turn(walker, kind === 'left' ? -1 : 1);
    const ahead = lookAround(floor(), walker).split('.')[0];
    say([`Facing ${COMPASS[walker.heading]}.`, `${ahead}.`, ...guide(true)].join(' '));
    redraw();
    return '';
  }
  const before = roomAt(floor(), walker.x, walker.y);
  const linkBefore = connectorNear(floor(), walker.x, walker.y);
  const result = step(floor(), walker, kind === 'back');
  if (result.event === 'bump') {
    sound.bump();
    say(['Wall.', ...guide(true)].join(' '));
    redraw();
    return 'Wall.';
  }
  walker = result.walker;
  const news: string[] = [];
  if (result.event === 'door') {
    sound.doorway();
    news.push('Doorway.');
  } else {
    sound.footstep();
    const room = roomAt(floor(), walker.x, walker.y);
    if (room && room !== before) news.push(`You are in ${the(room)}.`);
    else news.push(...sideDoors());
  }
  const link = connectorNear(floor(), walker.x, walker.y);
  if (link && link !== linkBefore) {
    const ways = exits(building, walker.floor, link);
    const up = ways.some((w) => w.floor > walker.floor), down = ways.some((w) => w.floor < walker.floor);
    const how = up && down ? 'Press U to go up or D to go down.' : up ? 'Press U to go up.' : down ? 'Press D to go down.' : '';
    news.push(`${the(link.name)} is here. ${how}`.trim());
  }
  for (const p of floor().places) {
    if (p.kind === 'spot' && Math.abs(p.x - walker.x) + Math.abs(p.y - walker.y) === 1) news.push(`${the(p.name)} is beside you.`);
  }
  return finish(news);
}

/** Moves to another floor by the stairs or lift here. */
function climb(toFloor: number, at: { x: number; y: number }, kind: string, name: string) {
  const up = toFloor > walker.floor;
  if (kind === 'lift') sound.lift(up);
  else sound.stairs(up);
  walker = { ...walker, floor: toFloor, x: at.x, y: at.y };
  viewFloor = toFloor;
  return finish([`${up ? 'Up' : 'Down'} to ${building.floors[toFloor].name}. You are at ${the(name)}.`]);
}

function takeStairs(direction: 1 | -1) {
  const link = connectorNear(floor(), walker.x, walker.y);
  const ways = link ? exits(building, walker.floor, link).filter((w) => Math.sign(w.floor - walker.floor) === direction) : [];
  if (!link || !ways.length) return say(`There are no stairs or lift going ${direction > 0 ? 'up' : 'down'} here.`);
  const next = direction > 0 ? ways[0] : ways[ways.length - 1];
  climb(next.floor, next.place, link.kind, link.name);
}

/** Picking a floor puts you on it, so it can be walked straight away. */
function goToFloor(i: number) {
  stopAuto();
  if (i !== walker.floor) {
    walker = { ...walker, floor: i, ...arrivalSquare(building.floors[i]) };
    route = goal ? findRoute(building, walker, goal, noStairs.checked) : null;
    lastDoors = [];
  }
  viewFloor = i;
  setView('plan');
  say(whereAmI(building, walker));
}

/* Going somewhere */

function fillDestinations() {
  goals = building.floors.flatMap((f, i) => f.places.map((p) => ({ ...p, floor: i })));
  destination.replaceChildren(...building.floors.map((f, i) => {
    const group = document.createElement('optgroup');
    group.label = f.name;
    group.append(...goals.flatMap((g, n) => (g.floor === i ? [new Option(cap(g.name), String(n))] : [])));
    return group;
  }));
  const quiet = goals.findIndex((g) => g.name === 'Quiet room');
  const far = quiet >= 0 ? quiet : goals.findIndex((g) => g.floor === building.floors.length - 1 && g.kind === 'room');
  if (far >= 0) destination.value = String(far);
}

function startRoute(): boolean {
  stopAuto();
  goal = goals[Number(destination.value)] ?? null;
  if (!goal) {
    say('This building has no named places yet. Add some under Build.');
    return false;
  }
  route = findRoute(building, walker, goal, noStairs.checked);
  if (!route) {
    $('steps').replaceChildren();
    $('directions').hidden = true;
    say(`There is no way to ${the(goal.name)} from here${noStairs.checked ? ' without stairs' : ''}. A wall, a missing door or a missing link between floors is in the way.`);
    goal = null;
    return false;
  }
  viewFloor = walker.floor;
  const lines = directions(building, route, walker.heading, goal.name);
  $('steps').replaceChildren(...lines.map((text) => Object.assign(document.createElement('li'), { textContent: cap(text) })));
  $('directions').hidden = false;
  say(arrivedAt(goal) ? `You are already at ${the(goal.name)}.` : `To ${the(goal.name)}, on ${building.floors[goal.floor].name}. ${lines[0]}`);
  redraw();
  return true;
}

function stopAuto() {
  clearTimeout(autoTimer);
  autoTimer = 0;
  $('auto').textContent = 'Walk it for me';
}

/** Plays the whole route so it can be listened to before trying it by hand. */
function autoStep() {
  if (!goal || !route || route.length < 2) return stopAuto();
  const [from, to] = route;
  let wait = 300;
  if (to.floor !== from.floor) {
    const link = building.floors[from.floor].places.find((p) => p.x === from.x && p.y === from.y && (p.kind === 'stairs' || p.kind === 'lift'))!;
    climb(to.floor, to, link.kind, link.name);
    wait = 2600;
  } else {
    const heading = headingOf(from, to);
    if (heading !== walker.heading) {
      move(turnWords(walker.heading, heading) === 'Turn left' ? 'left' : 'right');
      wait = 1600;
    } else if (move(DX[heading] === to.x - from.x && DY[heading] === to.y - from.y ? 'forward' : 'back')) {
      wait = 1400;
    }
  }
  if (goal) autoTimer = window.setTimeout(autoStep, wait);
}

/* Quiz */

let asked: Place | null = null;
const score = { right: 0, total: 0 };

function ask() {
  stopAuto();
  const elsewhere = floor().places.filter((s) => Math.abs(s.x - walker.x) + Math.abs(s.y - walker.y) > 4);
  if (!elsewhere.length) return say('This floor needs a few named places for the quiz.');
  asked = elsewhere[Math.floor(Math.random() * elsewhere.length)];
  $('quiz').hidden = false;
  $('question').textContent = `From where you stand, which way is ${the(asked.name)}?`;
  say($('question').textContent!);
}

function answer(quarter: number) {
  if (!asked) return;
  const at = relative(walker, asked.x, asked.y);
  const truth = (Math.round(Math.atan2(at.x, -at.z) / (Math.PI / 2)) + 4) % 4;
  score.total++;
  if (truth === quarter) score.right++;
  const text = cap(`${truth === quarter ? 'Right.' : 'Not quite.'} ${the(asked.name)} is ${pointing(walker, asked.x, asked.y)}. Score ${score.right} of ${score.total}.`);
  asked = null;
  $('question').textContent = text;
  say(text);
}

/* Switching */

function enter(next: Building) {
  stopAuto();
  building = next;
  walker = { ...building.start };
  viewFloor = walker.floor;
  goal = null;
  route = null;
  asked = null;
  $('directions').hidden = $('quiz').hidden = true;
  $('buildingtitle').textContent = building.name;
  $('floors').replaceChildren(...building.floors.map((f, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'level';
    b.dataset.floor = String(i);
    b.style.setProperty('--level', floorColor(i));
    b.textContent = String(i + 1);
    b.title = f.name;
    b.setAttribute('aria-label', `Show ${f.name}`);
    b.addEventListener('click', () => goToFloor(i));
    return b;
  }).reverse());
  $('stackview').hidden = building.floors.length < 2;
  if (building.floors.length < 2) view = 'plan';
  fillDestinations();
  redraw();
}

function setView(next: 'plan' | 'stack') {
  view = next;
  $('planview').setAttribute('aria-pressed', String(next === 'plan'));
  $('stackview').setAttribute('aria-pressed', String(next === 'stack'));
  redraw();
}

const editor = initEditor((next) => {
  openBuilding(next);
  $('found').hidden = true;
});

type Mode = 'home' | 'walk' | 'make';

function show(mode: Mode) {
  stopAuto();
  $('home').hidden = mode !== 'home';
  $('shell').hidden = mode === 'home';
  if (mode === 'home') {
    speechSynthesis?.cancel();
    drawLanding();
    return;
  }
  for (const m of ['walk', 'make'] as const) {
    $(m).hidden = mode !== m;
    $(`tab-${m}`).setAttribute('aria-current', String(mode === m));
  }
  $('sign').classList.toggle('plain', mode === 'make');
  if (mode === 'walk') redraw();
  else editor.show();
}

/** Moves from the front page into the app, leaving a history entry so Back returns. */
function visit(url: string) {
  if ($('home').hidden) history.replaceState({ app: true }, '', url);
  else history.pushState({ app: true }, '', url);
  window.scrollTo(0, 0);
}

/** From the home screen: trace the plan and go straight into walking it. */
async function uploadAndWalk(files: File[]) {
  if (!files.length) return;
  const status = $('homestatus');
  status.textContent = 'Reading your plan…';
  $('homedrop').setAttribute('aria-busy', 'true');
  const summary = await editor.upload(files, false);
  $('homedrop').removeAttribute('aria-busy');
  if (!summary) {
    status.textContent = 'That file could not be read. Use a PDF, PNG or JPEG of a floor plan.';
    return;
  }
  status.textContent = '';
  openBuilding(decodeBuilding(encodeBuilding(editor.building()))!);
  $('foundtext').textContent = summary;
  $('found').hidden = false;
}

function openBuilding(next: Building) {
  visit(`#b=${encodeBuilding(next)}`);
  show('walk');
  enter(next);
  say(`Your building is ready. ${whereAmI(building, walker)}`);
}

/* Controls */

const actions: Record<string, () => void> = {
  forward: () => { move('forward'); },
  back: () => { move('back'); },
  left: () => { move('left'); },
  right: () => { move('right'); },
  up: () => takeStairs(1),
  down: () => takeStairs(-1),
  look: () => {
    let delay = 0;
    for (const q of [3, 0, 1]) {
      const s = scan(floor(), walker, (walker.heading + q) % 4);
      if (s.kind !== 'door') continue;
      const at = relative(walker, s.x, s.y);
      sound.doorAt(at.x, at.z, delay);
      delay += 0.35;
    }
    say(lookAround(floor(), walker));
  },
  where: () => say(whereAmI(building, walker)),
};

for (const [id, run] of Object.entries(actions)) $(id).addEventListener('click', () => { stopAuto(); viewFloor = walker.floor; run(); redraw(); });

const keys: Record<string, string> = { ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right', l: 'look', w: 'where', u: 'up', d: 'down' };

window.addEventListener('keydown', (e) => {
  if ($('walk').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if ((e.target as HTMLElement).closest('select, textarea, input:not([type="checkbox"])')) return;
  const action = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!action) return;
  e.preventDefault();
  stopAuto();
  viewFloor = walker.floor;
  actions[action]();
});

$('tab-home').addEventListener('click', () => {
  history.pushState(null, '', location.pathname);
  show('home');
});
window.addEventListener('popstate', () => {
  const inApp = location.hash === '#demo' || location.hash.startsWith('#b=');
  show(inApp ? 'walk' : 'home');
});
$('tab-walk').addEventListener('click', () => show('walk'));
$('tab-make').addEventListener('click', () => show('make'));
$('fix').addEventListener('click', () => show('make'));
$('demo').addEventListener('click', () => {
  visit('#demo');
  $('found').hidden = true;
  show('walk');
  enter(demoBuilding());
});
const homeFiles = $<HTMLInputElement>('homefiles');
homeFiles.addEventListener('change', () => { void uploadAndWalk([...(homeFiles.files ?? [])]); homeFiles.value = ''; });
$('choose').addEventListener('click', () => homeFiles.click());
$('homesample').addEventListener('click', async () => {
  const data = await (await fetch(`${import.meta.env.BASE_URL}sample-plan.pdf`)).blob();
  await uploadAndWalk([new File([data], 'Riverside Centre.pdf', { type: 'application/pdf' })]);
});
// A plan can be dropped anywhere on the home screen, and a near miss must not open the file.
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (!$('home').hidden) $('homedrop').classList.add('over');
});
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('homedrop').classList.remove('over'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  $('homedrop').classList.remove('over');
  if (!$('home').hidden) void uploadAndWalk([...(e.dataTransfer?.files ?? [])]);
});
$('planview').addEventListener('click', () => setView('plan'));
$('stackview').addEventListener('click', () => setView('stack'));
$('guide').addEventListener('click', () => { startRoute(); });
$('auto').addEventListener('click', () => {
  if (autoTimer) return stopAuto();
  if (!startRoute()) return;
  $('auto').textContent = 'Stop walking';
  autoTimer = window.setTimeout(autoStep, 2400);
});
$('restart').addEventListener('click', () => {
  enter(building);
  say(`Back at the start. ${whereAmI(building, walker)}`);
});
$('quizme').addEventListener('click', ask);
document.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach((b) =>
  b.addEventListener('click', () => answer(Number(b.dataset.answer))),
);
$('voice').addEventListener('click', () => {
  voice = !voice;
  if (!voice) speechSynthesis?.cancel();
  $('voice').textContent = voice ? 'Voice on' : 'Voice off';
  $('voice').setAttribute('aria-pressed', String(voice));
  say(voice ? 'Voice on.' : 'Voice off. Your screen reader will read what happens.');
});
$('ears').addEventListener('click', () => {
  say('');
  sound.earCheck();
});
$('hide').addEventListener('click', () => {
  const hidden = canvas.classList.toggle('dark');
  $('hide').textContent = hidden ? 'Show the map' : 'Hide the map';
  $('hide').setAttribute('aria-pressed', String(hidden));
});

new ResizeObserver(() => { if (!$('walk').hidden) redraw(); }).observe($('board'));
enter(building);
// A shared link opens straight into its building; everyone else starts on the front page.
fillTranscript();
show(location.hash === '#demo' || decodeBuilding(location.hash.slice(3)) ? 'walk' : 'home');
new ResizeObserver(drawLanding).observe($('herostage'));
const canvasFonts = ['700 14px "Schibsted Grotesk Variable"', '800 15px "Schibsted Grotesk Variable"'];
void Promise.all(canvasFonts.map((font) => document.fonts.load(font))).then(() => {
  if ($('home').hidden) redraw();
  else drawLanding();
});
