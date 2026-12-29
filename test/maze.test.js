import test from 'node:test';
import assert from 'node:assert/strict';
import { Maze, N, DIRS, opposite, distance } from '../src/maze.js';

const slices = [];
for (const axis of [0, 1, 2]) for (let layer = 0; layer < N; layer++) for (const dir of [1, -1]) slices.push({ axis, layer, dir });

test('same seed, same maze', () => {
  assert.deepEqual(new Maze(7).rooms, new Maze(7).rooms);
});

test('there is one exit, away from the start, and the other one starts nearby', () => {
  for (let s = 0; s < 200; s++) {
    const m = new Maze(s);
    assert.equal(m.rooms.filter((r) => r.kind === 'exit').length, 1);
    assert.ok(distance(m.exit.pos, m.start.pos) >= 4);
    assert.equal(distance(m.otherStart.pos, m.start.pos), 2);
  }
});

test('turning keeps every cell filled exactly once', () => {
  const m = new Maze(1);
  for (let i = 0; i < 500; i++) {
    m.turn(slices[Math.floor(m.random() * slices.length)]);
    assert.equal(new Set(m.rooms.map((r) => r.pos.join())).size, N ** 3);
    for (const r of m.rooms) assert.equal(m.at(r.pos), r);
  }
});

test('a turn and its reverse cancel, and four turns are a full circle', () => {
  for (const s of slices) {
    const m = new Maze(3);
    const before = JSON.stringify(m.rooms);
    m.turn(s); m.turn({ ...s, dir: -s.dir });
    assert.equal(JSON.stringify(m.rooms), before);
    for (let i = 0; i < 4; i++) m.turn(s);
    assert.equal(JSON.stringify(m.rooms), before);
  }
});

test('rooms stay rigid: opposite faces stay opposite, and mapping inverts', () => {
  const m = new Maze(9);
  for (let i = 0; i < 60; i++) m.turn(slices[Math.floor(m.random() * slices.length)]);
  for (const r of m.rooms) for (let l = 0; l < 6; l++) {
    const w = m.localToWorld(r, l);
    assert.equal(m.worldToLocal(r, w), l);
    assert.equal(m.localToWorld(r, opposite(l)), opposite(w));
  }
});

test('hatches agree from both sides, and only the hull opens on nothing', () => {
  const m = new Maze(4);
  for (const r of m.rooms) for (let d = 0; d < DIRS.length; d++) {
    const n = m.neighbour(r, d);
    assert.equal(n === null, m.roomsBeyond(r, d) === 0);
    if (n) assert.equal(m.neighbour(n, opposite(d)), r);
  }
});

test('stepping toward a room always arrives', () => {
  const m = new Maze(5);
  let at = m.start, steps = 0;
  while (at !== m.exit) { at = m.neighbour(at, m.stepToward(at, m.exit)); steps++; }
  assert.equal(steps, distance(m.start.pos, m.exit.pos));
});
