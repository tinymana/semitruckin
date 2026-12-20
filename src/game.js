'use strict';
/* ===================================================================
   SEMI TRUCKIN' - isometric 2.5D truck racer
   The simulation runs on a flat ground plane (x right, y toward the viewer).
   The camera squashes y by half (KY), so a 45 degree heading on the ground
   becomes the 2:1 isometric diagonal that the SE/SW/NE/NW sprites face.
   =================================================================== */

// ---------- Tweakables ----------
const BONUS_WORD = 'NINTENDO';   // any word works; the HUD and pickups follow it
const LAPS = 3;
const TOP = 640, ACCEL = 600;    // player's base top speed (ground units/s) and pull
const RIVALS = [
  { name: 'BLUE',   row: 4, hue: 213, top: 522, skill: .65, boosts: 0, aggro: .10, lane: -80 },
  { name: 'YELLOW', row: 5, hue: 46,  top: 604, skill: .95, boosts: .5, aggro: 1.0, lane: 20 },
  { name: 'GREEN',  row: 6, hue: 122, top: 536, skill: .80, boosts: .2, aggro: .25, lane: 80 },
];

// ---------- Constants ----------
const SPRITE_W = 168, SPRITE_H = 108, KY = .5;
const VW = 1280, VH = 720, HUD_H = 92, PLAY_H = VH - HUD_H;
const HW = 170, WALL = 250, STEP = 16, TAU = Math.PI * 2, Q = Math.PI / 4;
const INK = '#14121c';
// Ground-contact point of each direction's frame (S, SW, W, NW, N, NE, E, SE)
const ANCHOR = [[83, 73], [82, 73], [85, 81], [86, 74], [83, 73], [81, 74], [81, 81], [81, 73]];

const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }

// Map angles (0-360) to 8-direction index (0=S, 1=SW, 2=W, 3=NW, 4=N, 5=NE, 6=E, 7=SE)
function getDirectionIndex(angleDeg) {
  const normalized = ((angleDeg - 90) % 360 + 360) % 360;
  return Math.round(normalized / 45) % 8;
}

// ===================================================================
// PIXEL FONT (5x7, column bytes from ASCII 32)
// ===================================================================
const FONT = ('0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0004030000 001C224100 0041221C00 2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 ' +
  '3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 2745454539 3C4A494931 4121110907 3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3E415D594E ' +
  '7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F 1F2040201F 3F4038403F 6314081463 0304780403 6159494D43').split(' ');
const textCache = new Map();
function textImg(str, size, color, shadow) {
  const key = str + '|' + size + '|' + color + '|' + shadow;
  let im = textCache.get(key);
  if (im) return im;
  if (textCache.size > 500) textCache.clear();
  const pad = shadow && size >= 5 ? size : 0, c = mk(str.length * 6 * size + size + pad * 2, 9 * size + pad * 2), g = c.getContext('2d'); g.translate(pad, pad); c.pad = pad;
  const draw = (ox, oy, col) => {
    g.fillStyle = col;
    for (let i = 0; i < str.length; i++) {
      const f = FONT[str.charCodeAt(i) - 32]; if (!f) continue;
      for (let x = 0; x < 5; x++) { const b = parseInt(f.substr(x * 2, 2), 16); for (let y = 0; y < 8; y++) if (b >> y & 1) g.fillRect((i * 6 + x) * size + ox, y * size + oy, size, size); }
    }
  };
  if (pad) { const o = Math.ceil(size * .55); for (const [a, b] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) draw(a * o, b * o, shadow); }
  if (shadow) draw(Math.max(1, size * .5 | 0) + (size > 2 ? 1 : 0), Math.max(1, size * .5 | 0) + (size > 2 ? 1 : 0), shadow);
  draw(0, 0, color); textCache.set(key, c); return c;
}
function text(str, x, y, size = 2, color = '#fff', align = 'l', shadow = INK) {
  str = String(str).toUpperCase(); const w = str.length * 6 * size - size;
  const im = textImg(str, size, color, shadow);
  ctx.drawImage(im, Math.round(align === 'c' ? x - w / 2 : align === 'r' ? x - w : x) - im.pad, Math.round(y) - im.pad);
  return w;
}

// ===================================================================
// SOUND (WebAudio, all synthesised)
// ===================================================================
const Snd = {
  ac: null, muted: false, music: false, step: 0, next: 0,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const ac = this.ac = new AC(); this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : .5; this.out.connect(ac.destination);
      const n = ac.sampleRate, b = this.nb = ac.createBuffer(1, n, n), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      // diesel engine: two detuned oscillators through a low-pass
      this.eg = ac.createGain(); this.eg.gain.value = 0; this.ef = ac.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.frequency.value = 300;
      this.e1 = ac.createOscillator(); this.e1.type = 'sawtooth'; this.e2 = ac.createOscillator(); this.e2.type = 'square';
      this.e1.connect(this.ef); this.e2.connect(this.ef); this.ef.connect(this.eg); this.eg.connect(this.out); this.e1.start(); this.e2.start();
      // tyre squeal loop
      const s = ac.createBufferSource(); s.buffer = b; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 7;
      this.sg = ac.createGain(); this.sg.gain.value = 0; s.connect(f); f.connect(this.sg); this.sg.connect(this.out); s.start();
    } catch (e) { this.ac = null; }
  },
  mute() { this.muted = !this.muted; if (this.ac) this.out.gain.value = this.muted ? 0 : .5; },
  tone(f, dur, type = 'square', vol = .15, slide = 0, delay = 0) {
    if (!this.ac) return; const t = this.ac.currentTime + delay, o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur);
  },
  noise(dur, freq, vol = .3, slideTo = 80, delay = 0) {
    if (!this.ac) return; const t = this.ac.currentTime + delay, s = this.ac.createBufferSource(), f = this.ac.createBiquadFilter(), g = this.ac.createGain();
    s.buffer = this.nb; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f); f.connect(g); g.connect(this.out); s.start(t); s.stop(t + dur);
  },
  engine(speed, thr, on, skid) {
    if (!this.ac) return; const t = this.ac.currentTime, gear = (speed % 230) / 230, f = 38 + gear * 34 + speed * .035;
    this.e1.frequency.setTargetAtTime(f, t, .05); this.e2.frequency.setTargetAtTime(f * .502, t, .05);
    this.ef.frequency.setTargetAtTime(220 + speed * .7 + thr * 260, t, .06); this.eg.gain.setTargetAtTime(on ? .11 + thr * .05 : 0, t, .06);
    this.sg.gain.setTargetAtTime(on ? skid * .16 : 0, t, .05);
  },
  boom() { this.noise(.7, 2400, .7); this.tone(110, .5, 'triangle', .4, -80); },
  missile() { this.noise(.45, 5000, .28, 500); this.tone(900, .35, 'sawtooth', .07, -700); },
  bomb() { this.tone(300, .18, 'square', .1, -200); },
  pickup() { this.tone(660, .07); this.tone(990, .12, 'square', .13, 0, .07); },
  letter() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .1, 'square', .13, 0, i * .06)); },
  word() { [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => this.tone(f, .16, 'square', .15, 0, i * .1)); },
  boost() { this.tone(200, .5, 'sawtooth', .13, 900); this.noise(.4, 600, .2, 4000); },
  spin() { this.tone(900, .9, 'sine', .16, -600); },
  splash() { this.noise(.3, 1800, .2, 500); },
  thud(v) { this.noise(.16, 600, clamp(v / 700, .08, .4)); },
  horn() { for (const f of [311, 370, 466]) this.tone(f, .65, 'sawtooth', .07); },
  siren() { for (let i = 0; i < 5; i++) this.tone(500 + i * 130, .2, 'sawtooth', .08, 500, i * .13); },
  beep(go) { this.tone(go ? 880 : 440, go ? .6 : .18, 'square', .16); },
  fanfare(win) { (win ? [392, 523, 659, 784, 659, 784, 1047] : [392, 370, 349, 330]).forEach((f, i) => this.tone(f, win ? .16 : .26, 'square', .14, 0, i * (win ? .13 : .24))); },
  // Original 8-bar boogie loop (semitones from A2)
  tick() {
    if (!this.ac || !this.music) { this.next = 0; return; } const t = this.ac.currentTime; if (!this.next || this.next < t - .3) this.next = t + .05;
    const root = [0, 0, 5, 0, 7, 5, 0, 7], bass = [0, 0, 7, 0, 9, 0, 7, 4];
    const lead = '..7.a.c.|c.a.7.5.|..9.c.e.|7...7.a.|b.b.9.7.|5.9.c.9.|a.7.5.3.|7.b.e...'.split('|');
    while (this.next < t + .15) {
      const b = (this.step >> 3) % 8, s = this.step & 7, d = this.next - t, hz = n => 110 * 2 ** (n / 12);
      this.tone(hz(root[b] + bass[s] - 12), .14, 'triangle', .2, 0, d);
      const l = lead[b][s]; if (l !== '.') this.tone(hz(parseInt(l, 16) + 24), .15, 'square', .035, 0, d);
      if (s % 2 === 0) this.noise(.04, 7000, s % 4 === 2 ? .12 : .05, 3000, d);
      this.next += .155; this.step++;
    }
  }
};

// ===================================================================
// TRACKS. Corner points on a (u,v) grid of 100 units; the grid is rotated
// 45 degrees, so u runs to the SE on screen and v runs to the SW.
// pace scales the rivals' top speed on that track (higher = harder).
// ===================================================================
const TRACKS = [
  { name: 'DIESEL MEADOWS', theme: 'grass', pace: 0.945, seed: 11, pts: [[0, 26], [0, 0], [34, 0], [34, 14], [21, 14], [21, 26]] },
  { name: 'BUZZARD FLATS', theme: 'desert', pace: 0.885, seed: 29, pts: [[12, 28], [24, 28], [30, 22], [44, 22], [44, 8], [28, 8], [20, 0], [0, 0], [0, 16], [12, 16]] },
  { name: 'BLACK ICE PASS', theme: 'snow', pace: 0.925, seed: 47, pts: [[0, 41], [0, 0], [30, 0], [30, 12], [15, 12], [15, 23], [36, 23], [36, 35], [26, 35], [20, 41]] },
];
const THEMES = {
  grass:  { base: '#3f8f3c', specks: ['#4da348', '#357d35', '#5bb352', '#2f7030'], run: '#5f9a45', runSpeck: ['#6fab50', '#50863c', '#8a8a4c'], road: '#5a5c68', roadSpeck: ['#545662', '#62646f', '#4e505b'], wall: ['#e9e4d4', '#d2453c'], top: ['#fffbee', '#ee6a5c'], props: ['tree', 'tree', 'tree', 'bush', 'rock'] },
  desert: { base: '#d59a54', specks: ['#e0a962', '#c78b48', '#eab874', '#b87c3f'], run: '#c08445', runSpeck: ['#ce9350', '#ad7439', '#d9a565'], road: '#6a6066', roadSpeck: ['#625960', '#726870', '#5a5158'], wall: ['#f0d9a8', '#3f7f8c'], top: ['#fff0cc', '#5ea5b2'], props: ['cactus', 'cactus', 'rock', 'bush2', 'rock'] },
  snow:   { base: '#dfe9f2', specks: ['#eef5fb', '#cbdae8', '#ffffff', '#bfd0e0'], run: '#c3d3e2', runSpeck: ['#d3e0ec', '#b2c5d7', '#e6eef6'], road: '#4d5566', roadSpeck: ['#475060', '#566072', '#667085'], wall: ['#cfe0ee', '#3e6fb5'], top: ['#ffffff', '#6a98d8'], props: ['pine', 'pine', 'pine', 'rock2', 'pine'] },
};

