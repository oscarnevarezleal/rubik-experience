// A room's shell: six walls, six hatches. Everything glows by itself through
// one shader, so there are no lights to leak from one room into the next.
import * as THREE from 'three';
import { DIRS, N } from './maze.js';
import { furnish } from './wonders.js';

export const SIZE = 5;          // inside width of a room, in metres
export const PITCH = 6;         // centre-to-centre distance, walls included
export const HATCH = 0.72;      // half-width of a hatch
const HALF = SIZE / 2, DEPTH = (PITCH - SIZE) / 2;

export const time = { value: 0 };

export const HUES = ['#2f7de0', '#d8432f', '#e0952a', '#2fae74', '#d9e2ea', '#8b4fd0', '#1fa3b5'];
export const roomColor = (room) => ({
  stars: '#26407a', dawn: '#e58a63', garden: '#3c9a5a', rain: '#3f8fb0', atlas: '#c8d4de', orb: '#1f8ea8',
  camp: '#b06a34', endless: '#5f78c8', glow: '#1c6f78', lattice: '#a81f1f', exit: '#d8b878',
}[room.kind] ?? HUES[room.hue]);
const WALL_MODE = { stars: 1, glow: 2, orb: 3, dawn: 4, endless: 5, garden: 6, camp: 6, exit: 6 };

