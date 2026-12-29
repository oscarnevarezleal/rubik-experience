// What a room holds. Each builder returns { object, update(dt, context) }, in the
// room's own frame: when a slice turns, a tree really does end up on the wall.
import * as THREE from 'three';
import { N, rng, DIRS } from './maze.js';
import { roomColor, time, HALF } from './room.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const solid = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const glow = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
const mesh = (g, m, p) => { const o = new THREE.Mesh(g, m); if (p) o.position.copy(p); return o; };

function points(n, place, { color = '#ffffff', size = 0.05, k = 1.5 } = {}) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set(place(i), i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(k) }, uSize: { value: size } },
    vertexShader: 'uniform float uSize; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(uSize*900./max(.2,-v.z),1.,40.); }',
    fragmentShader: 'uniform vec3 uColor; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(uColor*smoothstep(.5,.0,r),1.); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false;
  return p;
}

// The whole maze in miniature, turning whenever the real one turns.
export class Miniature {
  constructor(maze, scale) {
    this.maze = maze; this.scale = scale;
    const m = new THREE.MeshBasicMaterial();
    this.object = new THREE.InstancedMesh(new THREE.BoxGeometry(0.74, 0.74, 0.74), m, N ** 3);
    this.object.frustumCulled = false;
    this.object.scale.setScalar(scale);
    this.lift = null; // set while a slice is moving
    this.draw(null, null);
  }
  draw(here, other, turning) {
    const M = new THREE.Matrix4(), T = new THREE.Matrix4(), c = new THREE.Color(), mid = (N - 1) / 2;
    const pulse = 0.6 + 0.4 * Math.sin(time.value * 4);
    for (const r of this.maze.rooms) {
      M.makeTranslation(r.pos[0] - mid, r.pos[1] - mid, r.pos[2] - mid);
      const lit = r === here || r === other;
      M.scale(V(1, 1, 1).setScalar(lit ? 1 : 0.62));
      // The data has already turned; wind the moving slice back to where it is now.
      if (turning && r.pos[turning.axis] === turning.layer) {
        T.makeRotationAxis(V(...DIRS[turning.axis * 2]), -turning.dir * Math.PI / 2 * (1 - turning.amount));
        M.premultiply(T);
      }
      this.object.setMatrixAt(r.id, M);
      c.set(roomColor(r)).multiplyScalar(0.55);
      if (r === other) c.setRGB(2.4, 1.2, 0.35).multiplyScalar(pulse);
      if (r === here) c.setRGB(1.8, 2, 2.2).multiplyScalar(pulse);
      this.object.setColorAt(r.id, c);
    }
    this.object.instanceMatrix.needsUpdate = true;
    this.object.instanceColor.needsUpdate = true;
  }
}

