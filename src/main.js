import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Maze, DIRS, N, opposite } from './maze.js';
import { RoomView, orientation, PITCH, HALF, HATCH, time } from './room.js';
import { Other } from './other.js';
import { Sky, Finale } from './sky.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const EYE = 1.6, FLOOR = -HALF + EYE;
const CORE = { stars: 1.1, atlas: 1.15, orb: 1.3, lattice: 0.35 }; // what stands in the middle of a room
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = THREE.MathUtils.clamp;
const ease = (t) => t * t * (3 - 2 * t);

class Game {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.ratio = Math.min(devicePixelRatio, 1.5);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#010204');
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 6000);
    this.camera.rotation.order = 'YXZ';
    this.lamp = new THREE.PointLight('#ffe9d0', 9, 9, 1.4); this.lamp.position.set(0.6, 1.6, 0.8);
    this.scene.add(new THREE.HemisphereLight('#cfe2ff', '#4a4038', 1.1), this.lamp);
    this.sky = new Sky(); this.scene.add(this.sky.group);
    this.composer = new EffectComposer(this.renderer);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.72);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.sound = new Sound();
    this.keys = new Set(); this.stick = new THREE.Vector2();
    this.begin((Math.random() * 2 ** 32) >>> 0);
    this.state = 'title';
    addEventListener('resize', () => this.resize()); this.resize();
  }

  begin(seed) {
    this.finale?.dispose(); this.finale = null;
    this.view?.dispose(); this.views?.forEach((v) => v.dispose());
    this.other?.figure.removeFromParent();
    this.maze = new Maze(seed);
    this.here = this.maze.start;
    this.view = new RoomView(this.here, this.maze); this.scene.add(this.view.group);
    this.views = [];                       // neighbours visible through an open hatch
    this.eye = new THREE.Vector3(0.9, FLOOR, 1.6);
    this.yaw = 0.35; this.pitch = 0.12; this.fall = 0; this.afloat = 0; this.shake = 0; this.stride = 0;
    this.visited = new Set([this.here.id]); this.turns = 0; this.clock = 0;
    this.turning = null; this.nextTurn = 48; this.warned = 0; this.glide = null; this.closing = []; this.grace = 0;
    this.other = new Other(this); this.scene.add(this.other.figure);
    this.sky.group.visible = false;
    this.state = 'play'; this.taught = {};
    this.refresh(); this.sound.mood(this.here.kind);
  }

  refresh() { for (const v of [this.view, ...this.views]) v.readMaze(this.other.met); }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.fov = w > h ? 74 : 88; this.camera.updateProjectionMatrix();
  }

  say(text, soft) {
    if (soft && this.hintUntil > performance.now()) return;
    $('hint').textContent = text; $('hint').style.opacity = 1;
    this.hintUntil = performance.now() + 3200 + text.length * 45;
  }
  teach(id, text) { if (!this.taught[id]) { this.taught[id] = true; this.say(text); } }

  // --- Hatches ---------------------------------------------------------------

  // The world face whose hatch a ray from the eye lands on, or -1.
  aim(ray) {
    let best = Infinity, face = -1;
    for (let a = 0; a < 3; a++) {
      const v = ray.getComponent(a);
      if (Math.abs(v) < 1e-5) continue;
      const t = (Math.sign(v) * HALF - this.eye.getComponent(a)) / v;
      if (t < best) { best = t; face = a * 2 + (v < 0 ? 1 : 0); }
    }
    const p = ray.clone().multiplyScalar(best).add(this.eye);
    const off = [0, 1, 2].filter((a) => a !== face >> 1).some((a) => Math.abs(p.getComponent(a)) > HATCH + 0.3);
    return off ? -1 : face;
  }

  canOpen() { return this.state === 'play' && !this.warned; }

  open(d) {
    const f = this.view.face(d), next = this.maze.neighbour(this.here, d);
    for (const g of this.view.faces) if (g !== f) g.target = 0;
    f.target = 1; this.sound.door();
    if (!next) return this.teach('void', 'Outside there is no ground. Only more of them.');
    if (!this.views.some((v) => v.d === d)) this.show(next, d);
    this.views.find((v) => v.d === d).face(opposite(d)).target = 1;
    this.teach('climb', `${touch ? 'Tap' : 'Click'} the open hatch again to climb through.`);
  }

  show(room, d) {
    const v = new RoomView(room, this.maze); v.d = d;
    v.group.position.set(...DIRS[d]).multiplyScalar(PITCH);
    v.readMaze(this.other.met);
    this.scene.add(v.group); this.views.push(v);
  }

  act(ray) {
    if (this.state !== 'play') return;
    if (this.here.kind === 'exit' && this.hitsDoor(ray)) {
      if (this.other.met) return this.leave();
      return this.say('There are two lamps on the frame. Only one is lit.');
    }
    const d = this.aim(ray);
    if (d < 0) return;
    const f = this.view.face(d);
    if (!f.target) { if (this.canOpen()) this.open(d); return; }
    if (!this.maze.neighbour(this.here, d)) { f.target = 0; this.sound.door(); return; }
    if (f.open > 0.6) this.climb(d);
  }

  hitsDoor(ray) {
    const o = this.view.group.worldToLocal(this.eye.clone());
    const r = ray.clone().applyQuaternion(this.view.group.quaternion.clone().invert());
    const t = -o.z / r.z, p = r.multiplyScalar(t).add(o);
    return t > 0 && Math.abs(p.x) < 0.7 && p.y < 0.3 && p.y > -HALF;
  }

  climb(d) {
    const dir = new THREE.Vector3(...DIRS[d]);
    const end = dir.clone().multiplyScalar(PITCH);
    if (d === 2 || d === 3) end.add(new THREE.Vector3(1.4, FLOOR, 1.4));
    else end.addScaledVector(dir, -(HALF - 0.75)).setY(FLOOR);
    this.glide = { d, t: 0, path: new THREE.CatmullRomCurve3([
      this.eye.clone(), dir.clone().multiplyScalar(HALF - 0.55), dir.clone().multiplyScalar(PITCH - HALF + 0.45), end,
    ], false, 'centripetal') };
    this.state = 'glide';
    for (let i = 0; i < 4; i++) this.sound.step({ at: 0.15 + i * 0.3 }, 0.12);
  }

  arrive() {
    const { d } = this.glide, old = this.view, dir = new THREE.Vector3(...DIRS[d]);
    this.view = this.views.find((v) => v.d === d);
    this.views.filter((v) => v !== this.view).forEach((v) => v.dispose());
    this.view.group.position.set(0, 0, 0);
    old.d = opposite(d); old.group.position.copy(dir).multiplyScalar(-PITCH);
    old.faces.forEach((f) => { if (f !== old.face(d)) f.open = f.target = 0; });
    this.views = [old];
    this.eye.addScaledVector(dir, -PITCH);
    this.here = this.view.room; this.visited.add(this.here.id);
    this.closing = [{ t: this.other.met ? 2.3 : 1, d: opposite(d) }];
    this.glide = null; this.state = 'play'; this.grace = 2.2;
    this.other.follow(d);
    this.sound.mood(this.here.kind);
    if (this.here.marks.length) this.teach('hand', 'A handprint by the hatch, still warm. Someone went that way.');
    else if (this.here.kind === 'lattice') this.teach('beam', 'The beams turn slowly. Walk round with them.');
    else if (this.here.kind === 'camp') this.teach('camp', 'The cup is still hot.');
    else if (this.here.kind === 'atlas') this.teach('atlas', 'It is this place. The white cube is you. The amber one is not.');
    else if (this.here.kind === 'exit') this.teach('exit', this.other.met ? 'Both lamps are lit. Go through together.' : 'A door, made for two people. You will have to find the other one.');
    else if (this.visited.size > 3) this.teach('dots', 'The dots above a hatch count the rooms beyond it. No dots means the edge.');
  }

  knock() {
    if (!['play', 'glide'].includes(this.state)) return;
    this.sound.knock(); this.shake = Math.max(this.shake, 0.08);
    this.other.hear();
  }

  onMeet() {
    this.say('There you are. They have been looking for you too.');
    this.refresh();
    const other = this.other;
    setTimeout(() => this.other === other && this.state !== 'end' && this.say('They know the way. Follow the gold dots: they count the rooms to the door.'), 6500);
  }

  // --- The turning -----------------------------------------------------------

  updateTurn(dt) {
    if (this.turning) {
      const t = this.turning;
      t.p = Math.min(1, t.p + dt / 6.5); t.amount = ease(t.p);
      const swell = Math.sin(Math.PI * t.p);
      this.shake = t.mine ? 0.12 : 0.1 * swell + 0.03;
      if (t.mine) {
        this.view.group.quaternion.slerpQuaternions(t.from, t.to, t.amount);
        this.afloat = Math.min(1, swell * 1.7);
        if (calm) this.fade('#000', swell * 1.6);
      }
      if (t.p === 1) {
        if (t.mine) { this.state = 'play'; this.afloat = 0; if (calm) this.fade('#000', 0); this.grace = 3; }
        this.refresh(); this.turning = null; this.sound.rumble(0); this.sound.tone(52, { to: 34, gain: 0.7, decay: 0.7 });
        this.nextTurn = 50 + Math.random() * 35;
        this.teach('turned', t.mine ? 'What was the wall is now the floor. Every hatch leads somewhere new.' : 'Part of the maze has moved. The rooms next door may have changed.');
      }
      return;
    }
    if (this.warned) {
      this.warned -= dt; this.shake = 0.05;
      if (this.warned <= 0) { this.warned = 0; this.startTurn(); }
      return;
    }
    if (this.state !== 'play' || this.other.leaving || this.other.path.length) return;
    if ((this.nextTurn -= dt) > 0) return;
    this.warned = 3.2; this.sound.rumble(0.8);
    this.view.faces.forEach((f) => { f.target = 0; });
    this.teach('rumble', 'The walls are humming. Something enormous is about to move.');
  }

  startTurn(slice) {
    if (!slice) {
      const axis = Math.floor(Math.random() * 3), mine = !this.turns || Math.random() < 0.5;
      let layer = this.here.pos[axis];
      if (!mine) layer = (layer + 1 + Math.floor(Math.random() * (N - 1))) % N;
      slice = { axis: mine && axis === 1 ? 0 : axis, layer, dir: Math.random() < 0.5 ? 1 : -1 };
      if (mine) slice.layer = this.here.pos[slice.axis];
    }
    const mine = this.here.pos[slice.axis] === slice.layer;
    this.views.forEach((v) => v.dispose()); this.views = [];
    this.view.faces.forEach((f) => { f.open = f.target = 0; });
    const from = this.view.group.quaternion.clone();
    this.maze.turn(slice); this.turns++;
    this.turning = { ...slice, mine, p: 0, amount: 0, from, to: orientation(this.here) };
    // Go the way the slice goes, not the shorter way the numbers might suggest.
    if (from.dot(this.turning.to) < 0) this.turning.to.set(...this.turning.to.toArray().map((x) => -x));
    if (mine) { this.state = 'turn'; this.fall = 0; }
    this.sound.rumble(mine ? 1.5 : 0.9);
  }

  // --- Endings ---------------------------------------------------------------

  fade(color, v) { const s = $('fade').style; s.background = color; s.opacity = clamp(v, 0, 1); }

  burn() {
    this.state = 'asleep'; this.sleep = 0; this.sound.zap();
  }

  updateSleep(dt) {
    const before = this.sleep; this.sleep += dt;
    if (before < 1 && this.sleep >= 1) {
      this.views.forEach((v) => v.dispose()); this.views = []; this.view.dispose();
      this.here = this.maze.pick((r) => r.kind === 'plain' && r !== this.here && r !== this.other.room);
      this.view = new RoomView(this.here, this.maze); this.scene.add(this.view.group); this.refresh();
      this.eye.set(0.9, FLOOR, 1.6); this.sound.mood('plain');
      if (this.other.met) { this.other.room = this.here; this.other.pos.set(-0.8, -HALF, 0.8); this.other.path = []; }
      this.other.leaving = null; this.other.seen = 0; if (!this.other.met) this.other.path = [];
    }
    this.fade('#fff4ea', this.sleep < 1 ? this.sleep * 4 : 1 - (this.sleep - 1.6) / 1.6);
    if (this.sleep > 3.2) { this.state = 'play'; this.fade('#fff', 0); this.say(this.other.met ? 'You wake in another room. They stayed with you.' : 'You wake in another room. Someone must have carried you.'); }
  }

  leave() {
    this.state = 'leaving'; this.sleep = 0; this.sound.meet(); document.exitPointerLock?.();
  }

  updateLeaving(dt) {
    this.sleep += dt;
    this.fade('#fff1dc', this.sleep / 2);
    if (this.sleep < 2.4) return;
    this.views.forEach((v) => v.dispose()); this.views = [];
    this.view.group.visible = false;
    this.finale = new Finale(this.maze, this.sky); this.scene.add(this.finale.group);
    this.state = 'end'; this.sound.mood('dawn'); this.sound.rumble(0);
    $('hint').style.opacity = 0; $('hud').style.opacity = 0; $('hud').classList.add('off');
    const minutes = Math.max(1, Math.round(this.clock / 60));
    $('tally').textContent = `You saw ${this.visited.size} of ${N ** 3} rooms in ${minutes} minute${minutes > 1 ? 's' : ''}, and the maze turned ${this.turns} time${this.turns === 1 ? '' : 's'}. In every one of those lights, someone is knocking on a wall.`;
    setTimeout(() => $('end').classList.remove('off'), 7000);
  }

  // --- Every frame -----------------------------------------------------------

  walk(dt) {
    const k = this.keys, has = (...c) => c.some((x) => k.has(x)) ? 1 : 0;
    const x = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft') + this.stick.x;
    const z = has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp') + this.stick.y;
    const v = new THREE.Vector3(x, 0, z); if (v.length() > 1) v.normalize();
    v.multiplyScalar(dt * 2.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.eye.add(v);
    if (this.eye.y > FLOOR) { this.fall += dt * 6; this.eye.y -= this.fall * dt; }
    if (this.eye.y <= FLOOR) { if (this.fall > 1.5) { this.sound.step({}, 0.3); this.shake = 0.1; } this.eye.y = FLOOR; this.fall = 0; }
    if ((this.stride += v.length()) > 0.85) { this.stride = 0; this.sound.step(); }
    this.confine();
  }

  confine() {
    const e = this.eye, lim = HALF - 0.32, core = CORE[this.here.kind] ?? 0, r = Math.hypot(e.x, e.z);
    if (r < core) { const s = r > 0.001 ? core / r : 0; if (s) { e.x *= s; e.z *= s; } else e.x = core; }
    e.x = clamp(e.x, -lim, lim); e.z = clamp(e.z, -lim, lim);
  }

  update(dt) {
    time.value += dt;
    this.sky.update(dt);
    if (this.state === 'end') {
      this.fade('#fff1dc', 1 - this.finale.t / 3);
      this.finale.update(dt, this.camera, this.other.figure);
      return;
    }
    const playing = this.state !== 'title';
    if (playing) this.clock += dt;
    this.shake *= Math.exp(-dt * 5);

    if (this.state === 'title') this.yaw += dt * 0.05;
    if (this.state === 'play') this.walk(dt);
    if (this.state === 'turn') {
      this.eye.y += (FLOOR + this.afloat * 0.85 - this.eye.y) * Math.min(1, dt * 3);
      this.eye.x *= 1 - dt * 0.25; this.eye.z *= 1 - dt * 0.25; this.confine();
    }
    if (this.state === 'glide') {
      this.glide.t = Math.min(1, this.glide.t + dt / 1.7);
      this.glide.path.getPoint(ease(this.glide.t), this.eye);
      if (this.glide.t === 1) this.arrive();
    }
    if (this.state === 'asleep') this.updateSleep(dt);
    if (this.state === 'leaving') this.updateLeaving(dt);
    if (this.state === 'end') return;
    if (playing && this.state !== 'leaving' && this.state !== 'asleep') this.updateTurn(dt);

    this.closing = this.closing.filter((c) => {
      if ((c.t -= dt) > 0) return true;
      this.view.face(c.d).target = 0;
      const beyond = this.views.find((v) => v.d === c.d); if (beyond) beyond.face(opposite(c.d)).target = 0;
      this.sound.door(); return false;
    });

    if (playing) this.other.update(dt);

    const context = { here: this.here, other: this.other.room, turning: this.turning, eye: this.eye, sound: this.sound, together: this.other.met };
    this.view.update(dt, context);
    for (const v of this.views) v.update(dt, context);
    // A neighbour is dropped once the hatch to it has shut.
    this.views = this.views.filter((v) => {
      const f = this.view.face(v.d);
      if (this.state === 'glide' || f.open || f.target) return true;
      v.dispose(); return false;
    });
    this.sky.group.visible = DIRS.some((_, d) => !this.maze.neighbour(this.here, d) && this.view.face(d).open > 0);

    this.grace -= dt;
    if (this.state === 'play' && this.here.kind === 'lattice' && this.grace < 0 && this.view.furniture.hits(this.eye)) this.burn();
    if (this.state === 'play' && this.here.kind === 'exit' && this.other.met) {
      const p = this.view.group.worldToLocal(this.eye.clone());
      if (Math.abs(p.z) < 0.3 && Math.abs(p.x) < 0.5 && p.y < 0.3) this.leave();
    }

    const j = calm ? 0 : this.shake * 0.12, t = time.value;
    this.camera.position.copy(this.eye).add(new THREE.Vector3(Math.sin(t * 47), Math.sin(t * 53 + 1), Math.sin(t * 41 + 2)).multiplyScalar(j));
    this.camera.rotation.set(this.pitch, this.yaw, calm ? 0 : Math.sin(t * 0.9) * 0.09 * this.afloat);

    const d = this.state === 'play' ? this.aim(this.pointerRay()) : -1;
    DIRS.forEach((_, i) => { const f = this.view.face(i); f.hover.value += ((i === d ? 1 : 0) - f.hover.value) * Math.min(1, dt * 10); });
    if (this.hintUntil && performance.now() > this.hintUntil) { $('hint').style.opacity = 0; this.hintUntil = 0; }
  }

  pointerRay(at = this.cursor) {
    const free = at && document.pointerLockElement !== $('view');
    const p = new THREE.Vector3(free ? at.x / innerWidth * 2 - 1 : 0, free ? 1 - at.y / innerHeight * 2 : 0, 0.5);
    this.camera.updateMatrixWorld();
    return p.unproject(this.camera).sub(this.camera.position).normalize();
  }

  look(dx, dy, k) {
    if (['title', 'end', 'leaving'].includes(this.state)) return;
    this.yaw -= dx * k; this.pitch = clamp(this.pitch - dy * k, -1.5, 1.5);
  }

  frame(now) {
    const raw = (now - (this.last ?? now)) / 1000; this.last = now;
    this.update(Math.min(raw, 0.05));
    this.composer.render();
    // Trade sharpness for smoothness on slower devices.
    if (raw > 0 && raw < 0.5) this.pace = (this.pace ?? 0.016) * 0.97 + raw * 0.03;
    this.settled = (this.settled ?? 0) + raw;
    if (this.settled > 2.5 && this.pace > 0.026 && this.ratio > 0.6) { this.ratio = Math.max(0.6, this.ratio * 0.8); this.settled = 0; this.resize(); }
  }
}