function buildTrack(def) {
  const c = Math.SQRT1_2 * 100, P = def.pts.map(([u, v]) => ({ x: (u - v) * c, y: (u + v) * c }));
  // 1. fillet the corners into arcs, 2. resample at an even spacing
  const raw = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], d = P[(i + 1) % n];
    const h1 = Math.atan2(b.y - a.y, b.x - a.x), h2 = Math.atan2(d.y - b.y, d.x - b.x), turn = angDiff(h2, h1);
    const R = Math.abs(turn) > 1 ? 440 : 720, T = R * Math.tan(Math.abs(turn) / 2), sg = Math.sign(turn);
    const sx = b.x - Math.cos(h1) * T, sy = b.y - Math.sin(h1) * T, ox = sx - Math.sin(h1) * R * sg, oy = sy + Math.cos(h1) * R * sg;
    for (let k = 0; k <= 24; k++) { const h = h1 + turn * k / 24; raw.push({ x: ox + Math.sin(h) * R * sg, y: oy - Math.cos(h) * R * sg }); }
  }
  raw.push(raw[0]);
  let L = 0; const acc = [0]; for (let i = 1; i < raw.length; i++) acc.push(L += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  const N = Math.round(L / STEP), S = []; let j = 1;
  for (let i = 0; i < N; i++) { const s = i * L / N; while (acc[j] < s) j++; const t = (s - acc[j - 1]) / (acc[j] - acc[j - 1] || 1); S.push({ x: lerp(raw[j - 1].x, raw[j].x, t), y: lerp(raw[j - 1].y, raw[j].y, t), s }); }
  for (let i = 0; i < N; i++) { const a = S[(i + N - 1) % N], b = S[(i + 1) % N], d = Math.hypot(b.x - a.x, b.y - a.y); S[i].tx = (b.x - a.x) / d; S[i].ty = (b.y - a.y) / d; S[i].h = Math.atan2(S[i].ty, S[i].tx); }
  for (let i = 0; i < N; i++) S[i].k = Math.abs(angDiff(S[(i + 6) % N].h, S[(i + N - 6) % N].h));
  // start line: 45% of the way down the first straight
  const len0 = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y), mx = lerp(P[0].x, P[1].x, .42), my = lerp(P[0].y, P[1].y, .42);
  let st = 0, bd = 1e9; S.forEach((p, i) => { const d = Math.hypot(p.x - mx, p.y - my); if (d < bd) { bd = d; st = i; } });
  const R = S.slice(st).concat(S.slice(0, st)); R.forEach((p, i) => p.s = i * L / N);
  const T = { def, theme: THEMES[def.theme], S: R, N, L, ds: L / N };
  T.minX = Math.min(...R.map(p => p.x)) - 900; T.maxX = Math.max(...R.map(p => p.x)) + 900;
  T.minY = Math.min(...R.map(p => p.y)) - 1000; T.maxY = Math.max(...R.map(p => p.y)) + 1000;
  layoutFeatures(T); return T;
}
const at = (T, s, lat = 0) => { const p = T.S[((Math.round(s / T.ds) % T.N) + T.N) % T.N]; return { x: p.x - p.ty * lat, y: p.y + p.tx * lat, h: p.h, k: p.k, p }; };
// Nearest centre-line sample, searched near the last known index so trucks can't skip sections
function locate(T, x, y, idx, win = 26) {
  let b = idx, bd = 1e12;
  for (let o = -win; o <= win; o++) { const i = (idx + o + T.N) % T.N, p = T.S[i], d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; b = i; } }
  const p = T.S[b]; return { i: b, lat: (y - p.y) * p.tx - (x - p.x) * p.ty, s: p.s + (x - p.x) * p.tx + (y - p.y) * p.ty };
}

function layoutFeatures(T) {
  const r = rng(T.def.seed), n = Math.floor((T.L - 900) / 560); T.haz = []; T.items = []; T.letterSlots = [];
  const order = ['missile', 'oil', 'bomb', 'water', 'cage', 'oil', 'missile', 'water', 'bomb', 'oil'];
  // boost pads sit at the head of long straights
  for (let s = 560, prev = -1e9; s < T.L - 700; s += 60) { let k = 0; for (let d = -40; d < 600; d += 40) k = Math.max(k, at(T, s + d).k); if (k < .05 && s - prev > 1900) { prev = s; const lat = [-85, 85][r() * 2 | 0], p = at(T, s, lat); T.haz.push({ type: 'boost', s, lat, x: p.x, y: p.y, h: p.h, r: 62, seed: r() * 1e6 | 0 }); } }
  let o = 0, lastLat = 0;
  for (let i = 0; i < n; i++) {
    const s = 620 + i * 560 + r() * 90; let type = order[o++ % order.length]; if (type === 'cage' && T.items.some(q => q.type === 'cage')) type = 'missile';
    let lat = [-95, 0, 95][r() * 3 | 0]; if (lat === lastLat) lat = lat ? -lat : 95; lastLat = lat;
    const pad = T.haz.find(z => z.type === 'boost' && Math.abs(z.s - s) < 230); if (pad) lat = lastLat = pad.lat > 0 ? -95 : 95;
    const p = at(T, s, lat);
    if (type === 'oil' || type === 'water') T.haz.push({ type, s, lat, x: p.x, y: p.y, h: p.h, r: type === 'water' ? 78 : 58, seed: r() * 1e6 | 0 });
    else T.items.push({ type, x: p.x, y: p.y, s, lat, t: 0 });
    T.letterSlots.push({ s: s + 280, lat: [-105, 0, 105][r() * 3 | 0] });
  }
}

// ---------- Ground painting (half resolution, scaled up for chunky pixels) ----------
function paintGround(T) {
  const th = T.theme, r = rng(T.def.seed * 7), w = (T.maxX - T.minX) / 2, h = (T.maxY - T.minY) * KY / 2;
  const g = mk(w, h), c = g.getContext('2d'), W = g.width, H = g.height;
  const ground = q => q.setTransform(.5, 0, 0, .5 * KY, -T.minX / 2, -T.minY * KY / 2);
  const path = new Path2D(); T.S.forEach((p, i) => i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)); path.closePath(); T.path = path;
  c.fillStyle = th.base; c.fillRect(0, 0, W, H);
  // soft patches and tufts
  for (let i = 0; i < W * H / 9000; i++) { c.fillStyle = th.specks[r() * 2 | 0]; c.globalAlpha = .35; const x = r() * W, y = r() * H, s = 14 + r() * 40; for (let k = 0; k < 5; k++) c.fillRect(x + (r() - .5) * s | 0, y + (r() - .5) * s * .5 | 0, s * r() + 6 | 0, s * .3 * r() + 3 | 0); }
  c.globalAlpha = 1;
  for (let i = 0; i < W * H / 130; i++) { c.fillStyle = th.specks[r() * 4 | 0]; const x = r() * W | 0, y = r() * H | 0; c.fillRect(x, y, 1 + (r() * 2 | 0), 1); if (r() < .3) c.fillRect(x, y - 1, 1, 1); }
  // textured strokes go on a side layer so the speckle is clipped to the stroke
  const layer = mk(W, H), l = layer.getContext('2d');
  const band = (half, col, specks, dens) => {
    l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; l.clearRect(0, 0, W, H); ground(l); l.lineJoin = 'round'; l.strokeStyle = col; l.lineWidth = half * 2; l.stroke(path);
    l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < W * H / dens; i++) { l.fillStyle = specks[r() * specks.length | 0]; l.fillRect(r() * W | 0, r() * H | 0, 1 + (r() * 3 | 0), 1); }
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(layer, 0, 0);
  };
  band(WALL + 6, th.run, th.runSpeck, 60);
  ground(c); c.lineJoin = 'round';
  c.strokeStyle = INK; c.lineWidth = (HW + 24) * 2; c.stroke(path);
  c.strokeStyle = '#f4f0e6'; c.lineWidth = (HW + 20) * 2; c.stroke(path);
  c.strokeStyle = '#d8392f'; c.setLineDash([52, 52]); c.stroke(path); c.setLineDash([]);
  c.strokeStyle = INK; c.lineWidth = (HW + 3) * 2; c.stroke(path);
  band(HW, th.road, th.roadSpeck, 22);
  // edge lines and centre dashes
  ground(c); c.strokeStyle = '#ece9dd';
  for (const sd of [-1, 1]) { c.beginPath(); T.S.forEach((p, i) => { const x = p.x - p.ty * sd * (HW - 14), y = p.y + p.tx * sd * (HW - 14); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.lineWidth = 6; c.stroke(); }
  c.strokeStyle = '#f2c53d'; c.lineWidth = 7; c.setLineDash([70, 90]); c.stroke(path); c.setLineDash([]);
  // start line, grid boxes
  const st = at(T, 0); c.save(); c.translate(st.x, st.y); c.rotate(st.h);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 17; k++) { c.fillStyle = (i + k) & 1 ? '#f6f4ec' : '#1b1924'; c.fillRect(i * 20 - 40, -HW + k * 20, 20, 20); } c.restore();
  c.strokeStyle = '#ece9dd'; c.lineWidth = 6;
  for (let i = 0; i < 4; i++) { const p = at(T, -GRID[i][0] + 78, GRID[i][1]); c.save(); c.translate(p.x, p.y); c.rotate(p.h); c.beginPath(); c.moveTo(-40, -48); c.lineTo(0, -48); c.lineTo(0, 48); c.lineTo(-40, 48); c.stroke(); c.restore(); }
  // oil and water
  for (const z of T.haz) if (z.type !== 'boost') {
    const q = rng(z.seed), blob = (rad, col, ox = 0, oy = 0) => { c.fillStyle = col; c.beginPath(); for (let a = 0; a < 18; a++) { const R = rad * (.82 + q() * .3), t = a / 18 * TAU; c.lineTo(z.x + ox + Math.cos(t) * R, z.y + oy + Math.sin(t) * R); } c.closePath(); c.fill(); };
    if (z.type === 'oil') { blob(z.r * 1.12, '#2a2833'); blob(z.r, '#0e0c14'); blob(z.r * .5, '#3a2a5a', -10, -14); blob(z.r * .34, '#2c6a72', -16, -20); blob(z.r * .17, '#c9d6e8', -24, -28); }
    else { blob(z.r * 1.12, '#3c4658'); blob(z.r, '#2f78c4'); blob(z.r * .74, '#4b9ae0', -6, -8); blob(z.r * .3, '#a5d8fa', -22, -24); blob(z.r * .12, '#ffffff', 24, 10); }
  }
  T.ground = g; T.gctx = c; ground(c); c.lineCap = 'round';
}

