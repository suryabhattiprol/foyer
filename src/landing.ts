import { demoBuilding } from './demo';
import { drawPlan, drawStack } from './draw';
import { directions, findRoute } from './route';

/** The front page's pictures and sample directions are drawn by the same code as the app. */
const school = demoBuilding();
const goal = school.floors[2].places.find((p) => p.name === 'Quiet room')!;
const route = findRoute(school, school.start, { floor: 2, x: goal.x, y: goal.y })!;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function drawLanding(): void {
  if ($('home').hidden) return;
  const stack = $('herostage');
  if (stack.clientWidth) {
    drawStack($<HTMLCanvasElement>('herocanvas'), school, { w: stack.clientWidth, h: stack.clientHeight }, { route, walker: school.start }, 0);
  }
  const traced = $('tracedstage');
  if (traced.clientWidth) {
    // Only room names, so the small picture stays readable.
    const rooms = school.floors[0].places.filter((p) => p.kind === 'room' && !/hall/.test(p.name));
    const floor = { ...school.floors[0], places: rooms };
    drawPlan($<HTMLCanvasElement>('tracedcanvas'), floor, 0, { w: traced.clientWidth, h: traced.clientHeight }, {});
  }
}

export function fillTranscript(): void {
  const lines = directions(school, route, school.start.heading, goal.name);
  $('transcript').replaceChildren(...lines.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
}