function fail(e) {
  console.error(e);
  $('title').querySelector('p').textContent = 'This game needs WebGL 2, and this browser could not start it. Try a recent version of Chrome, Safari, Edge or Firefox.';
  $('start').hidden = true; $('keys').hidden = true;
}

function bind(game) {
  const canvas = $('view'), stick = $('stick'), pointers = new Map();
  let lockWorks = false;
  const lock = () => { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* the frame may forbid it */ } };
  const locked = () => document.pointerLockElement === canvas;
  document.addEventListener('pointerlockchange', () => { if (locked()) lockWorks = true; showDot(); });
  const showDot = () => { $('dot').style.display = locked() ? 'block' : 'none'; };
  showDot();

  $('keys').textContent = touch
    ? 'Drag on the left to walk and on the right to look. Tap a hatch to open it. Best with headphones.'
    : 'WASD to walk, mouse to look, click a hatch to open it, F to knock. Best with headphones.';
  $('start').onclick = () => {
    game.sound.start(); game.state = 'play';
    $('title').classList.add('off'); $('hud').style.opacity = 1;
    if (!touch) lock();
    setTimeout(() => game.teach('open', `There are six ways out, and up and down are two of them. ${touch ? 'Tap' : 'Click'} a hatch.`), 1200);
    setTimeout(() => game.other.trust || game.teach('knock', `You can knock on the walls${touch ? '' : ' with F'}. Someone might hear.`), 26000);
  };
  $('again').onclick = () => {
    game.begin((Math.random() * 2 ** 32) >>> 0);
    $('end').classList.add('off'); $('hud').classList.remove('off'); $('hud').style.opacity = 1; if (!touch) lock();
  };
  $('knock').onclick = () => { game.knock(); $('knock').blur(); };
  $('mute').onclick = (e) => {
    const on = !game.sound.muted; game.sound.mute(on);
    e.target.textContent = on ? 'Sound off' : 'Sound on'; e.target.setAttribute('aria-pressed', on); e.target.blur();
  };

  canvas.addEventListener('pointerdown', (e) => {
    game.sound.ctx?.resume();
    if (locked()) return game.act(game.pointerRay());
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const walks = e.pointerType === 'touch' && e.clientX < innerWidth * 0.42 && ![...pointers.values()].some((p) => p.walks);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), far: 0, walks });
  });
  canvas.addEventListener('pointermove', (e) => {
    if (locked()) return game.look(e.movementX, e.movementY, 0.0022);
    if (e.pointerType === 'mouse') game.cursor = { x: e.clientX, y: e.clientY };
    const p = pointers.get(e.pointerId); if (!p) return;
    p.far = Math.max(p.far, Math.hypot(e.clientX - p.x0, e.clientY - p.y0));
    if (p.walks) {
      if (p.far > 8) {
        game.stick.set(e.clientX - p.x0, e.clientY - p.y0).divideScalar(48).clampLength(0, 1);
        stick.style.cssText = `display:block;left:${p.x0}px;top:${p.y0}px`;
        stick.firstElementChild.style.transform = `translate(${game.stick.x * 40}px,${game.stick.y * 40}px)`;
      }
    } else if (p.far > 6) game.look(e.clientX - p.x, e.clientY - p.y, -0.0052);
    p.x = e.clientX; p.y = e.clientY;
  });
  const release = (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    pointers.delete(e.pointerId);
    if (p.walks) { game.stick.set(0, 0); stick.style.display = 'none'; }
    if (e.type === 'pointerup' && p.far < 10 && performance.now() - p.t < 450) {
      if (e.pointerType === 'mouse' && lockWorks) return lock();
      game.act(game.pointerRay({ x: e.clientX, y: e.clientY }));
    }
  };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat && e.code === 'KeyF') game.knock();
    if (!e.repeat && e.code === 'KeyE') game.act(game.pointerRay());
    game.keys.add(e.code);
  });
  addEventListener('keyup', (e) => game.keys.delete(e.code));
  addEventListener('blur', () => game.keys.clear());
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

try {
  const game = new Game();
  bind(game);
  game.renderer.setAnimationLoop((t) => game.frame(t));
  if (import.meta.env.DEV) window.game = game; // for the browser checks
} catch (e) { fail(e); }
