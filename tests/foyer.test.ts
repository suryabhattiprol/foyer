import { describe, expect, it } from 'vitest';
import { demoBuilding } from '../src/demo';
import { DOOR, WALL, blankFloor, cellAt, decodeBuilding, encodeBuilding, openSquare, regions, roomAt } from '../src/plan';
import { directions, findRoute } from '../src/route';
import { despeck, findDoors, kindOf, nameRooms, threshold, toGrid } from '../src/trace';
import { pointing, relative, step } from '../src/walk';

const school = demoBuilding();
const place = (name: string) => {
  const floor = school.floors.findIndex((f) => f.places.some((p) => p.name === name));
  return { floor, ...school.floors[floor].places.find((p) => p.name === name)! };
};

describe('building', () => {
  it('names rooms by the walls around them', () => {
    expect(roomAt(school.floors[0], 8, 8)).toBe('Library');
    expect(roomAt(school.floors[2], 40, 2)).toBe('Quiet room');
    expect(roomAt(school.floors[0], 0, 0)).toBeNull();
    expect(regions(school.floors[0]).list.some((r) => r.exterior)).toBe(false);
  });

  it('survives being turned into a link', () => {
    const copy = decodeBuilding(encodeBuilding(school))!;
    expect(copy.floors.map((f) => f.places)).toEqual(school.floors.map((f) => f.places));
    copy.floors.forEach((f, i) => expect(f.cells).toEqual(school.floors[i].cells));
    expect(encodeBuilding(school).length).toBeLessThan(6000);
    expect(decodeBuilding('not a building')).toBeNull();
  });
});

describe('routes across floors', () => {
  it('reaches every place on every floor without crossing a wall', () => {
    school.floors.forEach((f, floor) => {
      for (const p of f.places) {
        const path = findRoute(school, school.start, { floor, x: p.x, y: p.y })!;
        expect(path, p.name).not.toBeNull();
        expect(path.every((s) => cellAt(school.floors[s.floor], s.x, s.y) !== WALL)).toBe(true);
      }
    });
  });

  it('climbs the stairs one floor at a time, or rides the lift when stairs are ruled out', () => {
    const goal = place('Quiet room');
    const walking = findRoute(school, school.start, goal)!;
    const text = directions(school, walking, school.start.heading, goal.name).join(' ');
    expect(text).toMatch(/Take .* up to Floor 3\./);
    const lift = findRoute(school, school.start, goal, true)!;
    expect(directions(school, lift, school.start.heading, goal.name).join(' ')).toContain('Take the Lift up to Floor 3.');
  });

  it('says when the floors are not connected', () => {
    const cut = demoBuilding();
    cut.floors[1].places = cut.floors[1].places.filter((p) => p.kind === 'room');
    cut.floors[2].places = cut.floors[2].places.filter((p) => p.kind === 'room');
    expect(findRoute(cut, cut.start, { floor: 2, x: 5, y: 4 })).toBeNull();
  });
});

describe('walking', () => {
  it('bumps into walls and places sounds from the walker point of view', () => {
    expect(step(school.floors[0], { floor: 0, x: 1, y: 11, heading: 0 }).event).toBe('bump');
    expect(step(school.floors[0], { floor: 0, x: 5, y: 11, heading: 0 }).event).toBe('door');
    const east = { floor: 0, x: 5, y: 5, heading: 1 };
    expect(relative(east, 9, 5)).toEqual({ x: 0, z: -4 });
    expect(pointing(east, 5, 2)).toContain('to your left');
  });
});

describe('tracing a plan', () => {
  const twoRooms = () => {
    const f = blankFloor(20, 10, 'Floor 1');
    for (let y = 1; y < 9; y++) if (y !== 4 && y !== 5) f.cells[y * 20 + 10] = WALL;
    return f;
  };

  it('turns a short gap in a wall into a door and names both rooms', () => {
    const f = twoRooms();
    expect(findDoors(f)).toBe(1);
    expect(cellAt(f, 10, 4)).toBe(DOOR);
    nameRooms(f, [{ x: 4, y: 4, text: 'Office' }], 1);
    expect(f.places.map((p) => p.name)).toEqual(['Office', 'Room 101']);
    expect(openSquare(f).x).not.toBe(10);
  });

  it('does not put a door across a hallway', () => {
    const f = blankFloor(30, 20, 'Floor 1');
    for (let x = 1; x < 29; x++) f.cells[7 * 30 + x] = f.cells[13 * 30 + x] = WALL;
    for (let y = 1; y < 20; y++) if (y < 8 || y > 12) f.cells[y * 30 + 15] = WALL;
    expect(findDoors(f, 7)).toBe(0);
  });

  it('reads stairs and lifts from the lettering', () => {
    expect(kindOf('Stair B')).toBe('stairs');
    expect(kindOf('Elevator')).toBe('lift');
    expect(kindOf('Gym')).toBe('room');
  });

  it('drops lettering but keeps long walls', () => {
    const size = 100, mask = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) mask[y * size + 10] = 1;
    mask[50 * size + 60] = mask[50 * size + 61] = 1;
    const clean = despeck(mask, size, size, 10);
    expect(clean[50 * size + 10]).toBe(1);
    expect(clean[50 * size + 60]).toBe(0);
    expect([...toGrid(clean, size, size, 20, 1)].indexOf(WALL)).toBe(2);
  });

  it('separates ink from paper', () => {
    const data = new Uint8ClampedArray(400).fill(255);
    for (let i = 0; i < 40; i += 4) data.set([20, 20, 20, 255], i);
    const level = threshold(data);
    expect(level).toBeGreaterThan(20);
    expect(level).toBeLessThan(255);
  });
});