// ---------- Barriers and scenery (depth-sorted with the trucks) ----------
function buildScenery(T) {
  const th = T.theme, r = rng(T.def.seed * 13), seg = 3; T.walls = []; T.props = [];
  for (const sd of [-1, 1]) for (let i = 0, k = 0; i < T.N; i += seg, k++) {
    const a = T.S[i], b = T.S[(Math.min(i + seg, T.N)) % T.N], f = (p, d) => [p.x - p.ty * sd * d, (p.y + p.tx * sd * d) * KY];
    const A = f(a, WALL), B = f(b, WALL), C = f(b, WALL + 20), D = f(a, WALL + 20), q = A[1] + B[1] > C[1] + D[1] ? [...A, ...B, ...C, ...D] : [...D, ...C, ...B, ...A]; // near edge first
    T.walls.push({ q, x0: A[0], y0: A[1], y: (A[1] + B[1]) / 2 / KY, c: (k >> 1) & 1, sh: (q[2] - q[0]) * (q[3] - q[1]) > 0 });
  }
  const far = (x, y, m) => { for (let i = 0; i < T.N; i += 4) { const p = T.S[i]; if ((p.x - x) ** 2 + (p.y - y) ** 2 < m * m) return false; } return true; };
  const put = (img, x, y) => T.props.push({ img, x, y });
  // grandstands and billboards near the line, signs round the track
  const st = at(T, 0), outSide = [-1, 1].sort((a, b) => at(T, 0, a * 470).y - at(T, 0, b * 470).y)[0];
  for (const ds of [-420, 0, 420]) { const p = at(T, ds, outSide * 450); if (far(p.x, p.y, 400)) put(SPR.stand, p.x, p.y); }
  let b = 0; for (let s = 900; s < T.L - 500; s += 1150) { const p = at(T, s, (r() < .5 ? -1 : 1) * 380); if (far(p.x, p.y, 350)) put(SPR.boards[b++ % SPR.boards.length], p.x, p.y); }
  const area = (T.maxX - T.minX) * (T.maxY - T.minY);
  for (let i = 0; i < area / 42000; i++) { const x = lerp(T.minX, T.maxX, r()), y = lerp(T.minY, T.maxY, r()); if (far(x, y, 345) && !T.props.some(p => Math.abs(p.x - x) < 95 && Math.abs(p.y - y) < 95)) put(SPR[th.props[r() * th.props.length | 0]][r() * 3 | 0], x, y); }
}

// ===================================================================
// PROCEDURAL SPRITES (props, pickups, icons). Drawn small, outlined, doubled.
// ===================================================================
const SPR = {};
function sprite(w, h, fn, scale = 2, outline = true) {
  const s = mk(w, h), g = s.getContext('2d'); fn(g, (x, y, ww, hh, c) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); });
  if (outline) {
    const d = g.getImageData(0, 0, w, h), a = d.data, src = new Uint8ClampedArray(a), on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 110;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (on(x, y)) { a[i + 3] = 255; continue; } if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) { a[i] = 20; a[i + 1] = 18; a[i + 2] = 28; a[i + 3] = 255; } else a[i + 3] = 0; }
    g.putImageData(d, 0, 0);
  }
  const o = mk(w * scale, h * scale), q = o.getContext('2d'); q.imageSmoothingEnabled = false; q.drawImage(s, 0, 0, w * scale, h * scale); return o;
}
function makeSprites() {
  const disc = (g, x, y, rx, ry, c) => { g.fillStyle = c; for (let j = -ry; j <= ry; j++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + .4)) ** 2))); g.fillRect(Math.round(x - w), Math.round(y + j), w * 2 + 1, 1); } };
  const tree = seed => sprite(44, 58, (g, R) => { const r = rng(seed); R(20, 42, 5, 13, '#6b4426'); R(20, 42, 2, 13, '#8a5a34');
    const B = []; for (let i = 0; i < 9; i++) B.push([22 + (r() - .5) * 20, 23 + (r() - .5) * 24, 8 + r() * 5]); B.sort((a, b) => b[1] - a[1]);
    for (const [x, y, s] of B) disc(g, x + 1, y + 2, s, s * .85 | 0, '#1f5f2c'); for (const [x, y, s] of B) disc(g, x, y, s - 1, s * .78 | 0, '#2f8038'); for (const [x, y, s] of B) disc(g, x - 2, y - 2, s * .6 | 0, s * .45 | 0, '#4aa346');
    for (let i = 0; i < 40; i++) { const x = 8 + r() * 28 | 0, y = 8 + r() * 30 | 0; if (g.getImageData(x, y, 1, 1).data[3]) R(x, y, 2, 1, r() < .5 ? '#6cc25c' : '#256b30'); } });
  const pine = seed => sprite(38, 62, (g, R) => { const r = rng(seed); R(17, 50, 4, 10, '#5a3a26'); const n = 4;
    for (let i = n - 1; i >= 0; i--) { const top = 4 + i * 11, ht = 17, w = 7 + i * 3.2; for (let y = 0; y < ht; y++) { const ww = Math.round(w * y / ht); R(19 - ww, top + y, ww * 2 + 1, 1, '#1f5a50'); R(19 - ww, top + y, ww, 1, '#2b7664'); }
      for (let x = -w; x < w; x += 2) { const y = Math.abs(x) / w * ht; R(19 + x | 0, top + y | 0, 2, 3 + (r() * 3 | 0), '#eef6ff'); } } });
  const cactus = seed => sprite(34, 52, (g, R) => { const r = rng(seed), a = 14 + r() * 8 | 0, b = 12 + r() * 10 | 0, col = (x, y, w, h) => { R(x, y + 1, w, h - 1, '#3b7f46'); R(x + 1, y, w - 2, h, '#3b7f46'); R(x + 1, y + 1, 2, h - 2, '#6fb565'); R(x + w - 2, y + 1, 1, h - 2, '#28603a'); };
    col(13, 6, 8, 44); R(7, a + 12, 8, 5, '#3b7f46'); col(5, a, 6, 16); R(20, b + 14, 7, 5, '#3b7f46'); col(24, b, 6, 18); R(15, 4, 4, 3, '#e85d8a'); });
  const rock = (seed, A, B, C) => sprite(36, 26, g => { const r = rng(seed); for (let i = 0; i < 4; i++) { const x = 10 + i * 5 + r() * 3, y = 16 - r() * 4, s = 6 + r() * 4; disc(g, x + 1, y + 2, s, 5, C); disc(g, x, y, s - 1, 5, B); disc(g, x - 2, y - 2, s * .55 | 0, 2, A); } });
  const bush = (seed, A, B, C) => sprite(32, 22, g => { const r = rng(seed); for (let i = 0; i < 5; i++) { const x = 8 + i * 4, y = 13 - r() * 4; disc(g, x, y + 2, 6, 5, C); disc(g, x, y, 5, 4, B); disc(g, x - 1, y - 2, 3, 1, A); } });
  const three = f => [1, 2, 3].map(f);
  SPR.tree = three(tree); SPR.pine = three(pine); SPR.cactus = three(cactus);
  SPR.rock = three(i => rock(i, '#c9bfb4', '#978c86', '#655d60')); SPR.rock2 = three(i => rock(i, '#ffffff', '#aebdcc', '#6d7c90'));
  SPR.bush = three(i => bush(i, '#79cc62', '#3f9044', '#28693a')); SPR.bush2 = three(i => bush(i, '#d8c070', '#a89048', '#7a6634'));
  SPR.stand = sprite(112, 62, (g, R) => { const r = rng(5); R(2, 40, 108, 18, '#8c93a8'); for (let x = 4; x < 110; x += 9) R(x, 42, 2, 16, '#5d6379');
    for (let row = 0; row < 5; row++) { R(2, 12 + row * 6, 108, 6, row & 1 ? '#b3bacb' : '#a0a8bc'); for (let x = 4; x < 106; x += 4) if (r() < .85) { R(x, 12 + row * 6, 3, 5, pick2(r, ['#e8433a', '#3f78d0', '#f2c53d', '#46a850', '#f4f0e6', '#8c4fc0'])); R(x, 10 + row * 6, 3, 3, pick2(r, ['#f0c49a', '#a86e48', '#7a4a30', '#e4b088'])); } }
    R(0, 0, 112, 6, '#d2453c'); for (let x = 0; x < 112; x += 16) R(x, 0, 8, 6, '#f4f0e6'); R(3, 6, 2, 8, '#5d6379'); R(107, 6, 2, 8, '#5d6379'); });
  const board = (a, b, bg, fg) => sprite(78, 50, (g, R) => { R(14, 34, 4, 15, '#5d6379'); R(60, 34, 4, 15, '#5d6379'); R(2, 2, 74, 33, '#f4f0e6'); R(4, 4, 70, 29, bg); const A = textImg(a, 1, fg, ''), B = textImg(b, 1, fg, ''); g.drawImage(A, 39 - A.width / 2 | 0, 9); g.drawImage(B, 39 - B.width / 2 | 0, 20); });
  SPR.boards = [board('TINY MANA', 'STUDIOS', '#1b1924', '#f6e9c2'), board('HONK IF', 'LOADED', '#d2453c', '#ffffff'), board('EAT GAS', 'NEXT EXIT', '#2c6ab0', '#ffe27a'), board('BIG RIG', 'DINER', '#2f8038', '#ffffff')];
  // pickups
  const crate = (A, B, C, fn) => sprite(30, 32, (g, R) => { R(3, 4, 24, 24, B); R(3, 4, 24, 2, A); R(3, 4, 2, 24, A); R(3, 26, 24, 2, C); R(25, 4, 2, 24, C); fn(g, R); });
  const rocket = (R, x, y) => { R(x + 6, y, 3, 2, '#fff'); R(x + 5, y + 2, 5, 3, '#e8433a'); R(x + 5, y + 5, 5, 8, '#f4f0e6'); R(x + 8, y + 5, 2, 8, '#b4bccb'); R(x + 3, y + 10, 2, 5, '#e8433a'); R(x + 10, y + 10, 2, 5, '#b03028'); R(x + 5, y + 13, 5, 2, '#5d6379'); R(x + 6, y + 15, 3, 3, '#f2c53d'); };
  const bomb = (g, R, x, y) => { disc(g, x + 7, y + 10, 6, 6, '#2a2836'); disc(g, x + 5, y + 8, 2, 2, '#8088a0'); R(x + 9, y + 2, 4, 3, '#5d6379'); R(x + 12, y, 2, 2, '#c9a060'); R(x + 13, y - 2, 3, 3, '#ffd24a'); };
  const cage = (R, x, y) => { for (const c of [['#7a8296', 1], ['#f2f5fb', 0]]) { const o = c[1]; R(x + 2 + o, y + 3 + o, 14, 2, c[0]); R(x + 2 + o, y + 3 + o, 2, 13, c[0]); R(x + 14 + o, y + 3 + o, 2, 13, c[0]); R(x + o, y + 14 + o, 18, 2, c[0]); for (let i = 0; i < 10; i++) R(x + 4 + i + o, y + 5 + i + o, 2, 1, c[0]); } };
  SPR.i_missile = crate('#8fc2f5', '#3f78d0', '#274c90', (g, R) => rocket(R, 7, 7)); SPR.i_bomb = crate('#ffb37a', '#e07a30', '#94461a', (g, R) => bomb(g, R, 8, 8)); SPR.i_cage = crate('#ffe98a', '#d9a520', '#8a6210', (g, R) => cage(R, 6, 6));
  SPR.hMissile = sprite(16, 20, (g, R) => rocket(R, 1, 1)); SPR.hBomb = sprite(19, 20, (g, R) => bomb(g, R, 1, 3)); SPR.hCage = sprite(21, 20, (g, R) => cage(R, 1, 0)); SPR.bomb = SPR.hBomb;
  SPR.letter = {}; for (const ch of new Set(BONUS_WORD)) SPR.letter[ch] = sprite(26, 28, (g, R) => { disc(g, 13, 14, 11, 11, '#b8860f'); disc(g, 12, 13, 10, 10, '#ffd84a'); disc(g, 12, 13, 8, 8, '#e8433a'); g.drawImage(textImg(ch, 2, '#ffffff', ''), 7, 6); });
}
const pick2 = (r, a) => a[r() * a.length | 0];