const vertex = /* glsl */`
  varying vec2 vP; varying vec3 vW;
  void main() {
    vP = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const wallFragment = /* glsl */`
  uniform float uTime, uSeed, uLeak, uHover, uBeyond, uGold, uPower;
  uniform int uMode;
  uniform vec3 uColor, uCentre;
  varying vec2 vP; varying vec3 vW;
  float h1(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  float h3(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ return noise(p)*.55+noise(p*2.1)*.28+noise(p*4.3)*.17; }
  float line(float d, float w){ return smoothstep(w, 0.0, abs(d)); }

  vec3 stars(vec3 d){
    vec3 c = vec3(0);
    for(int i=0;i<2;i++){
      vec3 p = d*(26.0+float(i)*30.0); vec3 id=floor(p); float h=h3(id+uSeed);
      float r=length(fract(p)-.5);
      c += step(.86,h)*smoothstep(.22,.0,r)*(.7+.5*sin(uTime*1.3+h*90.))*mix(vec3(.6,.75,1.),vec3(1.,.85,.65),fract(h*37.))*1.6;
    }
    float n=fbm(d*2.6+4.); float band=smoothstep(.55,.0,abs(d.y*.7+d.x*.5+(n-.5)*.5));
    return c + vec3(.05,.08,.2)*.5 + band*n*n*vec3(.55,.35,.8)*.8 + smoothstep(.55,.85,n)*vec3(.1,.35,.5)*.5;
  }
  vec3 dawn(vec3 d){
    float y=d.y; vec3 sun=normalize(vec3(.75,.12,.55));
    vec3 c=mix(vec3(1.05,.5,.27),vec3(.28,.32,.62),smoothstep(-.02,.6,y));
    c=mix(c,vec3(.32,.2,.34),smoothstep(.0,-.5,y));
    float s=max(dot(d,sun),0.); c+=vec3(1.,.75,.4)*(pow(s,350.)*4.+pow(s,9.)*.45);
    vec2 q=d.xz/(abs(y)+.12); float n=fbm(vec3(q*.9+uTime*.025,uSeed+step(0.,y)*9.));
    c=mix(c,mix(vec3(1.,.62,.42),vec3(.6,.3,.38),n),smoothstep(.42,.72,n)*.85*smoothstep(.0,.12,abs(y)));
    return c*c*.8;
  }
  vec3 endless(vec3 ro, vec3 rd){
    float t=0., g=0.;
    for(int i=0;i<44;i++){
      vec3 p=mod(ro+rd*t+1.25,2.5)-1.25; vec3 a=abs(p);
      float d=min(min(max(a.x,a.y),max(a.y,a.z)),max(a.x,a.z))-.06;
      g+=.012/(.03+d*d*9.); if(d<.004||t>45.) break; t+=d*.9;
    }
    vec3 far=mix(uColor,vec3(.95,.55,.4),.5+.5*sin(t*.35-uTime*.6));
    return far*g*g*.045*exp(-t*.03)+vec3(.02,.03,.07);
  }
  vec3 panels(vec2 p){
    vec2 q=abs(p); float edge=max(q.x,q.y);
    vec2 cell=floor((p+2.5)/1.0), g=fract((p+2.5)/1.0)-.5;
    float k=h1(cell+uSeed);
    vec2 t=(p+2.5)*4.; vec2 ti=floor(t), tf=fract(t)-.5;
    if(h1(ti+uSeed*1.7)>.5) tf.x=-tf.x;
    float arc=min(abs(length(tf-.5)-.5),abs(length(tf+.5)-.5));
    float etched=smoothstep(.10,.02,arc);
    float pulse=.5+.5*sin(uTime*.7-length(p)*1.6+k*6.);
    float lit=.34+.22*k+.08*sin(uTime*.4+k*20.);
    vec3 c=uColor*lit*(1.-.45*etched)+uColor*etched*pulse*.28;
    c*=mix(1.,.12,smoothstep(.455,.485,max(abs(g.x),abs(g.y))));
    return c*mix(1.,.35,smoothstep(1.5,2.5,edge));
  }
  void main(){
    vec2 q=abs(vP); float edge=max(q.x,q.y);
    if(edge<${HATCH.toFixed(2)}) discard;
    vec3 rd=normalize(vW-cameraPosition), c;
    if(uMode==1) c=stars(rd);
    else if(uMode==4) c=dawn(rd);
    else if(uMode==5) c=endless(vW-uCentre,rd);
    else if(uMode==2){
      vec2 p=vP*9.; vec2 id=floor(p); float h=h1(id+uSeed); vec2 o=vec2(h1(id+3.),h1(id+7.))*.6-.3;
      float near=smoothstep(.9,2.6,distance(vW,cameraPosition));
      c=vec3(.004,.012,.02)+step(.5,h)*smoothstep(.2,.0,length(fract(p)-.5-o))*(.35+.65*pow(.5+.5*sin(uTime*.8+h*40.),2.))*near*vec3(.25,1.1,.95)*1.5;
    } else if(uMode==3){
      vec3 p=vW*1.1; float a=0.; for(int i=0;i<3;i++){ p+=sin(p.yzx*1.7+uTime*.5+float(i))*.45; a+=1./abs(sin(p.x+p.y+p.z)*7.+.18); }
      c=uColor*.22+vec3(.35,.95,1.)*min(a*.09,.9);
    } else c=panels(vP)*(uMode==6?.4:1.);
    // A dark metal seam where walls meet, so that even a sky reads as a room.
    c=mix(c,vec3(.01),smoothstep(2.4,2.46,edge)*.85);
    // Hatch frame.
    float f=smoothstep(1.06,1.03,edge);
    vec3 metal=vec3(.055,.06,.07)*(1.+.8*smoothstep(.9,1.03,edge));
    metal+=uColor*line(edge-.76,.03)*(.5+uHover*2.);
    c=mix(c,metal,f);
    // One dot for every room that lies beyond this hatch; gold is the way out.
    if(uBeyond>0.){
      float x=vP.x/.22+(uBeyond-1.)*.5, i=floor(x+.5);
      if(i>=0.&&i<uBeyond){ float r=length(vec2((x-i)*.22,vP.y-.93));
        bool gold=abs(i+1.-uGold)<.5;
        c+=smoothstep(gold?.07:.045,gold?.045:.028,r)*(gold?vec3(2.4,1.5,.35)*(.8+.4*sin(uTime*4.)):vec3(.75)); }
    }
    // Warm light round the edges: someone is on the other side.
    c+=vec3(1.5,.75,.25)*uLeak*(line(edge-.74,.07)*1.3+exp(-(edge-.72)*2.6)*.4)*(.75+.25*sin(uTime*2.3));
    gl_FragColor=vec4(c*uPower,1.);
  }`;

const doorFragment = /* glsl */`
  uniform float uTime, uLeak, uHover, uPower; uniform vec3 uColor;
  varying vec2 vP;
  void main(){
    vec2 q=abs(vP); float e=max(q.x,q.y), r=length(vP);
    vec3 c=vec3(.05,.055,.065)*(1.+.35*sin(vP.y*160.)*.3);
    c*=mix(1.,.3,smoothstep(.015,.0,abs(abs(q.x-q.y)-.0))*step(.3,r));
    c+=uColor*smoothstep(.025,.0,abs(r-.27))*(.5+uHover*1.8);
    c+=vec3(.09)*smoothstep(.03,.0,abs(q.x-.15))*step(q.y,.05)+vec3(.12)*step(q.y,.03)*step(q.x,.16);
    c+=vec3(1.5,.75,.25)*uLeak*smoothstep(.55,.72,e)*(.75+.25*sin(uTime*2.3));
    gl_FragColor=vec4(c*uPower,1.);
  }`;

const tunnelFragment = /* glsl */`
  uniform vec3 uColor; uniform float uPower; varying vec2 vP;
  void main(){ float s=smoothstep(.03,.0,abs(abs(vP.x)-.45));
    gl_FragColor=vec4((vec3(.035,.04,.05)+uColor*.12+uColor*s*.5)*uPower,1.); }`;

const wallGeometry = new THREE.PlaneGeometry(SIZE, SIZE);
const doorGeometry = new THREE.PlaneGeometry(HATCH * 2, HATCH * 2);
const tunnelGeometry = new THREE.PlaneGeometry(HATCH * 2, DEPTH);

const handTexture = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round'; g.shadowColor = '#fff'; g.shadowBlur = 7;
  g.beginPath(); g.ellipse(64, 84, 21, 24, 0, 0, 7); g.fill();
  for (const [x0, y0, x1, y1, w] of [[48, 68, 38, 34, 10], [59, 62, 56, 22, 11], [71, 62, 74, 24, 11], [81, 70, 91, 38, 9], [47, 90, 24, 70, 11]]) {
    g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  return new THREE.CanvasTexture(c);
})();
const handGeometry = new THREE.PlaneGeometry(0.42, 0.42);

const basis = new THREE.Matrix4();
export function orientation(room, out = new THREE.Quaternion()) {
  basis.makeBasis(...room.axes.map((a) => new THREE.Vector3(...a)));
  return out.setFromRotationMatrix(basis);
}

export class RoomView {
  constructor(room, maze) {
    this.room = room; this.maze = maze;
    this.group = new THREE.Group();
    orientation(room, this.group.quaternion);
    this.centre = new THREE.Vector3();
    this.power = { value: 1 };
    this.color = new THREE.Color(roomColor(room));
    this.materials = [];
    this.faces = DIRS.map((d, local) => this.buildFace(d, local));
    this.furniture = furnish(this);
    if (this.furniture) this.group.add(this.furniture.object);
  }

  material(fragmentShader, uniforms, extra) {
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader, ...extra,
      uniforms: { uTime: time, uPower: this.power, uColor: { value: this.color }, ...uniforms },
    });
    this.materials.push(m);
    return m;
  }

  buildFace(d, local) {
    const face = new THREE.Group();
    face.position.set(...d).multiplyScalar(HALF);
    face.lookAt(0, 0, 0); // +z now points into the room
    const leak = { value: 0 }, hover = { value: 0 }, beyond = { value: 0 }, gold = { value: 0 };
    face.add(new THREE.Mesh(wallGeometry, this.material(wallFragment, {
      uSeed: { value: (this.room.seed % 977) / 31 + local * 3.7 }, uMode: { value: WALL_MODE[this.room.kind] ?? 0 },
      uCentre: { value: this.centre }, uLeak: leak, uHover: hover, uBeyond: beyond, uGold: gold,
    })));
    const door = new THREE.Mesh(doorGeometry, this.material(doorFragment, { uLeak: leak, uHover: hover }));
    door.position.z = -0.07;
    face.add(door);
    const tunnel = this.material(tunnelFragment, {}, { side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const side = new THREE.Mesh(tunnelGeometry, tunnel), a = i * Math.PI / 2;
      side.rotation.set(Math.PI / 2, 0, 0);
      const arm = new THREE.Group();
      side.position.set(0, HATCH, -DEPTH / 2);
      arm.rotation.z = a; arm.add(side); face.add(arm);
    }
    if (this.room.marks.includes(local)) this.addHand(face);
    this.group.add(face);
    return { group: face, door, leak, hover, beyond, gold, open: 0, target: 0 };
  }

  addHand(face) {
    const m = new THREE.MeshBasicMaterial({ map: handTexture, color: new THREE.Color(2.2, 1.1, 0.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.materials.push(m);
    const hand = new THREE.Mesh(handGeometry, m);
    hand.position.set(1.32, -0.35, 0.02); hand.rotation.z = -0.25;
    face.add(hand);
  }

  leaveHand(local) { this.addHand(this.faces[local].group); }
  face(world) { return this.faces[this.maze.worldToLocal(this.room, world)]; }

  // The dots on each frame follow the room's place in the maze.
  readMaze(goldKnown) {
    DIRS.forEach((_, d) => {
      const f = this.face(d), axis = d >> 1;
      f.beyond.value = this.maze.roomsBeyond(this.room, d);
      const away = (this.maze.exit.pos[axis] - this.room.pos[axis]) * (d & 1 ? -1 : 1);
      f.gold.value = goldKnown && away > 0 ? away : 0;
    });
  }

  update(dt, context) {
    this.group.getWorldPosition(this.centre);
    for (const f of this.faces) {
      f.open += Math.sign(f.target - f.open) * Math.min(Math.abs(f.target - f.open), dt * 1.7);
      const e = f.open * f.open * (3 - 2 * f.open);
      f.door.position.x = e * HATCH * 2.02;
      f.door.visible = f.open < 1;
    }
    this.furniture?.update?.(dt, context);
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of this.materials) m.dispose();
    this.group.traverse((o) => {
      if (o.geometry && ![wallGeometry, doorGeometry, tunnelGeometry, handGeometry].includes(o.geometry)) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
  }
}
export { N, HALF };
