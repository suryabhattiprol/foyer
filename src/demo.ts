import { DOOR, FLOOR, WALL, blankFloor, type Building, type Floor } from './plan';

/** An invented three-floor school, drawn for this project. */
function level(name: string, top: string[], bottom: string[], hall: string, extra: Floor['places']): Floor {
  const f = blankFloor(44, 26, name);
  const set = (x: number, y: number, v: number) => (f.cells[y * f.w + x] = v);
  const across = (y: number, x1: number, x2: number) => { for (let x = x1; x <= x2; x++) set(x, y, WALL); };
  const down = (x: number, y1: number, y2: number) => { for (let y = y1; y <= y2; y++) set(x, y, WALL); };
  across(10, 0, 43);
  across(15, 0, 43);
  [11, 22, 33].forEach((x) => down(x, 0, 10));
  [14, 24, 35].forEach((x) => down(x, 15, 25));
  [5, 16, 27, 38].forEach((x) => { set(x, 10, DOOR); set(x + 1, 10, DOOR); });
  [7, 18, 29, 39].forEach((x) => { set(x, 15, DOOR); set(x + 1, 15, DOOR); });
  set(1, 12, FLOOR);
  top.forEach((room, i) => f.places.push({ x: 5 + i * 11, y: 4, name: room, kind: 'room' }));
  bottom.forEach((room, i) => f.places.push({ x: [7, 19, 29, 39][i], y: 20, name: room, kind: 'room' }));
  f.places.push({ x: 20, y: 13, name: hall, kind: 'room' });
  f.places.push({ x: 12, y: 12, name: 'Stair A', kind: 'stairs' });
  f.places.push({ x: 41, y: 12, name: 'Lift', kind: 'lift' });
  f.places.push(...extra);
  return f;
}

export function demoBuilding(): Building {
  return {
    name: 'Alder School (invented)',
    floors: [
      level('Floor 1', ['Library', 'Front office', 'Nurse', 'Staff room'], ['Cafeteria', 'Kitchen', 'Restroom', 'Gym'], 'Entrance hall', [
        { x: 4, y: 11, name: 'Main entrance', kind: 'spot' },
        { x: 30, y: 11, name: 'Water fountain', kind: 'spot' },
      ]),
      level('Floor 2', ['Room 201', 'Room 202', 'Science lab', 'Room 204'], ['Art studio', 'Music room', 'Restroom 2', 'Room 205'], 'Second floor hall', []),
      level('Floor 3', ['Computer lab', 'Room 302', 'Counselor', 'Quiet room'], ['Room 303', 'Room 304', 'Restroom 3', 'Theatre'], 'Third floor hall', []),
    ],
    start: { floor: 0, x: 1, y: 12, heading: 1 },
  };
}
