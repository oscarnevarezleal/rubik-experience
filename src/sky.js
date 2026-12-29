// What lies outside the hull: more mazes, as far as you can see.
import * as THREE from 'three';
import { rng } from './maze.js';
import { points, Miniature } from './wonders.js';
import { time } from './room.js';

export class Sky {
  constructor() {
    this.group = new THREE.Group();
    const r = rng(42);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vD; void main(){ vec3 d=normalize(vD); float s=max(dot(d,normalize(vec3(.3,.12,-1.))),0.);
        vec3 c=mix(vec3(.004,.01,.025),vec3(.015,.05,.085),smoothstep(-.7,.5,d.y+sin(d.x*3.)*.15));
        c+=vec3(1.,.55,.28)*pow(s,5.)*.22+vec3(1.,.8,.55)*pow(s,60.)*.7; gl_FragColor=vec4(c,1.); }`,
    }));
    const stars = points(1800, () => new THREE.Vector3().randomDirection().multiplyScalar(2500).toArray(), { size: 9, k: 1 });
    const n = 900;
    this.cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: `varying vec3 vP,vN; varying float vD,vS; void main(){ vP=position; vN=normal; vS=float(gl_InstanceID);
        vec4 v=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); vD=-v.z; gl_Position=projectionMatrix*v; }`,
      fragmentShader: `uniform float uTime; varying vec3 vP,vN; varying float vD,vS;
        float h(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7))+vS*1.7)*43758.5); }
        void main(){ vec3 g=(vP+.5)*5.*.9999, id=floor(g), f=abs(fract(g)-.5); vec3 a=abs(vN);
          f*=1.-a; float e=max(f.x,max(f.y,f.z)), k=h(id+vN*3.);
          vec3 tint=mix(vec3(.12,.5,1.),mix(vec3(1.,.45,.2),vec3(.3,1.,.8),step(.66,k)),step(.4,k));
          vec3 c=tint*(.12+.75*pow(k,3.)*(.7+.3*sin(uTime*.6+k*40.)))*smoothstep(.47,.42,e)+vec3(.01);
          float fog=1.-exp(-vD*.0011); gl_FragColor=vec4(mix(c,vec3(.015,.045,.075),fog),1.); }`,
    }), n);
    this.cubes.frustumCulled = false;
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      d.position.randomDirection().multiplyScalar(130 + 1900 * Math.cbrt(r()));
      d.rotation.set(r() * 6, r() * 6, r() * 6); d.scale.setScalar(26 + r() * 60); d.updateMatrix();
      this.cubes.setMatrixAt(i, d.matrix);
    }
    this.group.add(dome, stars, this.cubes);
    this.group.visible = false;
  }
  update(dt) { this.cubes.rotation.y += dt * 0.004; }
}

// The last view: the maze from outside, still turning.
export class Finale {
  constructor(maze, sky) {
    this.maze = maze; this.t = 0; this.turning = null; this.pause = 1;
    this.mini = new Miniature(maze, 6);
    this.group = new THREE.Group(); this.group.add(this.mini.object);
    sky.group.visible = true;
  }
  update(dt, camera, figure) {
    this.t += dt;
    if (this.turning) {
      this.turning.p = Math.min(1, this.turning.p + dt / 2.2);
      const p = this.turning.p; this.turning.amount = p * p * (3 - 2 * p);
      if (p === 1) { this.turning = null; this.pause = .5; }
    } else if ((this.pause -= dt) <= 0) {
      const f = () => Math.floor(Math.random() * 5);
      this.turning = { axis: f() % 3, layer: f(), dir: Math.random() < .5 ? 1 : -1, p: 0, amount: 0 };
      this.maze.turn(this.turning);
    }
    this.mini.draw(null, null, this.turning);
    const k = 1 - Math.exp(-this.t * .11), a = .5 + this.t * .035;
    const dist = 27 + k * 75 * Math.max(1, 1.1 / camera.aspect);
    camera.position.set(Math.sin(a) * dist, 6 + k * 24, Math.cos(a) * dist);
    camera.lookAt(0, 0, 0);
    // They stand beside you, looking out.
    figure.position.set(Math.min(1.1, camera.aspect * .95), -1.75, -2.9).applyQuaternion(camera.quaternion).add(camera.position);
    figure.rotation.y = a + Math.PI - .25;
    figure.material.uniforms.uShow.value = Math.min(1, this.t / 4);
    figure.material.uniforms.uWalk.value = 0;
    figure.visible = true;
  }
  dispose() { this.group.removeFromParent(); this.mini.object.geometry.dispose(); this.mini.object.material.dispose(); this.mini.object.dispose(); }
}