// Rival versions of the braking and damage rows: shift the red paint to each rival's hue
let sheet = null, rivalRows = null;
function buildRivalRows(img) {
  const c = mk(SPRITE_W * 8, SPRITE_H * 6), g = c.getContext('2d', { willReadFrequently: true });
  RIVALS.forEach((rv, i) => {
    g.drawImage(img, 0, SPRITE_H * 2, SPRITE_W * 8, SPRITE_H * 2, 0, i * SPRITE_H * 2, SPRITE_W * 8, SPRITE_H * 2);
    const d = g.getImageData(0, i * SPRITE_H * 2, SPRITE_W * 8, SPRITE_H * 2), a = d.data;
    for (let p = 0; p < a.length; p += 4) {
      const R = a[p], G = a[p + 1], B = a[p + 2]; if (a[p + 3] < 200) continue;
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B), s = mx ? (mx - mn) / mx : 0; if (mx !== R || s < .32 || (G - B) / (mx - mn || 1) > .42) continue;
      const v = Math.min(255, mx * (rv.hue === 46 ? 1.08 : rv.hue === 122 ? .8 : .92)), h = rv.hue / 60, f = h - Math.floor(h), P = v * (1 - s), U = v * (1 - s * f), W = v * (1 - s * (1 - f));
      const o = [[v, W, P], [U, v, P], [P, v, W], [P, U, v], [W, P, v], [v, P, U]][Math.floor(h) % 6]; a[p] = o[0]; a[p + 1] = o[1]; a[p + 2] = o[2];
    }
    g.putImageData(d, 0, i * SPRITE_H * 2);
  });
  rivalRows = c;
}

// ===================================================================
// GAME STATE
// ===================================================================
const GRID = [[150, 85], [150, -85], [330, 85], [330, -85]]; // [distance behind the line, lateral]
const G = { mode: 'title', t: 0, score: 0, hi: 0, stage: 0, continues: 3, letters: [], rig: 0, shake: 0, msg: null, paused: false };
try { G.hi = +localStorage.getItem('semitruckin.hi') || 0; } catch (e) {}
let T, trucks, player, shots, bombs, parts, letters, cam, raceT, countdown, finished, pops;
const keys = {}; const input = { fire: false, swap: false };

function newTruck(i, isPlayer, rv) {
  const [back, lat] = GRID[i], p = at(T, -back, lat);
  return { isPlayer, rv, name: isPlayer ? 'RED' : rv.name, x: p.x, y: p.y, z: 0, vz: 0, h: p.h, vx: 0, vy: 0, w: 0, snap: p.h, idx: ((Math.round(-back / T.ds)) + T.N) % T.N, lat, s: T.L - back, prog: -back,
    spin: 0, spinDir: 1, wreck: 0, safe: 0, boost: 0, cage: 0, fury: 0, rage: 0, furyCd: 8, missiles: isPlayer ? 2 : rv.name === 'YELLOW' ? 1 : 0, bombs: isPlayer ? 1 : rv && rv.name !== 'YELLOW' ? 1 : 0, sel: 'missile',
    fireCd: rnd(5, 9), lane: rv ? rv.lane : 0, laneT: rv ? rv.lane : 0, stuck: 0, rev: 0, surf: 'road', thr: 0, brk: 0, skid: 0, lapStart: 0, lap: 0, best: 0, place: 0, wet: 0, ign: {} };
}
function startRace(stage, attract) {
  T = buildTrack(TRACKS[stage % TRACKS.length]); paintGround(T); buildScenery(T);
  const red = newTruck(attract ? 0 : 3, true); trucks = [red, newTruck(attract ? 3 : 2, false, RIVALS[0]), newTruck(attract ? 2 : 0, false, RIVALS[1]), newTruck(1, false, RIVALS[2])]; player = red;
  shots = []; bombs = []; parts = []; letters = []; pops = []; raceT = 0; countdown = attract ? 0 : 3.6; finished = 0; G.msg = null; G.attract = attract;
  if (!attract) { G.mode = 'race'; spawnLetter(); spawnLetter(); }
  const p = player; cam = { x: p.x, y: p.y * KY }; Snd.music = !attract;
}
function spawnLetter() {
  const need = []; for (let i = 0; i < BONUS_WORD.length; i++) if (!G.letters[i] && !letters.some(l => l.i === i)) need.push(i);
  if (!need.length || letters.length >= 2) return; const i = pick(need);
  const far = T.letterSlots.filter(s => { const d = (s.s - (player.s || 0) + T.L) % T.L; return d > 900 && d < T.L - 500 && !letters.some(l => Math.abs(l.s - s.s) < 700); });
  const sl = pick(far.length ? far : T.letterSlots), p = at(T, sl.s, sl.lat); letters.push({ i, ch: BONUS_WORD[i], x: p.x, y: p.y, s: sl.s });
}
const loop = s => T.S.length ? ((s + T.L * 1.5) % T.L) - T.L / 2 : 0; // signed wrap of a track distance
function score(n, x, y) { if (G.attract || player.place) return; G.score += n; if (x !== undefined) pops.push({ x, y, t: 0, s: '+' + n }); }
function say(s, color = '#ffd84a', dur = 1.6) { if (!G.attract) G.msg = { s, color, t: dur }; }

// ===================================================================
// SIMULATION
// ===================================================================
const onRoad = t => Math.abs(t.lat) < HW + 22;
function topSpeed(t) {
  let v = t.isPlayer ? TOP * (1 + G.rig * .06) : t.rv.top * (T.def.pace + Math.floor(G.stage / TRACKS.length) * .05);
  if (!t.isPlayer && !G.attract) { const gap = player.prog - t.prog; v *= 1 + clamp(gap / (gap < 0 ? 7000 : 9000), -.2, t.rv.name === 'YELLOW' ? .13 : .08); }
  if (t.fury > 0) v *= 1.38; if (t.boost > 0) v *= 1.5; if (t.cage > 0) v *= 1.06;
  if (t.surf === 'water') v *= .45; else if (!onRoad(t)) v *= .5; return v;
}
function drive(t, c, dt) {
  const fx = Math.cos(t.h), fy = Math.sin(t.h); let vf = t.vx * fx + t.vy * fy, vl = -t.vx * fy + t.vy * fx; const sp = Math.hypot(t.vx, t.vy);
  const out = t.spin > 0; t.thr = out ? 0 : c.thr; t.brk = out ? 0 : c.brk;
  if (!out) {
    // steering has inertia: the turn rate eases toward the input, scaled by speed
    const grip0 = clamp(sp / 240, .4, 1), want = c.st * 3.1 * grip0 * (vf < -20 ? -1 : 1);
    t.w += (want - t.w) * Math.min(1, dt * 9); t.h += t.w * dt;
    if (c.assist) { // with the wheel released, settle onto the nearest of the 8 headings
      if (c.st) t.snap = Math.round((t.h + Math.sign(t.w) * .13) / Q) * Q; else t.h += angDiff(t.snap, t.h) * Math.min(1, dt * 7);
    }
    const top = topSpeed(t), A = ACCEL * (t.boost > 0 ? 3 : t.fury > 0 ? 1.8 : 1);
    if (c.thr) vf += A * c.thr * dt * (1 - vf / top) * (vf > top ? 2.2 : 1); else vf -= vf * .9 * dt;
    if (c.brk) { if (vf > 15) vf = Math.max(0, vf - 1050 * dt); else vf = Math.max(-210, vf - 420 * dt); }
    const hard = Math.abs(t.w) > 1.9 && sp > 430, g = t.surf === 'water' ? 2.4 : !onRoad(t) ? 3.2 : c.brk && Math.abs(t.w) > 1 && sp > 260 ? 1.9 : hard ? 3 : 6.2;
    vl *= Math.exp(-g * dt);
  } else { // spinning: whole turns, so you come out pointing the way you went in
    const d = Math.min(dt, t.spin); t.h += t.spinDir * t.spinW * d; t.spin -= d; const f = Math.exp(-(t.wreck > 0 ? 2.2 : .9) * dt); vf *= f; vl *= f; t.w = 0;
    const nx = Math.cos(t.h), ny = Math.sin(t.h), vx = fx * vf - fy * vl, vy = fy * vf + fx * vl; t.vx = vx; t.vy = vy; vf = vx * nx + vy * ny; vl = -vx * ny + vy * nx;
    if (t.spin <= 0) { t.h = t.snap = Math.round(t.spinH / Q) * Q; if (!t.isPlayer || G.attract) t.h = t.spinH; t.spin = 0; }
  }
  if (t.spin <= 0 || !out) { const a = Math.cos(t.h), b = Math.sin(t.h); if (!out) { t.vx = a * vf - b * vl; t.vy = b * vf + a * vl; } }
  t.vf = vf; t.vl = vl; t.x += t.vx * dt; t.y += t.vy * dt;
  if (t.z > 0 || t.vz > 0) { t.z += t.vz * dt; t.vz -= 900 * dt; if (t.z <= 0) { t.z = 0; t.vz = 0; } }
  // where are we on the circuit?
  const L = locate(T, t.x, t.y, t.idx); t.idx = L.i; const d = loop(L.s - t.s); t.s = L.s; t.prog += d; t.lat = L.lat; t.dprog = lerp(t.dprog || 0, d / dt, .05);
  // barriers
  const lim = WALL - 34; if (Math.abs(t.lat) > lim) {
    const p = T.S[t.idx], sd = Math.sign(t.lat), nx = -p.ty * sd, ny = p.tx * sd, over = Math.abs(t.lat) - lim, vn = t.vx * nx + t.vy * ny; t.x -= nx * over; t.y -= ny * over; t.lat = sd * lim;
    if (vn > 0) { t.vx -= nx * vn * 1.4; t.vy -= ny * vn * 1.4; t.vx *= .985; t.vy *= .985; if (vn > 110) { sparks(t.x + nx * 34, t.y + ny * 34, vn > 300 ? 12 : 5); if (near(t)) Snd.thud(vn); if (t.isPlayer && vn > 260) G.shake = Math.max(G.shake, 5); } }
  }
}
const near = t => Math.abs(t.x - player.x) < 900 && Math.abs(t.y - player.y) < 900;
function spinOut(t, turns, dur, dir) { if (t.spin > 0) return; t.spinH = t.h; t.spin = dur; t.spinDir = dir || pick([-1, 1]); t.spinW = TAU * turns / dur; }
function wreck(t, by) {
  if (t.cage > 0 || t.safe > 0 || t.wreck > 0) { if (t.cage > 0) sparks(t.x, t.y, 10); return false; }
  t.spin = 0; spinOut(t, 2, 1.35); t.wreck = 1.9; t.safe = 3.4; t.boost = 0; t.vx *= .4; t.vy *= .4; t.vz = 260; t.z = 1;
  if (by && by.isPlayer && !t.isPlayer) { score(t.name === 'YELLOW' ? 1500 : 1000, t.x, t.y); if (t.name === 'YELLOW') { t.rage++; t.furyNext = 1; } }
  if (t.isPlayer) G.shake = 14; return true;
}
function explode(x, y, r, by) {
  if (near({ x, y })) Snd.boom(); G.shake = Math.max(G.shake, Math.hypot(x - player.x, y - player.y) < 500 ? 9 : 2);
  for (let i = 0; i < 26; i++) { const a = rnd(TAU), v = rnd(40, 330); parts.push({ k: 'fire', x, y, z: 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(20, 240), t: 0, m: rnd(.3, .75), s: rnd(8, 22) }); }
  for (let i = 0; i < 10; i++) parts.push({ k: 'smoke', x: x + rnd(-30, 30), y: y + rnd(-30, 30), z: 20, vx: rnd(-40, 40), vy: rnd(-40, 40), vz: rnd(40, 110), t: 0, m: rnd(.7, 1.4), s: rnd(12, 24) });
  parts.push({ k: 'ring', x, y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, m: .35, s: r }); sparks(x, y, 10);
  const c = T.gctx; c.globalAlpha = .5; c.fillStyle = '#15121a'; c.beginPath(); for (let i = 0; i < 14; i++) { const R = r * rnd(.35, .6), a = i / 14 * TAU; c.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R); } c.fill(); c.globalAlpha = 1;
  for (const t of trucks) if (Math.hypot(t.x - x, t.y - y) < r) wreck(t, by);
}
function sparks(x, y, n) { for (let i = 0; i < n; i++) { const a = rnd(TAU), v = rnd(60, 360); parts.push({ k: 'spark', x, y, z: 16, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(40, 240), t: 0, m: rnd(.2, .5), s: 4 }); } }
function fire(t, kind) {
  const fx = Math.cos(t.h), fy = Math.sin(t.h);
  if (kind === 'missile' && t.missiles > 0) { t.missiles--; const v = Math.max(0, t.vf) + 760; shots.push({ x: t.x + fx * 80, y: t.y + fy * 80, h: t.h, v, own: t, t: 0, idx: t.idx }); if (near(t)) Snd.missile(); return true; }
  if (kind === 'bomb' && t.bombs > 0) { t.bombs--; bombs.push({ x: t.x - fx * 92, y: t.y - fy * 92, own: t, t: 0, z: 20, vz: 90 }); if (near(t)) Snd.bomb(); return true; }
  return false;
}
function playerFire() {
  const p = player; if (p.spin > 0 || p.place || countdown > .6) return; const other = p.sel === 'missile' ? 'bomb' : 'missile';
  if (!p[p.sel + 's'] && p[other + 's']) p.sel = other;
  if (!fire(p, p.sel)) Snd.tone(120, .08, 'square', .08); else if (!p[p.sel + 's'] && p[other + 's']) p.sel = other;
}

