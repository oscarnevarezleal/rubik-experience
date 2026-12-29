// The maze as pure data: which room sits in which cell, and how it is turned.
// No rendering in here, so the rules can be tested on their own.

export const N = 5;
export const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const opposite = (d) => d ^ 1;

// Room kinds and how many of each a maze holds. The rest are 'plain'.
const WONDERS = {
  stars: 8, dawn: 8, garden: 8, rain: 7, atlas: 6, orb: 8,
  chimes: 7, camp: 7, endless: 8, glow: 8, lattice: 7,
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Quarter turn of a vector about an axis (0 x, 1 y, 2 z); dir is +1 or -1.
export function quarter(v, axis, dir) {
  const b = (axis + 1) % 3, c = (axis + 2) % 3;
  const out = [...v];
  out[b] = -dir * v[c] + 0; // + 0 turns -0 into 0
  out[c] = dir * v[b] + 0;
  return out;
}

const dirIndex = (v) => DIRS.findIndex((d) => d.every((x, i) => x === v[i]));
const key = (p) => p[0] + N * (p[1] + N * p[2]);
export const distance = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0);

export class Maze {
  constructor(seed) {
    this.seed = seed;
    this.random = rng(seed);
    const kinds = Object.entries(WONDERS).flatMap(([k, n]) => Array(n).fill(k));
    while (kinds.length < N ** 3) kinds.push('plain');
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    this.rooms = kinds.map((kind, id) => ({
      id, kind,
      seed: Math.floor(this.random() * 1e9),
      hue: Math.floor(this.random() * 7),
      pos: [id % N, Math.floor(id / N) % N, Math.floor(id / N / N)],
      // Images of the room's own x, y, z axes in world space.
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      marks: [], // local faces on which the other one left a handprint
    }));
    this.reindex();

    const mid = (N - 1) / 2;
    this.start = this.at([mid, mid, mid]);
    this.start.kind = 'plain';
    this.exit = this.pick((r) => distance(r.pos, this.start.pos) >= 4);
    this.exit.kind = 'exit';
    this.otherStart = this.pick((r) => r !== this.exit && distance(r.pos, this.start.pos) === 2);
  }

  reindex() {
    this.grid = [];
    for (const r of this.rooms) this.grid[key(r.pos)] = r;
  }

  pick(test) {
    const ok = this.rooms.filter(test);
    return ok[Math.floor(this.random() * ok.length)];
  }

  at(pos) {
    return pos.every((x) => x >= 0 && x < N) ? this.grid[key(pos)] : null;
  }

  neighbour(room, d) {
    return this.at(room.pos.map((x, i) => x + DIRS[d][i]));
  }

  // How many rooms lie beyond the hatch facing world direction d.
  roomsBeyond(room, d) {
    const axis = d >> 1;
    return d & 1 ? room.pos[axis] : N - 1 - room.pos[axis];
  }

  localToWorld(room, local) {
    const v = DIRS[local];
    return dirIndex([0, 1, 2].map((i) => room.axes.reduce((s, a, j) => s + a[i] * v[j], 0)));
  }

  worldToLocal(room, world) {
    return DIRS.findIndex((_, l) => this.localToWorld(room, l) === world);
  }

  // Turn one slice a quarter, exactly like a Rubik's cube. Returns the moved rooms.
  turn({ axis, layer, dir }) {
    const mid = (N - 1) / 2;
    const moved = this.rooms.filter((r) => r.pos[axis] === layer);
    for (const r of moved) {
      r.pos = quarter(r.pos.map((x) => x - mid), axis, dir).map((x) => x + mid);
      r.axes = r.axes.map((a) => quarter(a, axis, dir));
    }
    this.reindex();
    return moved;
  }

  // First step of a shortest route; a full grid has no walls to go round.
  stepToward(from, to) {
    const options = DIRS.map((_, d) => d).filter((d) => {
      const n = this.neighbour(from, d);
      return n && distance(n.pos, to.pos) < distance(from.pos, to.pos);
    });
    return options.length ? options[Math.floor(this.random() * options.length)] : -1;
  }
}
