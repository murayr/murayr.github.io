// The machine: a fictional 80s portable, modelled in code, that comes apart as the page scrolls.
// Each <section data-state="..."> in index.html has a matching entry in STATES below.
import * as T from './lib/three.js';

const css = getComputedStyle(document.documentElement);
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
/** Read a CSS colour token (any notation) as a three.js colour. */
function token(name) {
  probe.fillStyle = css.getPropertyValue(name).trim();
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return new T.Color().setRGB(r / 255, g / 255, b / 255, T.SRGBColorSpace);
}
const cssColor = (name) => css.getPropertyValue(name).trim();

const PAPER = token('--color-paper');
const LINE = token('--part-line');
const GHOST_LINE = token('--part-ghost');
const BLACK = new T.Color(0, 0, 0);
const lineMaterials = [];

/** A part owns its materials, so it can fade from full colour to line drawing ("ghost"). */
class Part extends T.Group {
  constructor() {
    super();
    this.fills = new Map();
    this.overlays = [];
    this.ghost = -1;
    this.line = new T.LineMaterial({ color: LINE, linewidth: 1.5 });
    lineMaterials.push(this.line);
  }
  fill(name) {
    if (!this.fills.has(name)) {
      const color = token(name);
      const material = new T.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      material.userData.base = color.clone();
      this.fills.set(name, material);
    }
    return this.fills.get(name);
  }
  add3d(geometry, fillName, x = 0, y = 0, z = 0, { edges = true, parent = this } = {}) {
    const mesh = new T.Mesh(geometry, this.fill(fillName));
    mesh.position.set(x, y, z);
    if (edges) mesh.add(new T.LineSegments2(edgesOf(geometry), this.line));
    parent.add(mesh);
    return mesh;
  }
  decal(texture, w, d, x, y, z, parent = this) {
    const material = new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    const mesh = new T.Mesh(new T.PlaneGeometry(w, d), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    this.overlays.push({ material, whenGhost: 0, whenSolid: 1 });
    return mesh;
  }
  setGhost(g) {
    if (Math.abs(g - this.ghost) < 0.001) return;
    this.ghost = g;
    for (const m of this.fills.values()) {
      m.color.copy(m.userData.base).lerp(BLACK, g);
      m.emissive.copy(BLACK).lerp(PAPER, g);
    }
    for (const o of this.overlays) { o.material.opacity = o.whenSolid + (o.whenGhost - o.whenSolid) * g; o.material.visible = o.material.opacity > 0.01; }
    this.line.color.copy(LINE).lerp(GHOST_LINE, g);
  }
}

const edgeCache = new Map();
function edgesOf(geometry) {
  if (!edgeCache.has(geometry)) {
    edgeCache.set(geometry, new T.LineSegmentsGeometry().setPositions(new T.EdgesGeometry(geometry, 28).attributes.position.array));
  }
  return edgeCache.get(geometry);
}

function roundedShape(w, d, r) {
  const s = new T.Shape(), x = w / 2, y = d / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
/** A rounded slab lying flat: base at y = 0, height h. Optional rectangular hole. */
function slab(w, d, h, r, bevel = 0.05, hole) {
  const s = roundedShape(w - bevel * 2, d - bevel * 2, r);
  if (hole) s.holes.push(roundedShape(hole[0], hole[1], hole[2]));
  const g = new T.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 7 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

function textTexture(lines, w, h, color, size, font = 'IBM Plex Sans', weight = 600) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${weight} ${size}px "${font}", "IBM Plex Sans Arabic", sans-serif`;
  lines.forEach((t, i) => x.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.2));
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* ---------- parts ---------- */

function buildBase() {
  const p = new Part();
  p.add3d(slab(10, 7, 0.16, 0.45, 0.04), '--part-shell-dark');
  p.add3d(slab(10, 7, 0.74, 0.45, 0.04, [9.4, 6.4, 0.3]), '--part-shell', 0, 0.14, 0);
  for (const x of [-4.3, 4.3]) for (const z of [-2.8, 2.8]) p.add3d(new T.CylinderGeometry(0.14, 0.14, 0.4, 16), '--part-shell-dark', x, 0.34, z);
  // ports along the right-hand side, and a carrying handle at the front
  for (const [z, w] of [[-2.1, 0.9], [-0.9, 0.7], [0.2, 0.5]]) p.add3d(new T.BoxGeometry(0.06, 0.26, w), '--part-chip', 5.01, 0.5, z);
  p.add3d(new T.BoxGeometry(0.24, 0.2, 0.75), '--part-shell-dark', -1.5, 0.44, 3.75);
  p.add3d(new T.BoxGeometry(0.24, 0.2, 0.75), '--part-shell-dark', 1.5, 0.44, 3.75);
  p.add3d(slab(3.5, 0.34, 0.3, 0.12, 0.04), '--part-red', 0, 0.3, 4.15);
  return p;
}

function buildBattery() {
  const p = new Part();
  p.add3d(slab(7.4, 1.7, 0.3, 0.14, 0.04), '--part-chip');
  for (let i = 0; i < 5; i++) p.add3d(new T.BoxGeometry(1.15, 0.05, 1.3), '--part-blue', -2.7 + i * 1.35, 0.32, 0);
  p.add3d(new T.BoxGeometry(0.16, 0.16, 0.3), '--part-gold', 3.76, 0.15, -0.35);
  p.add3d(new T.BoxGeometry(0.16, 0.16, 0.3), '--part-gold', 3.76, 0.15, 0.35);
  return p;
}

function buildBoard() {
  const p = new Part();
  p.add3d(slab(9.1, 6.1, 0.12, 0.2, 0.02), '--part-board');
  const y = 0.13, seg = [];
  const path = (...pts) => { for (let i = 0; i < pts.length - 1; i++) seg.push(pts[i][0], y, pts[i][1], pts[i + 1][0], y, pts[i + 1][1]); };
  for (let i = 0; i < 6; i++) { // processor to radio, and processor to lock chip
    const o = i * 0.16;
    path([-0.2, -1.2 + o], [0.6 + o, -1.2 + o], [1.0 + o, -1.6 + o], [2.2, -1.6 + o]);
    path([-0.2, -0.1 + o], [0.9 - o, -0.1 + o], [1.6 - o, 0.6 + o], [2.2, 0.6 + o]);
  }
  for (let i = 0; i < 8; i++) path([-1.9 + i * 0.2, 0.3], [-1.9 + i * 0.2, 1.3]);
  for (let i = 0; i < 5; i++) path([-2.2, -1.2 + i * 0.2], [-3 - i * 0.12, -1.2 + i * 0.2], [-3.3 - i * 0.12, -1.6 + i * 0.1], [-3.3 - i * 0.12, -2.6]);
  const trace = new T.LineMaterial({ color: token('--part-trace'), linewidth: 1.6, transparent: true });
  lineMaterials.push(trace);
  p.add(new T.LineSegments2(new T.LineSegmentsGeometry().setPositions(seg), trace));
  p.overlays.push({ material: trace, whenGhost: 0, whenSolid: 1 });

  for (const [x, z] of [[-3.7, 0.2], [-3.7, 0.8], [-3.7, 1.4], [0.5, -2.4], [1.1, -2.4]]) p.add3d(new T.CylinderGeometry(0.18, 0.18, 0.34, 20), '--part-blue', x, 0.29, z);
  p.add3d(new T.BoxGeometry(2.2, 0.26, 0.4), '--part-key', -2.1, 0.25, -2.55);
  p.add3d(new T.BoxGeometry(0.4, 0.26, 1.2), '--part-key', 4.1, 0.25, 2.1);
  for (const [x, z] of [[-4.2, -2.7], [4.2, -2.7], [-4.2, 2.7]]) p.add3d(new T.CylinderGeometry(0.15, 0.15, 0.04, 20), '--part-gold', x, 0.14, z);
  return p;
}

function buildCpu() {
  const p = new Part();
  const pin = new T.BoxGeometry(0.07, 0.07, 0.2), pinSide = new T.BoxGeometry(0.2, 0.07, 0.07);
  for (let i = 0; i < 10; i++) {
    const o = -0.81 + i * 0.18;
    for (const s of [-1, 1]) { p.add3d(pin, '--part-gold', o, 0.05, s * 1.06, { edges: false }); p.add3d(pinSide, '--part-gold', s * 1.06, 0.05, o, { edges: false }); }
  }
  p.add3d(slab(2, 2, 0.22, 0.08, 0.03), '--part-chip', 0, 0.02, 0);
  p.add3d(slab(1.5, 1.5, 0.1, 0.1, 0.03), '--part-metal', 0, 0.23, 0);
  p.decal(textTexture(['ECC', '2:2024'], 256, 256, cssColor('--part-chip'), 66), 1.2, 1.2, 0, 0.345, 0);
  return p;
}

function buildRadio() {
  const p = new Part();
  p.add3d(slab(1.9, 1.5, 0.08, 0.08, 0.02), '--part-blue');
  p.add3d(slab(1.25, 1.1, 0.26, 0.08, 0.03), '--part-metal', -0.2, 0.07, 0);
  p.decal(textTexture(['TakeFlight'], 256, 128, cssColor('--part-chip'), 44), 1.1, 0.55, -0.2, 0.345, 0);
  p.add3d(new T.CylinderGeometry(0.14, 0.17, 0.24, 20), '--part-gold', 0.7, 0.2, -0.45);
  p.antenna = new T.Group();
  p.antenna.position.set(0.7, 0.3, -0.45);
  p.add(p.antenna);
  p.add3d(new T.CylinderGeometry(0.06, 0.06, 1, 12), '--part-metal', 0, 0.5, 0, { parent: p.antenna });
  p.add3d(new T.CylinderGeometry(0.035, 0.035, 0.9, 12), '--part-metal', 0, 1.4, 0, { parent: p.antenna });
  p.add3d(new T.SphereGeometry(0.11, 16, 12), '--part-red', 0, 1.9, 0, { parent: p.antenna });
  return p;
}

function buildLock() {
  const p = new Part();
  const pin = new T.BoxGeometry(0.1, 0.14, 0.16);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) p.add3d(pin, '--part-gold', -0.78 + i * 0.26, 0.07, s * 0.56, { edges: false });
  p.add3d(slab(1.95, 1, 0.34, 0.06, 0.03), '--part-red', 0, 0.04, 0);
  p.decal(textTexture(['flag{?}'], 256, 128, cssColor('--part-on-red'), 62), 1.5, 0.75, 0.08, 0.395, 0);
  return p;
}

function buildMemory() {
  const p = new Part();
  ['5', '8', '9'].forEach((age, i) => {
    const z = (1 - i) * 0.62, tall = 0.75 + i * 0.6; // youngest in front, each stick taller than the last
    p.add3d(new T.BoxGeometry(3.9, 0.12, 0.26), '--part-key-dark', 0, 0.06, z);
    const stick = p.add3d(new T.BoxGeometry(3.6, tall, 0.08), '--part-board', 0, 0.1 + tall / 2, z);
    for (let c = 0; c < 4; c++) p.add3d(new T.BoxGeometry(0.56, 0.5, 0.08), '--part-chip', -1.3 + c * 0.66, tall / 2 - 0.36, 0.08, { parent: stick });
    const label = p.decal(textTexture([age], 128, 128, cssColor('--part-digit'), 120, 'Dela Gothic One', 400), 0.66, 0.66, 1.42, tall / 2 - 0.36, 0.055, stick);
    label.rotation.x = 0;
  });
  return p;
}

// Legends in both alphabets, as printed on a Saudi keyboard.
const ROWS = [
  ['Digit1:1', 'Digit2:2', 'Digit3:3', 'Digit4:4', 'Digit5:5', 'Digit6:6', 'Digit7:7', 'Digit8:8', 'Digit9:9', 'Digit0:0', 'Backspace::1.5'],
  ['KeyQ:Q ض', 'KeyW:W ص', 'KeyE:E ث', 'KeyR:R ق', 'KeyT:T ف', 'KeyY:Y غ', 'KeyU:U ع', 'KeyI:I ه', 'KeyO:O خ', 'KeyP:P ح', 'BracketLeft:ج', 'BracketRight::0.5'],
  ['KeyA:A ش', 'KeyS:S س', 'KeyD:D ي', 'KeyF:F ب', 'KeyG:G ل', 'KeyH:H ا', 'KeyJ:J ت', 'KeyK:K ن', 'KeyL:L م', 'Enter::2.5'],
  ['ShiftLeft::1.25', 'KeyZ:Z ئ', 'KeyX:X ء', 'KeyC:C ؤ', 'KeyV:V ر', 'KeyB:B لا', 'KeyN:N ى', 'KeyM:M ة', 'Comma:و', 'Period:ز', 'ShiftRight::1.25'],
  ['ControlLeft::1.25', 'AltLeft::1.25', 'Space::6.5', 'AltRight::1.25', 'ControlRight::1.25'],
];

function buildDeck(light) {
  const p = new Part();
  const sheet = light && document.createElement('canvas'), pen = sheet && sheet.getContext('2d'); // phones: all legends on one sheet
  if (light) { sheet.width = 1800; sheet.height = 880; pen.fillStyle = cssColor('--part-legend'); pen.textAlign = 'center'; pen.textBaseline = 'middle'; }
  p.keys = new Map();
  p.add3d(slab(10, 7, 0.3, 0.45, 0.05), '--part-shell');
  p.add3d(slab(9, 4.25, 0.03, 0.12, 0), '--part-shell-dark', 0, 0.3, 0.95);
  for (const x of [-3.6, 3.6]) { const h = p.add3d(new T.CylinderGeometry(0.2, 0.2, 1.1, 20), '--part-shell-dark', x, 0.36, -3.25); h.rotation.z = Math.PI / 2; }
  for (let i = 0; i < 9; i++) p.add3d(new T.BoxGeometry(0.09, 0.02, 0.8), '--part-chip', -4.2 + i * 0.22, 0.31, -2.2, { edges: false });
  p.add3d(slab(1.1, 0.44, 0.12, 0.1, 0.03), '--part-red', 3.9, 0.3, -2.2);

  const unit = 0.8, gap = 0.1, geos = new Map();
  ROWS.forEach((row, r) => {
    let x = -4.4;
    for (const entry of row) {
      const [code, legend, wide] = entry.split(':');
      const w = Number(wide || 1) * unit;
      if (!geos.has(w)) geos.set(w, slab(w - gap, unit - gap, 0.24, 0.09, 0.05));
      const red = code === 'Enter', dark = !legend && code !== 'Space' && !red;
      const key = p.add3d(geos.get(w), red ? '--part-red' : dark ? '--part-key-dark' : '--part-key', x + w / 2, 0.36, -0.72 + r * 0.83);
      key.userData = { rest: 0.36, down: 0, target: 0 };
      if (legend && light) {
        pen.font = `600 ${legend.length > 1 ? 50 : 60}px "IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif`;
        pen.fillText(legend, (x + w / 2 + 4.5) * 200, (-0.72 + r * 0.83 - 0.95 + 2.2) * 200);
      } else if (legend) p.decal(textTexture([legend], 128, 128, cssColor('--part-legend'), legend.length > 1 ? 50 : 60), 0.64, 0.64, 0, 0.245, 0, key);
      p.keys.set(code, key);
      x += w;
    }
  });
  if (light) {
    const legends = new T.CanvasTexture(sheet);
    legends.colorSpace = T.SRGBColorSpace; legends.anisotropy = 8;
    p.decal(legends, 9, 4.4, 0, 0.605, 0.95);
  }
  return p;
}