const builders = {
  stars() {
    const o = new THREE.Group();
    const planet = mesh(new THREE.SphereGeometry(0.55, 40, 24), solid('#c98a5a', { emissive: '#3a1c10' }));
    const rings = new THREE.Group();
    for (let i = 0; i < 5; i++) rings.add(mesh(new THREE.RingGeometry(0.75 + i * 0.13, 0.84 + i * 0.13, 80),
      new THREE.MeshBasicMaterial({ color: ['#a98d6c', '#d8c09a', '#80674e', '#c0a27c', '#6b5a48'][i], side: THREE.DoubleSide, transparent: true, opacity: 0.75 })));
    rings.rotation.x = Math.PI / 2 - 0.35;
    const moon = mesh(new THREE.SphereGeometry(0.09, 16, 12), solid('#dfe6ee', { emissive: '#30343a' }));
    o.add(planet, rings, moon); o.position.y = 0.35;
    return { object: o, update() { const t = time.value * 0.35; planet.rotation.y = t; moon.position.set(Math.cos(t) * 1.75, Math.sin(t) * 0.5, Math.sin(t) * 1.75); } };
  },

  dawn({ room }) {
    // Paper birds.
    const n = 46, r = rng(room.seed);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .12, 0, 0, -.1, .17, .05, -.04, 0, 0, .12, -.17, .05, -.04, 0, 0, -.1], 3));
    g.computeVertexNormals();
    const o = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#b9a694', side: THREE.DoubleSide }), n);
    o.frustumCulled = false;
    const birds = Array.from({ length: n }, () => [r() * 6.28, 1 + r() * 1.1, r() * 2.6 - 0.9, 0.5 + r() * 0.5, r() * 6]);
    const d = new THREE.Object3D();
    return { object: o, update() {
      birds.forEach(([a, rad, y, s, ph], i) => {
        const t = a + time.value * s * 0.7;
        d.position.set(Math.cos(t) * rad, y + Math.sin(t * 2 + ph) * 0.3, Math.sin(t) * rad);
        d.rotation.set(0, -t, 0.35); d.scale.set(.7, 1 + 3 * Math.sin(time.value * 9 + ph), .7);
        d.updateMatrix(); o.setMatrixAt(i, d.matrix);
      });
      o.instanceMatrix.needsUpdate = true;
    } };
  },

  garden({ room }) {
    const o = new THREE.Group(), r = rng(room.seed), bark = solid('#4b3626');
    const tips = [];
    const grow = (from, dir, len, rad, depth) => {
      const to = from.clone().addScaledVector(dir, len);
      const b = mesh(new THREE.CylinderGeometry(rad * 0.68, rad, len, 7), bark, from.clone().lerp(to, 0.5));
      b.quaternion.setFromUnitVectors(V(0, 1, 0), dir); o.add(b);
      if (depth === 0) return tips.push(to);
      if (depth < 3) tips.push(to);
      for (let i = 0; i < 3; i++) grow(to, dir.clone().add(V(r() - .5, r() * .5, r() - .5).multiplyScalar(1.7)).normalize(), len * 0.74, rad * 0.66, depth - 1);
    };
    grow(V(1.15, -HALF, -1.15), V(-0.08, 1, 0.08).normalize(), 1.15, 0.13, 3);
    const d = new THREE.Object3D(), c = new THREE.Color();
    const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.1, 0), solid('#ffffff', { flatShading: true }), tips.length * 7);
    for (let i = 0; i < leaves.count; i++) {
      const t = tips[Math.floor(i / 7)];
      d.position.set(t.x + (r() - .5) * .55, t.y + (r() - .5) * .45, t.z + (r() - .5) * .55);
      d.position.clampScalar(-2.4, 2.4);
      d.rotation.set(r() * 6, r() * 6, 0); d.scale.setScalar(0.6 + r()); d.updateMatrix();
      leaves.setMatrixAt(i, d.matrix); leaves.setColorAt(i, c.setHSL(0.27 + r() * 0.12, 0.5, 0.32 + r() * 0.2));
    }
    const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.018, 0.3, 3), solid('#ffffff'), 1500);
    for (let i = 0; i < 1500; i++) {
      let x, z; do { x = r() * 4.8 - 2.4; z = r() * 4.8 - 2.4; } while (Math.max(Math.abs(x), Math.abs(z)) < 1.02);
      d.position.set(x, -HALF + 0.1, z); d.rotation.set((r() - .5) * .7, 0, (r() - .5) * .7); d.scale.setScalar(0.6 + r() * .9); d.updateMatrix();
      grass.setMatrixAt(i, d.matrix); grass.setColorAt(i, c.setHSL(0.26 + r() * 0.1, 0.55, 0.2 + r() * 0.2));
    }
    const home = Array.from({ length: 45 }, () => [r() * 4.4 - 2.2, r() * 3.6 - 2.1, r() * 4.4 - 2.2, r() * 9]);
    const flies = points(45, (i) => home[i].slice(0, 3), { color: '#d8ff70', size: 0.045, k: 2 });
    o.add(leaves, grass, flies);
    return { object: o, update() {
      const p = flies.geometry.attributes.position, t = time.value * 0.5;
      home.forEach(([x, y, z, h], i) => p.setXYZ(i, x + Math.sin(t + h) * .35, y + Math.sin(t * 1.4 + h * 2) * .3, z + Math.cos(t * .8 + h) * .35));
      p.needsUpdate = true;
    } };
  },

  rain({ room }) {
    // It falls upward.
    const n = 700, r = rng(room.seed), g = new THREE.BufferGeometry(), a = new Float32Array(n * 6);
    const drops = Array.from({ length: n }, () => [r() * 4.9 - 2.45, r() * 5, r() * 4.9 - 2.45, 1.2 + r() * 1.3]);
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#a8e4ff', transparent: true, opacity: 0.65 }));
    o.frustumCulled = false;
    return { object: o, update() {
      drops.forEach(([x, y, z, s], i) => { const h = (y + time.value * s) % 5 - 2.5; a.set([x, h, z, x, Math.min(h + s * .09, 2.5), z], i * 6); });
      g.attributes.position.needsUpdate = true;
    } };
  },

  atlas({ maze }) {
    const mini = new Miniature(maze, 0.3), o = new THREE.Group();
    o.add(mini.object); o.position.y = 0.1;
    return { object: o, update(dt, { here, other, turning }) { o.rotation.y += dt * 0.12; mini.draw(here, other, turning); } };
  },

  orb() {
    // A sea with nothing holding it.
    const g = new THREE.IcosahedronGeometry(0.95, 24);
    const o = mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: time }, transparent: true,
      vertexShader: `uniform float uTime; varying vec3 vN,vV; varying float vH;
        void main(){ vec3 p=position; vec3 n=normalize(p);
          vH=sin(p.x*4.+uTime*1.3)*sin(p.y*5.-uTime)*.06+sin(p.z*7.+uTime*1.7)*.025; p+=n*vH;
          vec4 w=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*n+vec3(cos(p.x*9.+uTime*2.),sin(p.y*8.+uTime),cos(p.z*9.))*.12);
          vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vN,vV; varying float vH;
        void main(){ vec3 n=normalize(vN); float f=pow(1.-max(dot(n,vV),0.),2.5); float s=pow(max(dot(reflect(-vV,n),normalize(vec3(.4,.8,.3))),0.),50.);
          gl_FragColor=vec4(mix(vec3(.01,.12,.2),vec3(.35,1.,1.05),f)+s*1.6+vH*1.5,.72+f*.28); }`,
    }));
    o.position.y = 0.3;
    return { object: o };
  },

  chimes({ room }) {
    // Hanging bars that sing as you pass.
    const o = new THREE.Group(), r = rng(room.seed), bars = [];
    const g = new THREE.CylinderGeometry(0.035, 0.035, 1, 10);
    const string = new THREE.CylinderGeometry(0.004, 0.004, 1, 3), sm = solid('#888888');
    for (let i = 0; i < 26; i++) {
      const a = i * 2.399, rad = 1.12 + (i / 26) * 1.0, len = 0.6 + (i % 7) * 0.2, top = 1.2 - r() * .4;
      const pivot = new THREE.Group(); pivot.position.set(Math.cos(a) * rad, HALF, Math.sin(a) * rad);
      const m = new THREE.MeshStandardMaterial({ color: '#d9c28a', metalness: 0.55, roughness: 0.3, emissive: '#e8b060', emissiveIntensity: 0.12 });
      const b = mesh(g, m, V(0, top - HALF - len / 2, 0)); b.scale.y = len;
      const s = mesh(string, sm, V(0, (top - HALF) / 2, 0)); s.scale.y = HALF - top;
      pivot.add(b, s); o.add(pivot);
      bars.push({ pivot, m, note: [0, 2, 4, 7, 9, 12, 14][i % 7], ring: 0, near: true, at: V() });
    }
    return { object: o, update(dt, { eye, sound }) {
      for (const b of bars) {
        b.pivot.getWorldPosition(b.at);
        const near = Math.hypot(b.at.x - eye.x, b.at.z - eye.z) < 0.5;
        if (near && !b.near) { b.ring = 1; sound.chime(b.note); }
        b.near = near; b.ring *= Math.exp(-dt * 1.1);
        b.pivot.rotation.z = Math.sin(time.value * 5) * 0.12 * b.ring + Math.sin(time.value * .8 + b.note) * .01;
        b.m.emissiveIntensity = 0.12 + b.ring * 2;
      }
    } };
  },

  camp() {
    // Someone was sitting here a moment ago.
    const o = new THREE.Group(), wood = solid('#7a5230'), y = -HALF;
    const box = (w, h, d, x, yy, z, m = wood) => { const b = mesh(new THREE.BoxGeometry(w, h, d), m, V(x, y + yy, z)); o.add(b); return b; };
    box(.5, .05, .5, 1.6, .46, -1.5); box(.05, .55, .5, 1.85, .75, -1.5);
    for (const [x, z] of [[1.38, -1.72], [1.82, -1.72], [1.38, -1.28], [1.82, -1.28]]) box(.05, .46, .05, x, .23, z);
    box(.6, .05, .6, 1.65, .5, -.55); box(.08, .5, .08, 1.65, .25, -.55);
    o.add(mesh(new THREE.CylinderGeometry(.05, .04, .1, 14), solid('#e8e4da'), V(1.5, y + .58, -.45)));
    const lamp = mesh(new THREE.SphereGeometry(.09, 16, 12), glow('#ffb45e', 2.4), V(1.78, y + .68, -.65));
    o.add(lamp, mesh(new THREE.CylinderGeometry(.06, .08, .06, 12), solid('#333333'), V(1.78, y + .56, -.65)));
    box(.9, .1, 1.8, -1.85, .06, -1.2, solid('#5a6a72')); box(.6, .1, .32, -1.85, .15, -1.85, solid('#d8d2c4'));
    // Tally of days on the wall, and paper cubes on the floor.
    const chalk = glow('#d8d0c0', .8);
    for (let i = 0; i < 37; i++) {
      const five = i % 5 === 4, k = Math.floor(i / 5);
      const t = box(.015, five ? .34 : .22, .005, -2.1 + (k % 4) * .28 + (five ? .075 : (i % 5) * .045), 2.0 - Math.floor(k / 4) * .36, -2.485, chalk);
      if (five) t.rotation.z = 1;
    }
    for (let i = 0; i < 6; i++) { const c = box(.13, .13, .13, 1.3 + (i % 3) * .3, .065, .7 + Math.floor(i / 3) * .35, solid(['#d8432f', '#2f7de0', '#e0c32a'][i % 3])); c.rotation.y = i; }
    const steam = points(14, () => [0, 0, 0], { color: '#ffffff', size: .035, k: .25 });
    o.add(steam);
    return { object: o, update() {
      lamp.material.color.setRGB(2.4, 1.2, .45).multiplyScalar(.92 + .08 * Math.sin(time.value * 11) * Math.sin(time.value * 3.1));
      const p = steam.geometry.attributes.position;
      for (let i = 0; i < 14; i++) { const t = (time.value * .22 + i / 14) % 1; p.setXYZ(i, 1.5 + Math.sin(t * 7 + i) * .03, y + .64 + t * .4, -.45); }
      p.needsUpdate = true;
    } };
  },

  lattice() {
    // Two beams of light sweep the room. Walk round with them.
    const o = new THREE.Group(), LEN = 2.4;
    const post = mesh(new THREE.CylinderGeometry(.09, .12, 1.3, 12), solid('#222222', { metalness: .6 }), V(0, -HALF + .65, 0));
    const spin = new THREE.Group(); spin.position.y = -1.55;
    for (const s of [1, -1]) {
      const b = mesh(new THREE.CylinderGeometry(.014, .014, LEN, 6), glow('#ff3b28', 4), V(s * LEN / 2, 0, 0));
      b.rotation.z = Math.PI / 2; spin.add(b);
    }
    spin.add(mesh(new THREE.SphereGeometry(.13, 16, 12), glow('#ff5a3a', 2.5)));
    o.add(post, spin);
    const p = V();
    return {
      object: o,
      update(dt) { spin.rotation.y += dt * 0.65; },
      // Does the beam cross a body standing at this eye point?
      hits(eye) {
        for (let h = -1.5; h <= .1; h += .1) {
          spin.worldToLocal(p.set(eye.x, eye.y + h, eye.z));
          if (Math.abs(p.y) < .08 && Math.abs(p.z) < .13 && Math.abs(p.x) < LEN) return true;
        }
        return false;
      },
    };
  },

  exit() {
    // A door made for two.
    const o = new THREE.Group();
    const dark = solid('#16181c', { roughness: .4 });
    const u = { uTime: time, uOpen: { value: 0 } };
    const light = mesh(new THREE.PlaneGeometry(1.1, 2.6), new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uTime,uOpen; varying vec2 vU; void main(){ float x=abs(vU.x-.5)*2.;
        float w=sin(vU.y*14.+uTime)*sin(vU.x*9.-uTime*.7)*.5+.5; float seam=exp(-x*30.);
        vec3 c=vec3(.03,.028,.025)+vec3(1.,.7,.35)*seam*(.4+.2*sin(uTime*1.5));
        gl_FragColor=vec4(mix(c,vec3(1.6,1.35,1.)*(1.+w*.5),uOpen),1.); }` }), V(0, -1.2, 0));
    o.add(light);
    for (const s of [1, -1]) o.add(mesh(new THREE.BoxGeometry(.12, 2.75, .2), dark, V(s * .61, -1.13, 0)));
    o.add(mesh(new THREE.BoxGeometry(1.34, .12, .2), dark, V(0, .24, 0)));
    const lamps = [1, -1].map((s) => mesh(new THREE.SphereGeometry(.07, 16, 12), glow('#ffffff'), V(s * .61, -1.0, .13)));
    o.add(...lamps);
    return { object: o, update(dt, { together }) {
      u.uOpen.value += ((together ? 1 : 0) - u.uOpen.value) * Math.min(1, dt * 0.9);
      lamps[0].material.color.setRGB(2.2, 1.3, .5);
      lamps[1].material.color.setRGB(2.2, 1.3, .5).multiplyScalar(together ? 1 : .05);
    } };
  },
};

export const furnish = (view) => builders[view.room.kind]?.(view) ?? null;
export { points };