// ---------- AI: chase a waypoint down the track, on a chosen lane ----------
// each lap a rival decides whether to line up for a given boost pad
function seeks(t, z) { const c = t.pads || (t.pads = {}), k = z.seed + ':' + t.lap; if (c[k] === undefined) c[k] = Math.random() < (t.rv && t.rv.boosts || 0); return c[k]; }
function think(t, dt) {
  const rv = t.rv || { skill: .85, aggro: 0, lane: 0, name: 'RED' }, sp = Math.hypot(t.vx, t.vy); let lane = rv.lane, brk = 0, thr = 1;
  const yellow = rv.name === 'YELLOW';
  // look for things on the road ahead
  let danger = null, dd = 1e9;
  for (const z of T.haz) { const d = loop(z.s - t.s); if (d < -40 || d > 520) continue;
    if (z.type === 'boost') { if (seeks(t, z) && d > 60 && Math.abs(z.lat - t.lat) < 60 + d * .35) lane = z.lat; }
    else if (d < dd) { if (t.ign[z.seed] === undefined || t.ign[z.seed].l !== t.lap) t.ign[z.seed] = { l: t.lap, v: Math.random() > rv.skill }; if (!t.ign[z.seed].v) { danger = z; dd = d; } } }
  for (const i of T.items) { const d = loop(i.s - t.s); if (i.t <= 0 && d > 80 && d < 420 && Math.abs(i.lat - t.lat) < 90 && t.missiles + t.bombs < 3) lane = i.lat; }
  // Yellow leans on whoever is alongside or just ahead
  if (rv.aggro > 0) for (const o of trucks) { if (o === t || o.wreck > 0 || o.cage > 0) continue; const d = loop(o.s - t.s), q = o.lat - t.lat; if (yellow && d > -50 && d < 170 && Math.abs(q) < 190) lane = o.lat + Math.sign(q) * 50; else if (!yellow && d > 40 && d < 230 && Math.abs(q) < 70) lane = o.lat + (o.lat > 0 ? -115 : 115); }
  if (danger && Math.abs(lane - danger.lat) < danger.r + 52) lane = danger.lat + (danger.lat > 20 ? -1 : danger.lat < -20 ? 1 : (t.lat >= danger.lat ? 1 : -1)) * (danger.r + 62);
  for (const b of bombs) { if (Math.random() > rv.skill) continue; const l = locate(T, b.x, b.y, t.idx, 30), d = loop(l.s - t.s); if (d > 0 && d < 420 && Math.abs(lane - l.lat) < 90) lane = l.lat + (l.lat > 0 ? -115 : 115); }
  t.lane += clamp(clamp(lane, -HW + 38, HW - 38) - t.lane, -330 * dt, 330 * dt);
  const look = 130 + sp * .34, w = at(T, t.s + look, t.lane), want = Math.atan2(w.y - t.y, w.x - t.x); let e = angDiff(want, t.h);
  const ahead = at(T, t.s + sp * .55).k; if (sp > 760 && ahead > .28) thr = .25; if (Math.abs(e) > .9 && sp > 330) { thr = 0; brk = 1; }
  let st = clamp(e * 3.4, -1, 1);
  // un-stick
  if (sp < 45 && countdown <= 0 && t.spin <= 0) t.stuck += dt; else t.stuck = Math.max(0, t.stuck - dt * 2); if (t.stuck > .9) { t.rev = .7; t.stuck = 0; }
  if (t.rev > 0) { t.rev -= dt; return { st: st, thr: 0, brk: 1 }; }
  // weapons
  t.fireCd -= dt; if (t.fireCd <= 0 && raceT > 6 && t.spin <= 0 && !t.isPlayer) {
    for (const o of trucks) { if (o === t || o.safe > 0) continue; const dx = o.x - t.x, dy = o.y - t.y, d = Math.hypot(dx, dy), a = Math.abs(angDiff(Math.atan2(dy, dx), t.h));
      if (t.missiles && d > 170 && d < 760 && a < .1 && Math.random() < .03 + rv.aggro * .1) { fire(t, 'missile'); t.fireCd = yellow ? rnd(5, 9) : rnd(9, 16); break; }
      if (t.bombs && d > 120 && d < 420 && a > 2.8 && Math.random() < .02) { fire(t, 'bomb'); t.fireCd = rnd(8, 15); break; } } }
  return { st, thr, brk };
}

function collide() {
  for (let i = 0; i < trucks.length; i++) for (let j = i + 1; j < trucks.length; j++) {
    const a = trucks[i], b = trucks[j]; if (Math.abs(a.x - b.x) > 140 || Math.abs(a.y - b.y) > 140) continue;
    for (const ka of [-30, 30]) for (const kb of [-30, 30]) {
      const ax = a.x + Math.cos(a.h) * ka, ay = a.y + Math.sin(a.h) * ka, bx = b.x + Math.cos(b.h) * kb, by = b.y + Math.sin(b.h) * kb, dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1; if (d >= 62) continue;
      const nx = dx / d, ny = dy / d, ov = 62 - d, ma = a.name === 'YELLOW' ? 1.4 : 1, mb = b.name === 'YELLOW' ? 1.4 : 1, m = ma + mb;
      a.x -= nx * ov * mb / m; a.y -= ny * ov * mb / m; b.x += nx * ov * ma / m; b.y += ny * ov * ma / m;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (rel >= 0) continue; const J = -rel * 1.5 / (1 / ma + 1 / mb); a.vx -= nx * J / ma; a.vy -= ny * J / ma; b.vx += nx * J / mb; b.vy += ny * J / mb;
      if (rel < -90) { sparks((ax + bx) / 2, (ay + by) / 2, 5); if (near(a)) Snd.thud(-rel); }
      // the roll cage turns a nudge into a wreck
      if (a.cage > 0 && b.cage <= 0 && rel < -40) wreck(b, a); else if (b.cage > 0 && a.cage <= 0 && rel < -40) wreck(a, b);
    }
  }
}

function touch(t, dt) {
  // surfaces
  const was = t.surf; t.surf = 'road';
  if (t.z < 5) for (const z of T.haz) {
    const dx = t.x - z.x, dy = t.y - z.y, d = Math.hypot(dx, dy); if (d > z.r + 24) continue;
    if (z.type === 'water') { t.surf = 'water'; if (was !== 'water' && near(t)) Snd.splash(); if (Math.hypot(t.vx, t.vy) > 90) for (let i = 0; i < 2; i++) parts.push({ k: 'drop', x: t.x + rnd(-30, 30), y: t.y + rnd(-30, 30), z: 4, vx: rnd(-90, 90), vy: rnd(-90, 90), vz: rnd(80, 210), t: 0, m: .45, s: 4 }); }
    else if (z.type === 'oil') { if (d < z.r + 8 && t.spin <= 0 && t.safe <= 0 && t.cage <= 0 && Math.hypot(t.vx, t.vy) > 160) { spinOut(t, 2, 1.05); t.safe = 2; if (near(t)) Snd.spin(); if (t.isPlayer) say('OIL SLICK!', '#b7a2ff', 1); } }
    else if (t.boost <= .5 && t.spin <= 0) { t.boost = 1.05; const a = Math.max(0, t.vf || 0); t.vx = Math.cos(t.h) * (a + 190); t.vy = Math.sin(t.h) * (a + 190); if (near(t)) Snd.boost(); if (t.isPlayer) score(50, t.x, t.y); }
  }
  // crates
  for (const i of T.items) if (i.t <= 0 && Math.hypot(t.x - i.x, t.y - i.y) < 68) {
    if (!t.isPlayer && i.type === 'cage') continue; i.t = t.isPlayer ? 9 : 5;
    if (i.type === 'cage') { t.cage = 9; t.wreck = 0; say('ROLL CAGE! RAM \'EM!'); } else { const k = i.type + 's', had = t.missiles + t.bombs; t[k] = Math.min(9, t[k] + (t.isPlayer ? 2 : 1)); if (!had) t.sel = i.type; }
    if (t.isPlayer && !G.attract) { Snd.pickup(); score(100, i.x, i.y); }
  }
  if (t.isPlayer && !G.attract && !t.place) for (let k = letters.length - 1; k >= 0; k--) { const l = letters[k]; if (Math.hypot(t.x - l.x, t.y - l.y) < 70) {
    letters.splice(k, 1); G.letters[l.i] = true; score(500, l.x, l.y); Snd.letter(); let all = true; for (let i = 0; i < BONUS_WORD.length; i++) if (!G.letters[i]) all = false;
    if (all) { G.letters = []; G.rig = Math.min(3, G.rig + 1); score(10000); t.cage = 12; Snd.word(); say(BONUS_WORD + '! RIG UPGRADED', '#7dff8a', 3); } else say(l.ch + '!', '#ffd84a', .8);
    G.letterWait = 2.5; } }
}