function buildLid() {
  const p = new Part();
  const c = document.createElement('canvas');
  c.width = 1280; c.height = 800;
  p.ctx = c.getContext('2d');
  p.texture = new T.CanvasTexture(c);
  p.texture.colorSpace = T.SRGBColorSpace; p.texture.anisotropy = 8;
  // local space: hinge edge at z = 0, the screen on the underside
  p.add3d(slab(10, 6.9, 0.42, 0.45, 0.05), '--part-shell', 0, 0, 3.45);
  p.add3d(slab(8.9, 5.7, 0.06, 0.2, 0), '--part-chip', 0, -0.05, 3.6);
  const screenMaterial = p.screen = new T.MeshBasicMaterial({ map: p.texture });
  const screen = new T.Mesh(new T.PlaneGeometry(8.4, 5.25), screenMaterial);
  screen.rotation.x = Math.PI / 2;
  screen.position.set(0, -0.07, 3.6);
  p.add(screen);
  const veilMaterial = new T.MeshBasicMaterial({ color: PAPER, transparent: true, opacity: 0, depthWrite: false });
  const veil = new T.Mesh(new T.PlaneGeometry(8.4, 5.25), veilMaterial);
  veil.rotation.x = Math.PI / 2;
  veil.position.set(0, -0.08, 3.6);
  p.add(veil);
  p.overlays.push({ material: veilMaterial, whenGhost: 1, whenSolid: 0 });
  return p;
}

