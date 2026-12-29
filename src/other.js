// Someone else is in the maze. They obey the same rules: one room at a time,
// carried along when a slice turns. They are shy, and they answer knocks.
import * as THREE from 'three';
import { DIRS, distance } from './maze.js';
import { PITCH, HALF, time } from './room.js';

const NEEDED = 4; // answers and glimpses, each from a new room, before they trust you

function buildFigure() {
  // A person sketched in points: capsules for limbs, a sphere for the head.
  const parts = [
    [[0, 1.6, 0], [0, 1.64, 0], .105, 260], [[0, .98, 0], [0, 1.36, 0], .15, 420],
    [[-.09, .9, 0], [-.12, .08, 0], .062, 230], [[.09, .9, 0], [.12, .08, 0], .062, 230],
    [[-.2, 1.36, 0], [-.29, .84, .05], .042, 170], [[.2, 1.36, 0], [.29, .84, .05], .042, 170],
  ];
  const at = [], limb = [];
  parts.forEach(([a, b, r, n], part) => {
    for (let i = 0; i < n; i++) {
      const t = Math.random(), v = new THREE.Vector3().randomDirection().multiplyScalar(r * Math.cbrt(.4 + Math.random() * .6));
      at.push(a[0] + (b[0] - a[0]) * t + v.x, a[1] + (b[1] - a[1]) * t + v.y, a[2] + (b[2] - a[2]) * t + v.z * .8);
      limb.push(part < 2 ? 0 : (part % 2 ? -1 : 1) * (part > 3 ? -1 : 1) * t);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('limb', new THREE.Float32BufferAttribute(limb, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uShow: { value: 0 }, uWalk: { value: 0 } },
    vertexShader: `uniform float uTime,uShow,uWalk; attribute float limb; varying float vB;
      void main(){ vec3 p=position; float h=fract(sin(dot(position,vec3(12.9,78.2,37.7)))*43758.5);
        p.z+=limb*sin(uTime*7.)*.26*uWalk; p.y+=abs(sin(uTime*7.))*.03*uWalk;
        p+=.012*vec3(sin(uTime*2.+h*30.),cos(uTime*1.7+h*50.),sin(uTime*2.3+h*70.));
        float loose=step(.93,h); p.y+=loose*fract(uTime*.25+h*13.)*.5; p.xz*=1.+loose*.35;
        p+=(1.-uShow)*(vec3(fract(h*91.),fract(h*57.),fract(h*23.))-.5)*1.6;
        vB=(.45+.55*sin(uTime*3.+h*60.)*.5+.3)*uShow*(1.-loose*.4);
        vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(24./max(.3,-v.z),1.5,14.); }`,
    fragmentShader: 'varying float vB; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.34,.165,.06)*vB*smoothstep(.5,.05,r),1.); }',
  }));
  p.frustumCulled = false;
  return p;
}

export class Other {
  constructor(game) {
    this.game = game;
    this.room = game.maze.otherStart;
    this.figure = buildFigure();
    this.pos = new THREE.Vector3(1.4, 0, -1.4); // feet, relative to the room you are in
    this.path = [];
    this.trust = 0; this.met = false; this.summoned = false;
    this.wait = 9; this.seen = 0; this.leaving = null; this.show = 0; this.quiet = 0; this.reply = 0; this.entering = 0;
    this.rest = 14; this.lastAnswer = null;
  }

  get rooms() { return this.game.maze; }
  get gap() { return distance(this.room.pos, this.game.here.pos); }

  // Which world face of your room they are behind, or -1.
  get side() { return DIRS.findIndex((_, d) => this.rooms.neighbour(this.game.here, d) === this.room); }

  bearing() {
    const v = new THREE.Vector3(...this.room.pos).sub(new THREE.Vector3(...this.game.here.pos));
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.game.camera.quaternion);
    return { pan: v.lengthSq() ? THREE.MathUtils.clamp(v.normalize().dot(right), -.95, .95) : 0, near: Math.max(0, 1 - this.gap * .24) };
  }

  hear() {
    if (this.met) { this.reply = .9; return; }
    if (this.quiet > 0) return;
    this.quiet = 2.6;
    this.summoned = true;
    if (this.gap <= 4) this.reply = 1.3;
    else this.game.say('Silence. If anyone is there, they are far away.');
  }

  answer() {
    this.game.sound.knock(this.bearing());
    if (this.met) return;
    this.wait = Math.min(this.wait, 2);
    // Only an answer in a new room counts: you have to go looking for each other.
    if (this.lastAnswer === this.game.here) return this.game.say('They answer again. Try from another room.');
    this.lastAnswer = this.game.here;
    this.trust = Math.min(NEEDED, this.trust + 1);
    this.game.say(['', 'Something knocks back.', 'They are answering you. Listen for the side it comes from.', 'They remember your knock.', 'They are coming to you. Stay where you are.'][this.trust]);
  }

  // Where their room sits relative to yours, if it can be seen.
  offset() {
    if (this.room === this.game.here) return new THREE.Vector3();
    const v = this.game.views.find((x) => x.room === this.room);
    return v ? v.group.position.clone() : null;
  }

  move(d, view) {
    const next = this.rooms.neighbour(this.room, d);
    if (!next) return;
    const local = this.rooms.worldToLocal(this.room, d);
    if (!this.room.marks.includes(local)) {
      this.room.marks.push(local);
      view?.leaveHand(local);
    }
    this.room = next;
  }

  meet() {
    if (this.met) return;
    this.met = true; this.leaving = null; this.trust = NEEDED;
    this.game.sound.meet();
    this.game.onMeet();
  }

  update(dt) {
    const g = this.game;
    this.quiet -= dt;
    if (this.reply > 0 && (this.reply -= dt) <= 0) this.answer();

    if (!this.met && g.state === 'play') this.wander(dt);

    // The glow round the hatch they are behind.
    const side = this.met ? -1 : this.side;
    DIRS.forEach((_, d) => {
      const f = g.view.face(d), want = d === side && !this.leaving ? 1 : 0;
      f.leak.value += (want - f.leak.value) * Math.min(1, dt * 1.5);
    });

    this.walk(dt);
  }

  wander(dt) {
    const g = this.game, off = this.offset();
    if (this.leaving) return;

    if (off) { // you can see them
      const view = off.lengthSq() ? g.views.find((v) => v.room === this.room) : g.view;
      if (this.show < .05 && !this.seen) {
        // Through a hatch you find them hovering just beyond it, looking back at you.
        if (off.lengthSq()) this.pos.copy(off).multiplyScalar(1.12).add(new THREE.Vector3(0, view.d > 1 && view.d < 4 ? -.9 : -.75, 0));
        else this.pos.set(this.rooms.random() < .5 ? 1.5 : -1.5, -HALF, this.rooms.random() < .5 ? 1.5 : -1.5);
      }
      const open = g.view.faces.some((f) => f.open > .6) || !off.lengthSq();
      if (open) this.seen += dt;
      if (this.trust >= NEEDED - 1 && this.seen > .8) return this.meet();
      if (this.seen > 1.7) {
        const exits = DIRS.map((_, d) => d).filter((d) => { const n = this.rooms.neighbour(this.room, d); return n && n !== g.here && !g.views.some((v) => v.room === n); });
        const d = exits[Math.floor(this.rooms.random() * exits.length)];
        const dir = new THREE.Vector3(...DIRS[d]);
        const door = view.face(d); door.target = 1; g.sound.door(); g.sound.shy();
        const gate = off.clone().addScaledVector(dir, HALF); gate.y -= .9;
        this.path = [gate, gate.clone().addScaledVector(dir, 1.4)];
        this.leaving = { d, view, door };
        this.trust = Math.min(NEEDED - 1, this.trust + 1);
        g.say(this.trust > 1 ? 'They looked back this time. Knock, and wait.' : 'Someone was here. Now they are gone.');
      }
      return;
    }
    this.seen = 0;

    // Trusted and next door: they open the hatch themselves.
    if (this.trust >= NEEDED && this.side >= 0 && g.canOpen()) {
      this.entering += dt;
      if (this.entering > 2.5) {
        const d = this.side, dir = new THREE.Vector3(...DIRS[d]);
        g.open(d);
        this.pos.copy(dir).multiplyScalar(PITCH); this.pos.y -= HALF;
        this.room = g.here;
        const gate = dir.clone().multiplyScalar(HALF); gate.y -= .9;
        this.path = [gate]; this.seen = .01; this.show = .06;
        g.sound.knock(this.bearing(), 1);
        this.meet();
      }
      return;
    }
    this.entering = 0;

    this.rest -= dt;
    if (this.rest <= 0) { // small signs of life
      this.rest = 10 + this.rooms.random() * 12;
      if (this.gap <= 2) {
        if (this.gap === 1 && this.rooms.random() < .6) { g.sound.knock(this.bearing(), 1); g.say('Something moved behind the wall.', true); }
        else for (let i = 0; i < 4; i++) g.sound.step({ at: i * .42, pan: this.bearing().pan, cut: 500 }, .16);
      }
    }

    this.wait -= dt;
    if (this.wait > 0) return;
    if (this.summoned) {
      this.wait = 3;
      if (this.gap <= 1) { this.wait = 14; this.summoned = false; return; }
      this.move(this.rooms.stepToward(this.room, g.here));
    } else {
      this.wait = 8 + this.rooms.random() * 7;
      if (this.gap > 3) return this.move(this.rooms.stepToward(this.room, g.here));
      const ways = DIRS.map((_, d) => d).filter((d) => { const n = this.rooms.neighbour(this.room, d); return n && n !== g.here && distance(n.pos, g.here.pos) <= 3; });
      if (ways.length) this.move(ways[Math.floor(this.rooms.random() * ways.length)]);
    }
  }

  // You went through hatch d; everything has just been re-centred on the new room.
  follow(d) {
    const dir = new THREE.Vector3(...DIRS[d]);
    this.pos.addScaledVector(dir, -PITCH);
    this.path.forEach((p) => p.addScaledVector(dir, -PITCH));
    if (!this.met) return;
    this.room = this.game.here;
    const gate = dir.clone().multiplyScalar(-HALF); gate.y -= .9;
    this.path = [gate.clone().addScaledVector(dir, -1), gate.clone().addScaledVector(dir, .8)];
  }

  beside() {
    const eye = this.game.eye, v = new THREE.Vector3(this.pos.x - eye.x, 0, this.pos.z - eye.z);
    if (v.lengthSq() < .01) v.set(1, 0, 0);
    if (v.length() > 1.2 && v.length() < 2.2 && Math.max(Math.abs(this.pos.x), Math.abs(this.pos.z)) < 2.1) v.setLength(v.length());
    else v.setLength(1.6);
    v.add(eye);
    if (Math.abs(v.x) > 2.05) { v.z += Math.sign(-eye.z || 1) * .8; }
    v.x = THREE.MathUtils.clamp(v.x, -2, 2); v.z = THREE.MathUtils.clamp(v.z, -2, 2);
    v.y = -HALF + this.game.afloat * 1.3;
    return v;
  }

  walk(dt) {
    const g = this.game, u = this.figure.material.uniforms;
    let moving = false;
    const goal = this.path[0] ?? (this.met ? this.beside() : null);
    if (goal) {
      const v = goal.clone().sub(this.pos), far = v.length(), step = dt * (this.path.length ? 3 : 1.7);
      if (far > .06) {
        moving = Math.hypot(v.x, v.z) > .05;
        this.pos.addScaledVector(v, Math.min(1, step / far));
        if (moving) this.turnTo(Math.atan2(v.x, v.z), dt * 7);
      }
      if (far <= Math.max(step, .06) && this.path.length) this.path.shift();
    }
    if (!moving && this.met) this.turnTo(Math.atan2(g.eye.x - this.pos.x, g.eye.z - this.pos.z), dt * 3);
    if (!moving && !this.met) this.turnTo(Math.atan2(g.eye.x - this.pos.x, g.eye.z - this.pos.z), dt * 4);

    if (this.leaving && !this.path.length) {
      const { d, view, door } = this.leaving;
      door.target = 0;
      this.move(d, view);
      this.leaving = null; this.seen = 0; this.wait = 7; this.show = 0;
    }
    const visible = this.met || this.leaving || this.offset();
    this.show += ((visible ? 1 : 0) - this.show) * Math.min(1, dt * (visible ? 2.2 : 8));
    this.figure.visible = this.show > .02 && !!visible;
    this.figure.position.copy(this.pos);
    u.uShow.value = this.show;
    u.uWalk.value += ((moving ? 1 : 0) - u.uWalk.value) * Math.min(1, dt * 6);
  }

  turnTo(a, k) {
    const r = this.figure.rotation;
    r.y += Math.atan2(Math.sin(a - r.y), Math.cos(a - r.y)) * Math.min(1, k);
  }
}