function update(dt) {
  G.t += dt; if (G.msg && (G.msg.t -= dt) <= 0) G.msg = null; G.shake *= Math.exp(-7 * dt);
  for (const i of T.items) if (i.t > 0) i.t -= dt;
  if (countdown > 0) { const a = Math.ceil(countdown); countdown -= dt; const b = Math.ceil(countdown); if (a !== b && b > 0 && b < 4) Snd.beep(false); if (countdown <= .6 && !G.go) { G.go = true; Snd.beep(true); } } else G.go = false;
  const held = countdown > .6; if (!held) raceT += dt;
  if (G.letterWait > 0 && (G.letterWait -= dt) <= 0) { spawnLetter(); }
  for (const t of trucks) {
    for (const k of ['wreck', 'safe', 'boost', 'cage', 'fury']) if (t[k] > 0) t[k] = Math.max(0, t[k] - dt);
    let c;
    if (held) c = { st: 0, thr: 0, brk: 0 };
    else if (t.isPlayer && !G.attract && !t.place) c = { st: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), thr: keys.up ? 1 : 0, brk: keys.down ? 1 : 0, assist: true };
    else c = think(t, dt);
    drive(t, c, dt); touch(t, dt);
    // Yellow's payback: wreck him, or leave him behind, and he comes back absurdly fast
    if (t.name === 'YELLOW' && !G.attract) { t.furyCd -= dt; const far = player.prog - t.prog > 1500 && t.furyCd <= 0 && !player.place;
      if (t.wreck <= 0 && t.spin <= 0 && (t.furyNext || far)) { t.fury = t.furyNext ? 3.5 + Math.min(4, t.rage) * 1.2 : 3; t.furyNext = 0; t.furyCd = 16; Snd.siren(); say('YELLOW IS FURIOUS!', '#ffd84a', 1.4); } }
    // laps
    const lap = Math.floor(t.prog / T.L); if (lap > t.lap && !t.place) { const lt = raceT - t.lapStart; if (!t.best || lt < t.best) t.best = lt; t.lapStart = raceT; t.lap = lap;
      if (lap >= LAPS && !G.attract) { t.place = ++finished; t.time = raceT; if (t.isPlayer) playerDone(); } else if (t.isPlayer && !G.attract) { say(lap === LAPS - 1 ? 'FINAL LAP!' : 'LAP ' + (lap + 1), '#fff', 1.3); Snd.letter(); } }
    effects(t, dt);
  }
  collide();
  for (let i = shots.length - 1; i >= 0; i--) { const m = shots[i]; m.t += dt;
    let best = null, bd = 700; for (const o of trucks) { if (o === m.own || o.safe > 0) continue; const d = Math.hypot(o.x - m.x, o.y - m.y), a = Math.abs(angDiff(Math.atan2(o.y - m.y, o.x - m.x), m.h)); if (d < bd && a < .5) { bd = d; best = o; } }
    if (best) m.h += clamp(angDiff(Math.atan2(best.y - m.y, best.x - m.x), m.h), -1.5 * dt, 1.5 * dt);
    m.x += Math.cos(m.h) * m.v * dt; m.y += Math.sin(m.h) * m.v * dt; const l = locate(T, m.x, m.y, m.idx); m.idx = l.i; parts.push({ k: 'smoke', x: m.x - Math.cos(m.h) * 26, y: m.y - Math.sin(m.h) * 26, z: 26, vx: rnd(-14, 14), vy: rnd(-14, 14), vz: 10, t: 0, m: .4, s: 8 });
    const hit = trucks.find(o => o !== m.own && o.z < 40 && Math.hypot(o.x - m.x, o.y - m.y) < 62);
    if (hit || Math.abs(l.lat) > WALL - 6 || m.t > 1.7) { explode(m.x, m.y, 85, m.own); shots.splice(i, 1); } }
  for (let i = bombs.length - 1; i >= 0; i--) { const b = bombs[i]; b.t += dt; if (b.z > 0 || b.vz > 0) { b.z += b.vz * dt; b.vz -= 700 * dt; if (b.z <= 0) { b.z = 0; b.vz = 0; } }
    if (trucks.some(o => (o !== b.own || b.t > 1.2) && o.safe <= 0 && o.z < 10 && Math.hypot(o.x - b.x, o.y - b.y) < 64)) { bombs.splice(i, 1); explode(b.x, b.y, 110, b.own); } else if (b.t > 14) { bombs.splice(i, 1); parts.push({ k: 'smoke', x: b.x, y: b.y, z: 8, vx: 0, vy: 0, vz: 40, t: 0, m: .6, s: 14 }); } }
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; if (p.t >= p.m) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.k !== 'smoke' && p.k !== 'ring') { p.vz -= 520 * dt; if (p.z < 0) { p.z = 0; p.vz *= -.4; } } }
  if (parts.length > 700) parts.splice(0, parts.length - 700);
  for (let i = pops.length - 1; i >= 0; i--) if ((pops[i].t += dt) > .9) pops.splice(i, 1);
  const p = player, look = .42, tx = p.x + p.vx * look, ty = (p.y + p.vy * look) * KY; cam.x += (tx - cam.x) * Math.min(1, dt * 5); cam.y += (ty - cam.y) * Math.min(1, dt * 5);
  if (p.place) G.doneT = (G.doneT || 0) + dt; if (G.mode === 'race' && p.place && G.doneT > 1.8) { G.mode = 'results'; G.modeT = 0; }
  if (G.attract && raceT > 75) startRace((G.demo = (G.demo || 0) + 1), true);
  const run = !G.attract && G.mode !== 'results' && !G.paused; Snd.engine(Math.abs(p.vf || 0), p.thr, run, p.skid);
}
function playerDone() {
  const p = player, bonus = [5000, 3000, 1000, 0][p.place - 1]; G.score += bonus; G.bonus = bonus; G.doneT = 0; G.over = false; Snd.music = false; Snd.fanfare(p.place < 4);
  if (p.place === 4) { G.continues--; if (G.continues < 0) G.over = true; } say(p.place === 1 ? 'WINNER!' : 'FINISH!', p.place < 4 ? '#7dff8a' : '#ff8a7a', 2);
  if (G.score > G.hi) { G.hi = G.score; try { localStorage.setItem('semitruckin.hi', G.hi); } catch (e) {} }
}
function effects(t, dt) {
  const sp = Math.hypot(t.vx, t.vy), fx = Math.cos(t.h), fy = Math.sin(t.h), slide = Math.abs(t.vl || 0); const sk = t.z <= 0 && onRoad(t) && (slide > 150 || (t.brk && t.vf > 160) || (t.spin > 0 && sp > 120)); t.skid = sk ? clamp(slide / 320 + .35, 0, 1) : 0;
  const rear = [[-46, 21], [-46, -21]].map(([a, b]) => [t.x + fx * a - fy * b, t.y + fy * a + fx * b]);
  if (sk && t.pr) { const c = T.gctx; c.strokeStyle = 'rgba(16,14,22,.34)'; c.lineWidth = 11; for (let i = 0; i < 2; i++) { c.beginPath(); c.moveTo(...t.pr[i]); c.lineTo(...rear[i]); c.stroke(); } if (Math.random() < .5) parts.push({ k: 'dust', c: '#d9d9e2', x: rear[0][0], y: rear[0][1], z: 3, vx: rnd(-20, 20), vy: rnd(-20, 20), vz: 130, t: 0, m: .45, s: rnd(8, 14) }); }
  t.pr = sk ? rear : null;
  if (!onRoad(t) && sp > 120 && t.z <= 0 && Math.random() < .6) parts.push({ k: 'dust', c: T.theme.specks[Math.random() * 3 | 0], x: rear[0][0], y: rear[0][1], z: 2, vx: rnd(-30, 30), vy: rnd(-30, 30), vz: 150, t: 0, m: .4, s: rnd(8, 14) });
  if ((t.boost > 0 || t.fury > 0) && t.spin <= 0) for (const q of rear) parts.push({ k: 'fire', x: q[0], y: q[1], z: 14, vx: -fx * 90 + rnd(-30, 30), vy: -fy * 90 + rnd(-30, 30), vz: 90, t: 0, m: .28, s: rnd(7, 14) });
  if (t.wreck > 0 && Math.random() < .5) parts.push({ k: 'smoke', x: t.x + rnd(-20, 20), y: t.y + rnd(-20, 20), z: 45 + t.z, vx: rnd(-20, 20), vy: rnd(-20, 20), vz: 90, t: 0, m: .8, s: rnd(10, 18) });
}