/* ---------- choreography ---------- */

// Resting (assembled) position of every part, and where it goes when fully apart.
const HOME = { base: [0, 0, 0], battery: [0, 0.17, 1.9], board: [0, 0.5, 0], deck: [0, 0.86, 0], lid: [0, 1.22, -3.25] };
const APART = { base: [0, -5.2, 0], battery: [0, -3.5, 1.9], board: [0, -1.9, 0], deck: [0, 2.6, 0], lid: [0, 5.7, 3.4] };
const ON_BOARD = { cpu: [-1.2, 0.12, -0.6], radio: [3.1, 0.12, -1.5], lock: [3.1, 0.12, 0.9], memory: [-1.2, 0.12, 1.9] };
const ALL = ['base', 'battery', 'board', 'deck', 'lid', 'cpu', 'radio', 'lock', 'memory'];

const chip = (focus, extra = {}) => ({ apart: 1.7, lidAngle: 180, lift: { [focus]: 1.5 }, focus, solid: [focus], yaw: -0.55, pitch: 0.62, span: 8.5, ...extra });

// span: how many units tall the frame is. x: where the machine sits across the frame (desktop).
const STATES = {
  hero: { apart: 0, lidAngle: 108, yaw: -0.48, pitch: 0.36, span: 14, x: 0.725, look: [0, 3.3, 0], solid: ALL, screen: 'type' },
  parts: { apart: 1, lidAngle: 180, yaw: -0.62, pitch: 0.42, span: 18.6, x: 0.57, look: [0, 0.5, 0], solid: ALL, lift: { cpu: 1.7, radio: 0.9, lock: 0.9, memory: 0.2 }, sticks: 0.42, screen: 'wasl' },
  screen: { apart: 0.5, lidAngle: 97, lidHome: 1, yaw: -0.3, pitch: 0.12, span: 12, x: 0.72, look: [0, 6.7, -3], solid: ['lid'], screen: 'wasl' },
  cpu: chip('cpu', { span: 6.8, x: 0.72 }),
  radio: { apart: 0.5, lidAngle: 97, lidHome: 1, yaw: -0.3, pitch: 0.14, span: 14, x: 0.72, look: [0, 5.2, -3], solid: ['lid', 'radio'], radioAt: [1.2, 2.5, 1.4], radioSize: 1.35, antenna: 0.5, lift: { radio: 1 }, screen: 'takeflight' },
  lock: chip('lock', { yaw: -0.25, pitch: 0.8, span: 5.4, x: 0.74 }),
  keys: { apart: 1, lidAngle: 180, focus: 'deck', solid: ['deck'], lidUp: 8, yaw: -0.32, pitch: 0.95, span: 12.6, x: 0.73, screen: 'type' },
  memory: chip('memory', { yaw: -0.34, pitch: 0.36, span: 7, aim: 0.9, x: 0.72 }),
  contact: { apart: 0, lidAngle: 108, yaw: 0.42, pitch: 0.34, span: 15, x: 0.7, look: [0, 3.3, 0], solid: ALL, screen: 'ready' },
};

/** Turn a state into flat numbers so any two can be blended. */
function resolve(s) {
  const n = { yaw: s.yaw, pitch: s.pitch, span: s.span, x: s.x ?? 0.69, lidAngle: s.lidAngle };
  const pos = {};
  for (const k in HOME) {
    const from = HOME[k], to = k === 'lid' && s.lidHome ? [0, 6.5, -3.25] : APART[k];
    pos[k] = from.map((v, i) => v + (to[i] - v) * (i === 1 || k !== 'lid' ? s.apart : Math.min(1, s.apart)));
  }
  if (s.lidUp) pos.lid[1] += s.lidUp;
  if (s.apart > 1) { pos.lid[1] += 5; pos.deck[1] += 3.5; }
  for (const k in ON_BOARD) pos[k] = ON_BOARD[k].map((v, i) => v + (i === 1 ? s.lift?.[k] ?? 0 : 0));
  for (const k of ALL) { [n[k + 'X'], n[k + 'Y'], n[k + 'Z']] = pos[k]; n[k + 'G'] = s.solid.includes(k) ? 0 : 1; }
  if (s.radioAt) pos.radio = s.radioAt.map((v, i) => v - pos.board[i]); // beside the screen it feeds, off the board
  [n.radioX, n.radioY, n.radioZ] = pos.radio;
  n.radioSize = s.radioSize ?? 1;
  n.antenna = s.antenna ?? (s.lift?.radio ? 1 : 0.12);
  n.sticks = s.sticks ?? (s.apart ? 1 : 0.24); // the memory sticks fold down to fit under the keyboard
  n.veil = ON_BOARD[s.focus] ? 1 : 0;
  const aim = s.focus ? pos[s.focus].map((v, i) => v + (ON_BOARD[s.focus] ? pos.board[i] : 0)) : s.look;
  n.lookX = aim[0]; n.lookY = aim[1] + (s.aim ?? 0); n.lookZ = aim[2];
  return n;
}