// ===================================================================
// RENDERING
// ===================================================================
const order = () => [...trucks].sort((a, b) => (a.place || 9) - (b.place || 9) || b.prog - a.prog);
function drawTruck(t, ox, oy) {
  const col = getDirectionIndex(t.h * 180 / Math.PI), [ax, ay] = ANCHOR[col], x = Math.round(t.x + ox - ax), y = Math.round(t.y * KY + oy - ay - t.z * .8);
  if (x < -200 || x > VW + 40 || y < -200 || y > VH + 40) return;
  if (t.safe > 0 && t.wreck <= 0 && t.spin <= 0 && (G.t * 14 | 0) & 1) return; // blink while protected
  if (t.z > 2) { ctx.fillStyle = 'rgba(10,10,20,.35)'; ctx.beginPath(); ctx.ellipse(t.x + ox, t.y * KY + oy, 52, 22, 0, 0, TAU); ctx.fill(); }
  const braking = t.brk && sp2(t) > 900, lit = braking || t.boost > 0 || (t.thr && t.vf > 5 && t.vf < 200); let img = sheet, row;
  if (t.isPlayer) row = t.wreck > 0 ? 3 : lit ? 2 : Math.abs(t.w) > .9 ? 1 : 0;
  else if (t.wreck > 0 || lit) { img = rivalRows; row = (t.rv.row - 4) * 2 + (t.wreck > 0 ? 1 : 0); } else row = t.rv.row;
  ctx.drawImage(img, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, x, y, SPRITE_W, SPRITE_H);
  if (t.cage > 0 && (t.cage > 2 || (G.t * 10 | 0) & 1)) { // flashing overlay and orbiting stars
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .25 + .3 * Math.sin(G.t * 22); ctx.drawImage(img, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, x, y, SPRITE_W, SPRITE_H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 6; i++) { const a = G.t * 5 + i * TAU / 6, sx = Math.round(t.x + ox + Math.cos(a) * 70), sy = Math.round(t.y * KY + oy - 26 + Math.sin(a) * 30); ctx.fillStyle = i & 1 ? '#fff' : '#ffd84a'; ctx.fillRect(sx - 2, sy - 6, 4, 12); ctx.fillRect(sx - 6, sy - 2, 12, 4); }
  }
}
const sp2 = t => t.vx * t.vx + t.vy * t.vy;
function drawWall(w, ox, oy) {
  const th = T.theme, H = 17, [ax, ay, bx, by, cx, cy, dx, dy] = w.q.map((v, i) => Math.round(v + (i & 1 ? oy : ox)));
  const poly = (col, ...p) => { ctx.fillStyle = col; ctx.beginPath(); for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.fill(); };
  poly(INK, ax, ay + 3, bx, by + 3, bx, by - H, ax, ay - H);
  poly(th.wall[w.c], ax, ay, bx, by, bx, by - H, ax, ay - H); if (w.sh) poly('rgba(20,16,40,.22)', ax, ay, bx, by, bx, by - H, ax, ay - H);
  poly(INK, ax, ay - H, bx, by - H, cx, cy - H - 2, dx, dy - H - 2); poly(th.top[w.c], ax, ay - H, bx, by - H, cx, cy - H, dx, dy - H);
}
function drawWorld() {
  const sh = G.shake > .4 ? G.shake : 0, cx = Math.round(clamp(cam.x, T.minX + VW / 2, T.maxX - VW / 2) + rnd(-sh, sh)), cy = Math.round(clamp(cam.y, T.minY * KY + PLAY_H / 2, T.maxY * KY - PLAY_H / 2) + rnd(-sh, sh));
  const ox = VW / 2 - cx, oy = PLAY_H / 2 - cy, vis = (x, y, m) => x + ox > -m && x + ox < VW + m && y + oy > -m && y + oy < PLAY_H + m;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(T.ground, Math.round(T.minX + ox), Math.round(T.minY * KY + oy), T.ground.width * 2, T.ground.height * 2);
  // boost pads: animated chevrons painted in ground space
  for (const z of T.haz) if (z.type === 'boost' && vis(z.x, z.y * KY, 160)) {
    ctx.setTransform(1, 0, 0, KY, z.x + ox, z.y * KY + oy); ctx.rotate(z.h); ctx.fillStyle = INK; ctx.fillRect(-76, -54, 152, 108); ctx.fillStyle = '#23306a'; ctx.fillRect(-71, -49, 142, 98);
    for (let i = 0; i < 4; i++) { const on = ((G.t * 9 | 0) - i + 40) % 4; ctx.fillStyle = on === 0 ? '#fff6b0' : on === 3 ? '#ffc72e' : '#e8692a'; const x = -66 + i * 33; ctx.beginPath(); ctx.moveTo(x, -42); ctx.lineTo(x + 14, -42); ctx.lineTo(x + 34, 0); ctx.lineTo(x + 14, 42); ctx.lineTo(x, 42); ctx.lineTo(x + 20, 0); ctx.fill(); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  const shadow = (x, y, w, h) => { ctx.fillStyle = 'rgba(10,10,20,.32)'; ctx.beginPath(); ctx.ellipse(x + ox, y * KY + oy, w, h, 0, 0, TAU); ctx.fill(); };
  // everything with height, back to front
  const L = [];
  for (const w of T.walls) if (vis(w.x0, w.y0, 60)) L.push([w.y, 0, w]);
  for (const p of T.props) if (p.x + ox > -130 && p.x + ox < VW + 130 && p.y * KY + oy > -20 && p.y * KY + oy < PLAY_H + 130) L.push([p.y, 1, p]);
  for (const i of T.items) if (i.t <= 0 && vis(i.x, i.y * KY, 60)) L.push([i.y, 2, i]);
  for (const l of letters) if (vis(l.x, l.y * KY, 60)) L.push([l.y, 3, l]);
  for (const b of bombs) L.push([b.y, 4, b]); for (const m of shots) L.push([m.y, 5, m]); for (const t of trucks) L.push([t.y, 6, t]);
  L.sort((a, b) => a[0] - b[0]);
  for (const [, k, o] of L) {
    if (k === 0) drawWall(o, ox, oy);
    else if (k === 1) { shadow(o.x + 10, o.y, o.img.width * .36, o.img.width * .13); ctx.drawImage(o.img, Math.round(o.x + ox - o.img.width / 2), Math.round(o.y * KY + oy - o.img.height + 8)); }
    else if (k === 2 || k === 3) { const im = k === 2 ? SPR['i_' + o.type] : SPR.letter[o.ch], b = Math.sin(G.t * 4 + o.x) * 5; shadow(o.x, o.y, 22, 9); ctx.drawImage(im, Math.round(o.x + ox - im.width / 2), Math.round(o.y * KY + oy - im.height - 8 + b)); }
    else if (k === 4) { shadow(o.x, o.y, 15, 7); ctx.drawImage(SPR.bomb, Math.round(o.x + ox - 18), Math.round(o.y * KY + oy - 34 - o.z)); if ((G.t * 8 | 0) & 1) { ctx.fillStyle = '#ff5040'; ctx.fillRect(Math.round(o.x + ox - 8), Math.round(o.y * KY + oy - 16 - o.z), 6, 6); } }
    else if (k === 5) { shadow(o.x, o.y, 16, 6); ctx.save(); ctx.translate(o.x + ox, o.y * KY + oy - 26); ctx.rotate(Math.atan2(Math.sin(o.h) * KY, Math.cos(o.h)) + Math.PI / 2); ctx.drawImage(SPR.hMissile, -17, -20); ctx.restore(); }
    else drawTruck(o, ox, oy);
  }
  for (const p of parts) {
    const x = p.x + ox, y = p.y * KY + oy - p.z, f = p.t / p.m; if (x < -50 || x > VW + 50 || y < -50 || y > PLAY_H + 50) continue;
    if (p.k === 'ring') { ctx.globalAlpha = 1 - f; ctx.strokeStyle = '#fff3c0'; ctx.lineWidth = 8 * (1 - f) + 1; ctx.beginPath(); ctx.ellipse(x, y, p.s * 1.5 * f + 10, (p.s * 1.5 * f + 10) * KY, 0, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; continue; }
    let s = p.s, c; if (p.k === 'fire') { c = f < .2 ? '#fffbe0' : f < .45 ? '#ffd23e' : f < .7 ? '#f2702a' : '#8a2c24'; s *= 1 - f * .5; } else if (p.k === 'smoke') { c = f < .4 ? '#8d8d98' : '#6c6c78'; s *= .7 + f; ctx.globalAlpha = .75 * (1 - f); } else if (p.k === 'dust') { c = p.c; s *= .6 + f; ctx.globalAlpha = .6 * (1 - f); } else if (p.k === 'spark') c = f < .5 ? '#fff3a0' : '#ff9a30'; else c = '#b4dcff';
    s = Math.max(2, Math.round(s / 2) * 2); ctx.fillStyle = c; const X = Math.round(x - s / 2), Y = Math.round(y - s / 2); if (s > 6) { ctx.fillRect(X + 2, Y, s - 4, s); ctx.fillRect(X, Y + 2, s, s - 4); } else ctx.fillRect(X, Y, s, s); ctx.globalAlpha = 1;
  }
  for (const p of pops) text(p.s, p.x + ox, p.y * KY + oy - 80 - p.t * 46, 3, '#ffe27a', 'c');
  if (T.def.theme === 'snow') { ctx.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { const x = ((i * 197 + Math.sin(G.t + i) * 24 - cx * .9) % VW + VW) % VW, y = ((i * 131 + G.t * (70 + i % 5 * 18) - cy * .9) % PLAY_H + PLAY_H) % PLAY_H; ctx.fillRect(x | 0, y | 0, 3 + i % 2, 3 + i % 2); } }
}

const ORD = ['1ST', '2ND', '3RD', '4TH'], fmt = t => t ? Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0') : '-:--.--', pad = (n, w) => String(Math.floor(n)).padStart(w, '0');
function panel(x, y, w, h, fill = '#1d1b2a', edge = '#4a4766') { ctx.fillStyle = edge; ctx.fillRect(x, y, w, h); ctx.fillStyle = INK; ctx.fillRect(x + 3, y + 3, w - 6, h - 6); ctx.fillStyle = fill; ctx.fillRect(x + 5, y + 5, w - 10, h - 10); }
function drawHUD() {
  const y = PLAY_H, p = player, pos = order().indexOf(p); ctx.fillStyle = INK; ctx.fillRect(0, y, VW, HUD_H); ctx.fillStyle = '#e8433a'; ctx.fillRect(0, y, VW, 3); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, y + 3, VW, 2);
  const lab = '#9a97b8', Y = y + 12, H = 74;
  panel(8, Y, 118, H); text('LAP', 22, Y + 11, 2, lab); text(clamp(p.lap + 1, 1, LAPS) + '/' + LAPS, 22, Y + 32, 4);
  panel(132, Y, 118, H); text('POS', 146, Y + 11, 2, lab); text(ORD[pos], 146, Y + 32, 4, ['#ffd84a', '#dfe6f2', '#e79a5a', '#ff7a6a'][pos]);
  panel(256, Y, 190, H); text('SCORE', 270, Y + 11, 2, lab); text(pad(G.score, 6), 270, Y + 32, 4);
  // speedometer
  panel(452, Y, 196, H); const mph = Math.abs(p.vf || 0) * .14, f = clamp(mph / 140, 0, 1); text('MPH', 466, Y + 11, 2, lab); text(pad(mph, 3), 514, Y + 8, 3); for (let i = 0; i < 16; i++) { const h = 10 + i * 1.5 | 0; ctx.fillStyle = i / 16 < f ? (i < 9 ? '#5fd06a' : i < 13 ? '#ffd84a' : '#ff5a48') : '#37344d'; ctx.fillRect(466 + i * 10.5 | 0, Y + 65 - h, 8, h); }
  // weapons
  panel(654, Y, 236, H); const slot = (x, k, im, n, on) => { if (on) { ctx.fillStyle = '#ffd84a'; ctx.fillRect(x - 3, Y + 8, 74, 58); ctx.fillStyle = '#2d2a44'; ctx.fillRect(x, Y + 11, 68, 52); } ctx.globalAlpha = n ? 1 : .35; ctx.drawImage(im, x + 3, Y + 17); text(k === 'cage' ? n : 'X' + n, x + 66, Y + 32, 2, '#fff', 'r'); ctx.globalAlpha = 1; };
  slot(664, 'missile', SPR.hMissile, p.missiles, p.sel === 'missile'); slot(738, 'bomb', SPR.hBomb, p.bombs, p.sel === 'bomb'); slot(812, 'cage', SPR.hCage, Math.ceil(p.cage), false);
  // bonus word
  panel(896, Y, 376, H); const n = BONUS_WORD.length, tw = Math.min(43, 352 / n); for (let i = 0; i < n; i++) { const x = 908 + i * tw, on = G.letters[i]; ctx.fillStyle = on ? '#ffd84a' : '#37344d'; ctx.fillRect(x, Y + 13, tw - 5, 48); ctx.fillStyle = on ? '#e8433a' : '#24213a'; ctx.fillRect(x + 3, Y + 16, tw - 11, 42); text(BONUS_WORD[i], x + (tw - 5) / 2 + 1, Y + 24, 4, on ? '#fff' : '#5a5676', 'c', on ? INK : ''); }
  // minimap
  const k = Math.min(150 / (T.maxX - T.minX - 1500), 92 / ((T.maxY - T.minY - 1700) * KY)), mx = VW - 180, my = 14; ctx.fillStyle = 'rgba(16,14,26,.72)'; ctx.fillRect(mx, my, 168, 112); ctx.save(); ctx.translate(mx + 84, my + 56); const gx = (T.minX + T.maxX) / 2, gy = (T.minY + T.maxY) / 2;
  ctx.beginPath(); for (let i = 0; i < T.N; i += 4) ctx.lineTo((T.S[i].x - gx) * k, (T.S[i].y - gy) * KY * k); ctx.closePath(); ctx.lineJoin = 'round'; ctx.strokeStyle = '#f4f0e6'; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = '#4d4b5e'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#ffd84a'; for (const l of letters) ctx.fillRect((l.x - gx) * k - 2, (l.y - gy) * KY * k - 2, 5, 5);
  for (const t of [...trucks].reverse()) { const c = t.isPlayer ? '#ff4a3e' : { BLUE: '#4a94ff', YELLOW: '#ffd020', GREEN: '#48d058' }[t.name], r = t.isPlayer ? 5 : 4; ctx.fillStyle = INK; ctx.fillRect((t.x - gx) * k - r - 1 | 0, (t.y - gy) * KY * k - r - 1 | 0, r * 2 + 2, r * 2 + 2); ctx.fillStyle = c; ctx.fillRect((t.x - gx) * k - r | 0, (t.y - gy) * KY * k - r | 0, r * 2, r * 2); } ctx.restore();
  text(fmt(raceT), 16, 16, 3); if (p.best) text('BEST ' + fmt(p.best), 16, 46, 2, '#bfe6ff'); if (Snd.muted) text('MUTED', 16, 70, 2, '#ff9a8a');
  if (!p.place && p.dprog < -70 && p.spin <= 0 && (G.t * 4 | 0) & 1) text('WRONG WAY', VW / 2, 190, 7, '#ff5a48', 'c');
  if (countdown > 0) { if (countdown > .6) { const c = Math.min(3, Math.ceil(countdown - .6)); text(T.def.name, VW / 2, 96, 5, '#fff', 'c'); for (let i = 0; i < 3; i++) { ctx.fillStyle = INK; ctx.fillRect(VW / 2 - 102 + i * 70, 158, 64, 64); ctx.fillStyle = 3 - c >= i ? '#ff4a3e' : '#4a2030'; ctx.fillRect(VW / 2 - 96 + i * 70, 164, 52, 52); } } else text('GO!', VW / 2, 130, 12, '#7dff8a', 'c'); }
  else if (G.msg) text(G.msg.s, VW / 2, 120, G.msg.s.length > 14 ? 5 : 7, G.msg.color, 'c');
}
function dim(a) { ctx.fillStyle = 'rgba(12,10,22,' + a + ')'; ctx.fillRect(0, 0, VW, VH); }
function drawTitle() {
  dim(.42); const cx = VW / 2;
  for (let i = 9; i > 0; i--) ctx.drawImage(textImg("SEMI TRUCKIN'", 13, i > 7 ? INK : '#7a1a1c', ''), cx - 501 + i * 1.2, 128 + i * 1.6);
  ctx.drawImage(textImg("SEMI TRUCKIN'", 13, '#ffd84a', ''), cx - 503, 126); ctx.save(); ctx.beginPath(); ctx.rect(0, 126, VW, 46); ctx.clip(); ctx.drawImage(textImg("SEMI TRUCKIN'", 13, '#fff6cf', ''), cx - 503, 126); ctx.restore();
  text('4 RIGS. 3 TRACKS. NO BRAKES WORTH MENTIONING.', cx, 252, 3, '#fff', 'c');
  [[0, 0], [4, 1], [5, 2], [6, 3]].forEach(([row, i]) => { const d = (G.t * 2.2 | 0) % 8; ctx.drawImage(sheet, d * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, cx - 396 + i * 208, 296, SPRITE_W, SPRITE_H); });
  if ((G.t * 2 | 0) & 1) text(isTouch ? 'TAP TO START' : 'PRESS ENTER OR SPACE', cx, 436, 5, '#7dff8a', 'c');
  if (!isTouch) { text('ARROWS / WASD  DRIVE      SPACE  FIRE      X  SWITCH WEAPON', cx, 516, 2, '#e6e3f5', 'c'); text('H  HORN      M  MUTE      P  PAUSE', cx, 544, 2, '#e6e3f5', 'c'); }
  text('SPELL ' + BONUS_WORD + ' TO UPGRADE YOUR RIG. FINISH TOP 3 TO ADVANCE.', cx, 590, 2, '#ffe27a', 'c'); text('HI ' + pad(G.hi, 6), cx, 640, 3, '#fff', 'c'); text('TINY MANA STUDIOS', cx, 682, 2, '#b8b4d4', 'c');
}
function drawResults() {
  dim(.6); const cx = VW / 2, o = order(), p = player; panel(cx - 360, 70, 720, 500); text(p.place < 4 ? ORD[p.place - 1] + ' PLACE' : G.over ? 'GAME OVER' : 'RAN OUT OF ROAD', cx, 102, 6, p.place < 4 ? '#ffd84a' : '#ff7a6a', 'c');
  o.forEach((t, i) => { const y = 168 + i * 74; if (t === p) { ctx.fillStyle = '#34304e'; ctx.fillRect(cx - 340, y, 680, 70); } text(ORD[i], cx - 320, y + 24, 3, '#fff'); ctx.drawImage(sheet, 7 * SPRITE_W, (t.isPlayer ? 0 : t.rv.row) * SPRITE_H, SPRITE_W, SPRITE_H, cx - 236, y - 2, 112, 72); text(t.isPlayer ? 'YOU' : t.name, cx - 106, y + 24, 3); text(t.time ? fmt(t.time) : 'STILL ROLLING', cx + 320, y + 24, 3, '#bfe6ff', 'r'); });
  text('PLACE BONUS ' + G.bonus + '    BEST LAP ' + fmt(p.best), cx, 482, 2, '#cfcbe8', 'c'); text('SCORE ' + pad(G.score, 6), cx, 512, 4, '#fff', 'c');
  const s = p.place < 4 ? 'NEXT: ' + TRACKS[(G.stage + 1) % TRACKS.length].name : G.over ? 'BACK TO THE TRUCK STOP' : 'CONTINUE? ' + (G.continues + 1) + ' LEFT'; text(s, cx, 592, 3, '#fff', 'c'); if ((G.t * 2 | 0) & 1) text(isTouch ? 'TAP' : 'PRESS ENTER', cx, 640, 4, '#7dff8a', 'c');
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); drawWorld();
  if (G.mode === 'title') { ctx.fillStyle = INK; ctx.fillRect(0, PLAY_H, VW, HUD_H); drawTitle(); return; }
  drawHUD(); if (G.mode === 'results') drawResults(); if (G.paused) { dim(.6); text('PAUSED', VW / 2, 270, 10, '#fff', 'c'); text(isTouch ? 'TAP TO RESUME' : 'P TO RESUME    R TO RESTART    Q TO QUIT', VW / 2, 380, 3, '#ffe27a', 'c'); }
}

// ===================================================================
// INPUT AND MAIN LOOP
// ===================================================================
const isTouch = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches; if (isTouch) document.body.classList.add('touch');
const MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
function newGame() { G.score = 0; G.stage = 0; G.continues = 3; G.letters = []; G.rig = 0; startRace(0); }
function toTitle() { G.mode = 'title'; G.paused = false; startRace(0, true); Snd.music = false; }
function confirmKey() {
  Snd.init(); if (G.paused) { setPause(false); return; }
  if (G.mode === 'title') newGame();
  else if (G.mode === 'results' && G.modeT > .4) { if (player.place < 4) { G.stage++; startRace(G.stage); } else if (G.over) toTitle(); else startRace(G.stage); }
}
function setPause(v) { if (G.mode !== 'race') return; G.paused = v; Snd.music = !v && !player.place; if (v) Snd.engine(0, 0, false, 0); }
addEventListener('keydown', e => {
  const k = MAP[e.code]; if (k || e.code === 'Space' || e.code === 'Enter') e.preventDefault(); if (e.metaKey || e.ctrlKey || e.altKey) return; if (k) keys[k] = true; if (e.repeat) return; Snd.init();
  if (e.code === 'Enter' || (e.code === 'Space' && (G.mode !== 'race' || G.paused))) return confirmKey();
  if (e.code === 'Space') playerFire(); else if (e.code === 'KeyX' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') player.sel = player.sel === 'missile' ? 'bomb' : 'missile';
  else if (e.code === 'KeyH') Snd.horn(); else if (e.code === 'KeyM') Snd.mute(); else if (e.code === 'KeyP' || e.code === 'Escape') setPause(!G.paused); else if (G.paused && e.code === 'KeyR') { G.paused = false; startRace(G.stage); } else if (G.paused && e.code === 'KeyQ') toTitle();
});
addEventListener('keyup', e => { const k = MAP[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; setPause(true); });
cv.addEventListener('pointerdown', () => { Snd.init(); cv.focus({ preventScroll: true }); if (G.mode !== 'race' || G.paused) confirmKey(); });
for (const b of document.querySelectorAll('.pad button')) { const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); Snd.init(); b.setPointerCapture(e.pointerId); b.classList.add('on'); if (G.mode !== 'race' || G.paused) return confirmKey(); if (k === 'fire') playerFire(); else if (k === 'swap') player.sel = player.sel === 'missile' ? 'bomb' : 'missile'; else keys[k] = true; });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { b.classList.remove('on'); keys[k] = false; }); b.addEventListener('contextmenu', e => e.preventDefault()); }

let last = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame); if (G.manual) return; const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; if (G.paused) { G.t += 0; render(); return; }
  acc += dt; let n = 0; while (acc >= 1 / 60 && n++ < 6) { update(1 / 60); if (G.mode === 'results') G.modeT += 1 / 60; acc -= 1 / 60; } Snd.tick(); render();
}
const boot = new Image();
boot.onload = () => { sheet = boot; makeSprites(); buildRivalRows(boot); toTitle(); cv.focus({ preventScroll: true }); requestAnimationFrame(frame); };
boot.src = SHEET_SRC;