const PICTURES = { wasl: 'assets/waslinv.jpg', takeflight: 'assets/takeflight.jpg' };
const FOV = 16;
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
const smooth = (n) => { const t = clamp(n, 0, 1); return t * t * (3 - 2 * t); };
const RESOLVED = Object.fromEntries(Object.entries(STATES).map(([k, s]) => [k, resolve(s)]));

/** Join a part's many small meshes into one per colour, and its outlines into one. Far fewer draws. */
function flatten(part, keep) {
  part.updateMatrixWorld(true);
  const colours = new Map(), outline = [], rest = [], v = new T.Vector3();
  const fills = new Set(part.fills.values());
  const walk = (o) => {
    if (o === keep) return rest.push(o);
    if (fills.has(o.material)) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position, n = g.attributes.normal;
      if (!colours.has(o.material)) colours.set(o.material, { position: [], normal: [] });
      const to = colours.get(o.material);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); to.position.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).transformDirection(o.matrixWorld); to.normal.push(v.x, v.y, v.z);
      }
    } else if (o.material === part.line) {
      const a = o.geometry.attributes.instanceStart.data.array;
      for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(o.matrixWorld); outline.push(v.x, v.y, v.z); }
    } else if (o !== part) rest.push(o);
    o.children.forEach(walk);
  };
  walk(part);
  rest.forEach((o) => part.attach(o));
  part.children.filter((o) => !rest.includes(o)).forEach((o) => part.remove(o));
  for (const [material, data] of colours) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(data.position, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(data.normal, 3));
    part.add(new T.Mesh(g, material));
  }
  part.add(new T.LineSegments2(new T.LineSegmentsGeometry().setPositions(outline), part.line));
  return part;
}

/** The scene, the parts, the screen and the camera. Both layouts below drive one of these. */
function createRig(canvas, { light = false, onScreen = () => {} } = {}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(FOV, 1, 1, 400);
  scene.add(new T.HemisphereLight(token('--part-key'), token('--part-bounce'), 2.1));
  const sun = new T.DirectionalLight(token('--part-key'), 1.9);
  sun.position.set(-5, 9, 7);
  scene.add(sun);

  const parts = { base: buildBase(), battery: buildBattery(), board: buildBoard(), deck: buildDeck(light), lid: buildLid(), cpu: buildCpu(), radio: buildRadio(), lock: buildLock(), memory: buildMemory() };
  if (light) for (const k of ALL) flatten(parts[k], parts[k].antenna);
  for (const k of ALL) (ON_BOARD[k] ? parts.board : scene).add(parts[k]);

  /* screen: one texture for text, one for each picture */
  const pictures = {};
  let typed = '', mode = 'type';
  for (const name in PICTURES) {
    const image = new Image();
    image.onload = () => {
      const t = pictures[name] = new T.CanvasTexture(image);
      t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
      renderer.initTexture(t);
      if (mode === name) showScreen();
      onScreen();
    };
    image.src = PICTURES[name];
  }
  function showScreen() {
    parts.lid.screen.map = pictures[mode] ?? parts.lid.texture;
    if (!PICTURES[mode]) drawText();
  }
  function drawText() {
    const x = parts.lid.ctx, W = 1280, H = 800;
    x.fillStyle = cssColor('--part-screen'); x.fillRect(0, 0, W, H);
    x.fillStyle = cssColor('--part-screen-ink'); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    const text = mode === 'ready' && !typed ? 'Ready' : typed || 'Hassan\nMurayr';
    const size = text.length > 24 ? 110 : 190;
    x.font = `400 ${size}px "Dela Gothic One", sans-serif`;
    const lines = [];
    for (const part of text.split('\n')) {
      let line = '';
      for (const ch of part) { if (x.measureText(line + ch).width > W - 160) { lines.push(line); line = ''; } line += ch; }
      lines.push(line);
    }
    const top = H / 2 - ((lines.length - 1) * size * 1.12) / 2 + size * 0.36;
    lines.forEach((l, i) => x.fillText(l, 80, top + i * size * 1.12));
    x.fillRect(92 + x.measureText(lines.at(-1)).width, top + (lines.length - 1) * size * 1.12 - size * 0.74, size * 0.42, size * 0.78);
    parts.lid.texture.needsUpdate = true;
  }
  showScreen();

  return {
    renderer, scene, camera, parts,
    setScreen(next) { if (next && next !== mode) { mode = next; showScreen(); } },
    /** Type one character on the machine's screen. Returns false while it is showing a picture. */
    type(change) { if (PICTURES[mode]) return false; typed = change(typed); drawText(); return true; },
    size(width, height, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      lineMaterials.forEach((m) => m.resolution.set(width, height));
    },
    /** Put every part where the numbers in c say, aim the camera, and draw. */
    draw(c, spin, width, height, fit, shiftX, shiftY) {
      for (const k of ALL) { parts[k].position.set(c[k + 'X'], c[k + 'Y'], c[k + 'Z']); parts[k].setGhost(c[k + 'G']); }
      parts.lid.rotation.x = (-c.lidAngle * Math.PI) / 180;
      parts.radio.antenna.scale.y = c.antenna;
      parts.radio.antenna.visible = c.antenna > 0.2;
      parts.radio.scale.setScalar(c.radioSize);
      parts.memory.scale.y = c.sticks;
      const aspect = width / height, span = c.span * Math.max(1, fit / aspect);
      const dist = span / 2 / Math.tan((FOV * Math.PI) / 360), yaw = c.yaw + spin, cp = Math.cos(c.pitch);
      camera.position.set(c.lookX + Math.sin(yaw) * cp * dist, c.lookY + Math.sin(c.pitch) * dist, c.lookZ + Math.cos(yaw) * cp * dist);
      camera.lookAt(c.lookX, c.lookY, c.lookZ);
      camera.aspect = aspect;
      camera.setViewOffset(width, height, shiftX, shiftY, width, height);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
  };
}

/* ---------- phones and small tablets ----------
   Every section gets its own frame in the page, so the browser scrolls the machine along with the text.
   One hidden renderer fills the frames, and only while a frame's pose is changing. */
export function createPhoneMachine({ reducedMotion }) {
  const sheet = new OffscreenCanvas(2, 2);
  const rig = createRig(sheet, { light: true, onScreen: () => { views.forEach((v) => { v.drawn = ''; }); wake(); } });
  const views = [];
  let width = 0, height = 0, screenHeight = 1, ratio = Math.min(devicePixelRatio, 2), frame = 0;

  [...document.querySelectorAll('[data-state]')].forEach((section, i, all) => {
    const slot = document.createElement('div'), frameEl = document.createElement('div'), canvas = document.createElement('canvas');
    slot.className = 'slot'; frameEl.className = 'slot__view';
    canvas.setAttribute('aria-hidden', 'true');
    frameEl.append(canvas); slot.append(frameEl); section.prepend(slot);
    const view = { slot, frameEl, canvas, ink: canvas.getContext('bitmaprenderer'), from: all[Math.max(0, i - 1)].dataset.state, to: section.dataset.state, spin: 0, drawn: '', alpha: -1, first: i === 0 };
    views.push(view);
    let grab = null;
    canvas.addEventListener('pointerdown', (e) => { grab = { x: e.clientX, spin: view.spin }; });
    canvas.addEventListener('pointermove', (e) => { if (grab) { view.spin = grab.spin - (e.clientX - grab.x) * 0.01; wake(); } });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { grab = null; });
  });

  function measure() {
    const r = views[0].frameEl.getBoundingClientRect();
    if (r.width !== width || r.height !== height) {
      width = r.width; height = r.height;
      rig.size(width, height, ratio);
      views.forEach((v) => { v.drawn = ''; });
    }
    screenHeight = height / 0.45; // the frame is 45svh tall
    const last = document.documentElement.scrollHeight - screenHeight;
    for (const v of views) {
      const pad = parseFloat(getComputedStyle(v.slot).paddingTop);
      v.top = v.slot.getBoundingClientRect().top + scrollY;
      const runway = v.slot.offsetHeight - pad - height;
      v.appear = v.top + pad - 0.72 * screenHeight;
      v.gone = v.top + v.slot.offsetHeight;
      v.start = runway > 0.3 * screenHeight ? v.top - 0.2 * screenHeight : v.appear; // a long slot comes apart while it is pinned
      v.end = Math.min(v.top + runway * 0.6, last - 8);
    }
    wake();
  }

  const c = {};
  function paint(v, t) {
    const A = RESOLVED[v.from], B = RESOLVED[v.to];
    for (const k in A) c[k] = A[k] + (B[k] - A[k]) * t;
    rig.setScreen(STATES[t < 0.5 ? v.from : v.to].screen);
    rig.draw(c, v.spin, width, height, 1.15, 0, 0);
    v.ink.transferFromImageBitmap(sheet.transferToImageBitmap());
  }

  let last = 0, slow = 0;
  function update(now) {
    frame = 0;
    let painted = false;
    const y = scrollY;
    for (const v of views) {
      if (y < v.appear || y > v.gone) { if (v.spin) { v.spin = 0; v.drawn = ''; } if (!v.first && y < v.appear && v.alpha !== 0) { v.alpha = 0; v.frameEl.style.opacity = 0; } continue; }
      const alpha = v.first ? 1 : smooth((y - v.appear) / (0.3 * screenHeight));
      if (alpha !== v.alpha) { v.alpha = alpha; v.frameEl.style.opacity = alpha.toFixed(3); }
      const raw = v.first ? 1 : smooth((y - v.start) / (v.end - v.start));
      const t = reducedMotion ? Math.round(raw) : raw, want = `${t.toFixed(3)} ${v.spin.toFixed(3)}`;
      if (want !== v.drawn) { v.drawn = want; paint(v, t); painted = true; }
    }
    // If frames keep arriving late while drawing, use fewer pixels.
    if (painted && now - last < 100) {
      slow = now - last > 20 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 12 && ratio > 1.25) { ratio = Math.max(1.25, ratio - 0.35); slow = 0; rig.size(width, height, ratio); }
    }
    last = now;
  }
  function wake() { if (!frame) frame = requestAnimationFrame(update); }

  addEventListener('scroll', wake, { passive: true });
  new ResizeObserver(measure).observe(document.body);
  return {
    measure,
    /** Draw every frame once up front, so nothing has to compile or upload mid-scroll. */
    warmUp() { for (const v of views) { paint(v, 1); v.drawn = '1.000 0.000'; } wake(); },
  };
}

/* ---------- desktop: one machine, pinned behind the whole story ---------- */
export function createMachine(canvas, { reducedMotion }) {
  const rig = createRig(canvas, { onScreen: () => wake() });
  const { parts, camera } = rig;
  const sections = [...document.querySelectorAll('[data-state]')];
  let stops = [], width = 1, height = 1;
  let current = null, frame = 0, spin = 0, spinTarget = 0, last = 0, veil = '';

  function measure() {
    const r = canvas.getBoundingClientRect();
    if (r.width !== width || r.height !== height) { width = r.width; height = r.height; rig.size(width, height, Math.min(devicePixelRatio, 2)); }
    stops = sections.map((el) => { const b = el.getBoundingClientRect(); return { key: el.dataset.state, at: b.top + scrollY + b.height / 2 }; });
    wake();
  }

  function goal() {
    const p = scrollY + innerHeight * 0.5;
    const i = stops.findIndex((s) => s.at > p);
    if (i === 0) return { a: stops[0].key, b: stops[0].key, t: 0 };
    if (i < 0) { const k = stops.at(-1).key; return { a: k, b: k, t: 0 }; }
    const raw = (p - stops[i - 1].at) / (stops[i].at - stops[i - 1].at);
    const t = smooth((raw - 0.25) / 0.5); // hold still around each section's middle
    return { a: stops[i - 1].key, b: stops[i].key, t: reducedMotion ? Math.round(t) : t };
  }

  const v = new T.Vector3();
  function render(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const g = goal(), A = RESOLVED[g.a], B = RESOLVED[g.b];
    const ease = reducedMotion || !current ? 1 : 1 - Math.exp(-dt * 9);
    let moving = false;
    current ??= { ...A };
    for (const k in A) {
      const want = A[k] + (B[k] - A[k]) * g.t, d = want - current[k];
      if (Math.abs(d) > 0.0005) { current[k] += d * ease; moving = true; } else current[k] = want;
    }
    spin += (spinTarget - spin) * ease;
    if (Math.abs(spinTarget - spin) > 0.0005) moving = true;

    const near = STATES[g.t < 0.5 ? g.a : g.b];
    rig.setScreen(near.screen);
    const c = current;
    if (veil !== (veil = c.veil.toFixed(2))) canvas.parentElement.style.setProperty('--veil', veil);
    for (const key of parts.deck.keys.values()) {
      const u = key.userData;
      if (u.down !== u.target) { u.down += (u.target - u.down) * Math.min(1, dt * 30); if (Math.abs(u.target - u.down) < 0.01) u.down = u.target; key.position.y = u.rest - u.down * 0.13; moving = true; }
    }
    rig.draw(c, spin, width, height, 1.55, (0.5 - c.x) * width, -height * 0.03);
    api.onframe?.((name) => {
      parts[name].getWorldPosition(v);
      const edge = { lid: [4.7, -1.5], deck: [4.6, 1.5], memory: [1.9, 0.6], lock: [0.9, 0], radio: [0.4, 0] }[name]; // where the leader line lands
      if (edge) { v.x += edge[0]; v.z += edge[1]; }
      v.project(camera);
      return [(v.x * 0.5 + 0.5) * width, (-v.y * 0.5 + 0.5) * height];
    }, near === STATES.parts && Math.min(g.t, 1 - g.t) < 0.1 && c.lidAngle > 172);
    if (moving) wake();
  }
  function wake() { if (!frame) frame = requestAnimationFrame(render); }

  /* drag to turn */
  let grab = null;
  canvas.addEventListener('pointerdown', (e) => { grab = { x: e.clientX, spin: spinTarget }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (grab) { spinTarget = grab.spin - (e.clientX - grab.x) * 0.008; wake(); } });
  const drop = () => { grab = null; };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  addEventListener('scroll', () => {
    if (!grab && spinTarget) { const turn = Math.PI * 2; spin -= Math.round(spin / turn) * turn; spinTarget = 0; }
    wake();
  }, { passive: true });
  addEventListener('resize', measure);
  new ResizeObserver(measure).observe(document.body);

  /* the visitor's keyboard drives the machine's */
  const editing = () => document.activeElement?.matches('input, textarea');
  addEventListener('keydown', (e) => {
    if (editing() || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = parts.deck.keys.get(e.code);
    if (key) { key.userData.target = 1; wake(); }
    if (e.key === 'Backspace') rig.type((s) => s.slice(0, -1));
    else if (e.key.length === 1 && e.key !== ' ') rig.type((s) => (s + e.key).slice(-60));
    else return;
    wake();
  });
  const release = (code) => { const key = parts.deck.keys.get(code); if (key) { key.userData.target = 0; wake(); } };
  addEventListener('keyup', (e) => release(e.code));
  addEventListener('blur', () => { for (const code of parts.deck.keys.keys()) release(code); });

  const api = { onframe: null, measure };
  measure();
  return api;
}
