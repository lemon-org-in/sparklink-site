// Sparklink's own board, effects and night city, drawn on a web canvas.
// Ported from the game: BoardRenderer, FxSystem, LiveScene, TownRenderer and the tablet and phone layouts.
(function () {
const LEVELS = {"2":["-","4x3","5","02c06abc1001","030000300003","-",4,""],"8":["-","4x4","9","2eac2d416fb81380","2033320230013030","-",15,""],"15":["-","5x6","21","402ac504053e9050500503ea900100","300320020023100030030323200100","-",21,""],"59":["-","6x8","27","680444502bbd3eae85690785102d0102af800005000003a8","120003302332103133300220202303023030000300000330","-",38,"10,8,0"],"93":["BOTH","6x7","27","44686856bad4398455042bbd2fae852d2f85012981","201333333313010030020320203223332023033102","1,14,40",43,"17,8,7"],"97":["BOTH","7x7","48","002ae840040505047afad2b9850502e838102d82c8003aab8","0023032003030002330012310003002033302303100033322","24,38,41",39,"25,4,8"]};
const PI = Math.PI, INK = '#3b2033', LIT = '#e8364f', WHITE = '#ffffff', GOLD = '#ffd23f';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const A = (c, a) => { const [r, g, b] = hex(c); return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a).toFixed(3) + ')'; };
const mix = (a, b, f) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * f).toString(16).padStart(2, '0')).join(''); };
const calmQuery = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener() {} };
const still = () => calmQuery.matches;
const font = (size, weight = 800) => weight + ' ' + size + 'px Outfit, system-ui, sans-serif';

// ---- Rules of the board: 1 up, 2 right, 4 down, 8 left ----
const DIRS = [1, 2, 4, 8], DX = { 1: 0, 2: 1, 4: 0, 8: -1 }, DY = { 1: -1, 2: 0, 4: 1, 8: 0 }, OPP = { 1: 4, 2: 8, 4: 1, 8: 2 };
const turn = (m, n) => { for (n = ((n % 4) + 4) % 4; n > 0; n--) m = ((m << 1) | (m >> 3)) & 15; return m; };
const deg = (m) => DIRS.filter((d) => m & d).length;
const digits = (s) => [...s].map((c) => parseInt(c, 16));

function level(n) {
  const [boss, size, src, conn, rot, warn, par, extra] = LEVELS[n], [w, h] = size.split('x').map(Number), base = digits(conn);
  const danger = new Set(warn === '-' ? [] : warn.split(',').map(Number)), [src2, limA, limB] = extra ? extra.split(',').map(Number) : [-1, 0, 0];
  return { n, boss: boss !== '-', w, h, base, rot: digits(rot), src: +src, src2, limits: [limA, limB], danger, par: +par };
}

class Game {
  constructor(pz, rules = {}, on = () => {}) {
    this.pz = pz; this.rules = rules; this.on = on; this.size = pz.base.length;
    this.rot = pz.rot.slice(); this.va = pz.rot.slice(); this.glow = new Float32Array(this.size);
    this.bulb = pz.base.map((m, k) => deg(m) === 1 && k !== pz.src && k !== pz.src2 && !pz.danger.has(k));
    this.total = this.bulb.filter(Boolean).length; this.sources = pz.src2 >= 0 ? [pz.src, pz.src2] : [pz.src];
    this.moves = 0; this.fuses = 3; this.won = false; this.dead = false; this.clash = null; this.blown = [false, false]; this.overAt = [null, null];
    this.leaks = new Map(); this.history = []; this.fixed = new Set(); this.ripples = []; this.flash = 0; this.t = 0;
    this.power(); this.openEnds(true);
    for (let k = 0; k < this.size; k++) this.glow[k] = this.on_[k] ? 1 : 0;
  }
  mask(k) { return turn(this.pz.base[k], this.rot[k]); }
  next(k, d) { const { w, h } = this.pz, x = k % w + DX[d], y = (k / w | 0) + DY[d]; return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x; }
  flow(from) {
    const dist = new Map([[from, 0]]), q = [from];
    for (const k of q) for (const d of DIRS) { if (!(this.mask(k) & d)) continue; const j = this.next(k, d); if (j < 0 || dist.has(j) || !(this.mask(j) & OPP[d])) continue; dist.set(j, dist.get(k) + 1); q.push(j); }
    return dist;
  }
  power() {
    const f = this.sources.map((s) => this.flow(s));
    this.joined = f.length === 2 && f[0].has(this.sources[1]);
    this.owner = new Array(this.size).fill(-1); this.dist = new Array(this.size).fill(0); this.on_ = new Array(this.size).fill(false);
    f.forEach((m, s) => m.forEach((d, k) => { this.owner[k] = s; this.dist[k] = d; this.on_[k] = !this.joined && !this.blown[s]; }));
    this.load = f.map((m) => this.joined ? 0 : [...m.keys()].filter((k) => this.bulb[k]).length);
    this.lit = this.bulb.filter((b, k) => b && this.on_[k]).length;
  }
  over(s) { const l = this.pz.limits[s]; return l > 0 && this.load[s] > l; }
  openEnds(first) {
    const now = new Map();
    for (let k = 0; k < this.size; k++) if (this.on_[k] && !this.pz.danger.has(k)) for (const d of DIRS) {
      if (!(this.mask(k) & d)) continue; const j = this.next(k, d);
      if (j < 0 || !(this.mask(j) & OPP[d])) { const key = k * 16 + d; now.set(key, this.leaks.get(key) || { born: first ? -Infinity : this.t, burnt: false, spark: 0 }); }
    }
    this.leaks = now;
  }
  solved() { return this.lit === this.total && !this.joined && this.leaks.size === 0 && !this.sources.some((s, i) => this.over(i)); }
  tap(k, by = 1) {
    if (this.won || this.dead || !this.pz.base[k] || this.fixed.has(k)) return false;
    this.rot[k] += by; this.moves++; this.history.push([k, by]); this.ripples.push({ k, life: 1 }); this.change(); return true;
  }
  undo() { const h = this.history.pop(); if (h) { this.rot[h[0]] -= h[1]; this.change(); } }
  hint(k) { this.rot[k] += this.steps(k); this.fixed.add(k); this.on('hint', k); this.change(); }
  steps(k) { for (let i = 0; i < 4; i++) if (turn(this.pz.base[k], this.rot[k] + i) === this.pz.base[k]) return i; return 0; }
  change() {
    const was = this.on_; this.power(); this.openEnds(false);
    const fresh = []; for (let k = 0; k < this.size; k++) if (this.bulb[k] && this.on_[k] && !was[k]) fresh.push(k);
    if (fresh.length) this.on('lit', fresh);
    if (this.joined && !this.clash) { this.clash = { at: this.t, path: this.joinPath(), banged: false }; this.dead = true; }
    const hit = [...this.pz.danger].find((k) => this.on_[k]);
    if (hit !== undefined && !this.dead) { this.dead = true; this.on('danger', hit); this.boomAt = this.t + 900; this.boomK = hit; }
    this.sources.forEach((s, i) => { this.overAt[i] = this.over(i) && !this.blown[i] ? this.overAt[i] ?? this.t : null; });
    if (!this.dead && this.solved()) { this.won = true; this.flash = 1; this.on('won'); }
    this.on('change');
  }
  joinPath() {
    const from = this.flow(this.sources[0]); let k = this.sources[1]; const path = [k];
    while (from.get(k) > 0) { k = DIRS.filter((d) => this.mask(k) & d).map((d) => [this.next(k, d), d]).find(([j, d]) => j >= 0 && from.get(j) === from.get(k) - 1 && this.mask(j) & OPP[d])[0]; path.unshift(k); }
    return path;
  }
  burned() { return !!this.clash && this.t - this.clash.at >= 960; }
  left(s) { return this.overAt[s] === null || !this.rules.overloadMs ? -1 : Math.max(0, this.rules.overloadMs - (this.t - this.overAt[s])); }
  heat(s) { if (this.joined || this.blown[s] || !this.over(s)) return -1; const l = this.left(s); return l < 0 ? 0.3 : clamp(1 - l / this.rules.overloadMs); }
  step(dt) {
    this.t += dt; const kk = Math.min(1, dt / 16), sparking = this.clash && !this.burned();
    for (let k = 0; k < this.size; k++) {
      const d = this.rot[k] - this.va[k]; this.va[k] = Math.abs(d) < 0.002 ? this.rot[k] : this.va[k] + d * 0.32 * kk;
      const lit = sparking ? this.owner[k] >= 0 : this.on_[k] && !(this.dead && this.t > (this.boomAt || Infinity));
      this.glow[k] += ((lit ? 1 : 0) - this.glow[k]) * 0.16 * kk;
    }
    this.flash *= Math.pow(0.95, dt / 16);
    this.ripples = this.ripples.filter((r) => (r.life -= 0.06 * kk) > 0);
    if (this.rules.fuses && !this.won && !this.dead) for (const [key, l] of this.leaks) if (!l.burnt && this.t - l.born > 1500 && l.born > -Infinity) { l.burnt = true; this.fuses--; this.on('fuse', key); }
    this.sources.forEach((s, i) => { if (this.left(i) === 0 && !this.blown[i]) { this.blown[i] = true; this.fuses--; this.overAt[i] = null; this.power(); this.openEnds(false); this.on('blown', s); } });
    if (this.boomAt && this.t >= this.boomAt && !this.boomed) { this.boomed = true; this.on('boom', this.boomK); }
    if (this.clash && !this.clash.banged && this.t - this.clash.at >= 790) { this.clash.banged = true; this.on('bang'); }
  }
  // Turns that solve the board without ever joining the sources or reaching a warning bulb.
  plan() {
    const sim = new Game({ ...this.pz, rot: this.rot }), out = [];
    const order = () => { const s = new Game({ ...this.pz, rot: new Array(this.size).fill(0) }); return s.dist; }, far = order();
    const bad = () => sim.joined || [...sim.pz.danger].some((d) => sim.on_[d]);
    for (let guard = 0; guard < 400; guard++) {
      const todo = [...sim.rot.keys()].filter((k) => sim.pz.base[k] && !sim.pz.danger.has(k) && sim.steps(k) > 0).sort((a, b) => far[a] - far[b]);
      if (!todo.length) break;
      const ok = todo.find((k) => { const keep = sim.rot[k], n = sim.steps(k); const by = n === 3 ? -1 : 1; let safe = true; for (let i = 0; i < (by < 0 ? 1 : n) && safe; i++) { sim.rot[k] += by; sim.power(); safe = !bad(); } sim.rot[k] = keep; sim.power(); return safe; }) ?? todo[0];
      const n = sim.steps(ok); if (n === 3) { out.push([ok, -1]); sim.rot[ok]--; } else for (let i = n; i > 0; i--) { out.push([ok, 1]); sim.rot[ok]++; } sim.power();
    }
    return out;
  }
}

// ---- Particles ----
class Fx {
  constructor() { this.p = []; this.rings = []; this.shakeAt = -1e9; this.flashAt = -1e9; this.amp = 0; this.big = false; this.calm = false; }
  burst(x, y, n, cols, v, d = 1) { if (still()) n = Math.ceil(n / 3); else if (this.calm) { n = Math.ceil(n * 0.45); v *= 0.5; } for (let i = 0; i < n; i++) { const a = Math.random() * 2 * PI, s = (0.6 + Math.random()) * v * d; this.p.push({ k: 0, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, dec: 0.018 + Math.random() * 0.02, s: (1.5 + Math.random() * 2.5) * d, c: cols[i % cols.length], g: 0.03 * d }); } }
  smoke(x, y, n, s = 4, d = 1) { for (let i = 0; i < n; i++) this.p.push({ k: 1, x: x + (Math.random() - 0.5) * 8 * d, y, vx: (Math.random() - 0.5) * 0.5 * d, vy: (-0.35 - Math.random() * 0.5) * d, life: 1, dec: 0.007 + Math.random() * 0.006, s: s * (0.7 + Math.random() * 0.6) * d, c: '#4a4448', g: -0.003 * d, d }); }
  rain(n, w, h, cols, d = 1) { if (still()) return; for (let i = 0; i < n; i++) this.p.push({ k: 2, x: Math.random() * w, y: -20 * d - Math.random() * h * 0.4, vx: (Math.random() - 0.5) * 1.2 * d, vy: (1.5 + Math.random() * 2.5) * d, life: 1, dec: 0.004 + Math.random() * 0.003, s: (2 + Math.random() * 3) * d, c: cols[i % cols.length], g: 0.02 * d, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.2 }); }
  ring(x, y, max, c) { this.rings.push({ x, y, max, c, life: 1 }); }
  shake(t, big) { if (!still() && !this.calm) { this.shakeAt = t; this.big = big; } }
  flash(t, a) { if (!this.calm) { this.flashAt = t; this.amp = still() ? a * 0.4 : a; } }
  step(dt, h) {
    const kk = Math.min(2, dt / 16);
    this.p = this.p.filter((p) => { p.life -= p.dec * kk; if (p.life <= 0 || p.y > h + 40) return false; p.x += p.vx * kk; p.y += p.vy * kk; p.vy += p.g * kk; if (p.k === 0) { p.vx *= 0.97; p.vy *= 0.97; } else if (p.k === 1) p.s += 0.14 * kk * p.d; else p.r += p.vr * kk; return true; });
    this.rings = this.rings.filter((r) => (r.life -= 0.022 * kk) > 0);
  }
  offset(t) {
    const q = (t - this.shakeAt) / (this.big ? 700 : 300); if (q < 0 || q >= 1) return [0, 0];
    const K = this.big ? [[0, 0, 0], [0.1, -11, 6], [0.2, 10, -7], [0.35, -8, -4], [0.5, 6, 5], [0.7, -3, 2], [0.85, 2, -1], [1, 0, 0]] : [[0, 0, 0], [0.2, -4, 2], [0.4, 4, -2], [0.6, -3, -1], [0.8, 2, 1], [1, 0, 0]];
    let i = 0; while (K[i + 1][0] <= q) i++; const f = (q - K[i][0]) / (K[i + 1][0] - K[i][0]); return [1, 2].map((j) => K[i][j] + (K[i + 1][j] - K[i][j]) * f);
  }
  draw(c, t, w, h) {
    for (const p of this.p) { c.globalAlpha = p.k === 1 ? clamp(p.life) * 0.24 : clamp(p.life * 1.4); c.fillStyle = p.c; if (p.k === 2) { c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillRect(-p.s, -p.s / 2, p.s * 2, p.s); c.restore(); } else dot(c, p.x, p.y, p.s); }
    for (const r of this.rings) { c.globalAlpha = r.life * 0.8; c.strokeStyle = r.c; c.lineWidth = 3 * r.life + 1; circle(c, r.x, r.y, r.max * (1 - r.life)); }
    c.globalAlpha = 1; const q = (t - this.flashAt) / 750; if (q >= 0 && q < 1) { c.fillStyle = A(WHITE, this.amp * (1 - q) * (1 - q)); c.fillRect(0, 0, w, h); }
  }
}
const dot = (c, x, y, r) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 2 * PI); c.fill(); };
const circle = (c, x, y, r) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 2 * PI); c.stroke(); };
const glowAt = (c, x, y, r, stops) => { const g = c.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([p, col]) => g.addColorStop(p, col)); c.fillStyle = g; dot(c, x, y, r); };
const box = (c, x, y, w, h, r, fill, edge, lw = 1) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)) : c.rect(x, y, w, h); if (fill) { c.fillStyle = fill; c.fill(); } if (edge) { c.strokeStyle = edge; c.lineWidth = lw; c.stroke(); } };
const text = (c, s, x, y, size, color, align = 'left', weight = 800, space = 0) => { c.font = font(size, weight); c.textAlign = align; c.fillStyle = color; if ('letterSpacing' in c) c.letterSpacing = space + 'px'; c.fillText(s, x, y); if ('letterSpacing' in c) c.letterSpacing = '0px'; };
const P = {
  hand: 'M9 11V4.5a1.5 1.5 0 0 1 3 0V10l5.2 1.1a2.2 2.2 0 0 1 1.7 2.5l-.6 4.2A3.8 3.8 0 0 1 14.5 21H12a4 4 0 0 1-3.2-1.6L5.3 14.7a1.5 1.5 0 0 1 2.3-1.9z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z', undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3', restart: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  fuse: 'M2 12h3M19 12h3M5 8h2.5v8H5zM16.5 8H19v8h-2.5zM7.5 9h9v6h-9zM7.5 12c2-2.5 3-2.5 4.5 0s2.5 2.5 4.5 0', clock: 'M10 2h4M12 22a8 8 0 1 0 0-16a8 8 0 1 0 0 16zM12 14V10',
  back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', sound: 'M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12', info: 'M12 21a9 9 0 1 0 0-18a9 9 0 1 0 0 18zM12 11v6M12 7.5v.01',
  grid: 'M6 4h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM15 4h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM6 13h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM15 13h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z',
  Bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', Star: 'M12 2.8l2.8 5.9 6.4.8-4.7 4.5 1.2 6.4L12 17.3l-5.7 3.1 1.2-6.4-4.7-4.5 6.4-.8z', Bulb: 'M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM9 19h6v1.5a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 20.5z',
  Heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.18L12 21.35z',
  HeartL: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09L10.3 9 13.2 12.2 10.8 15.6z', HeartR: 'M12 5.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.18L12 21.35 10.8 15.6 13.2 12.2 10.3 9z',
}, paths = {};
const path = (n) => paths[n] || (paths[n] = new Path2D(P[n]));
const icon = (c, n, x, y, size, color, lw = 2) => { c.save(); c.translate(x, y); c.scale(size / 24, size / 24); c.translate(-12, -12); if (n[0] < 'a') { c.fillStyle = color; c.fill(path(n)); } else { c.strokeStyle = color; c.lineWidth = lw; c.lineCap = c.lineJoin = 'round'; c.stroke(path(n)); } c.restore(); };

// ---- The board, as BoardRenderer draws it ----
const CORNER = { 3: 0, 6: 1, 12: 2, 9: 3 };
function shape(c, x, y, size, m, angle, node, width, color, joint = true) {
  const h = size / 2; c.save(); c.translate(x, y); c.rotate(angle * PI / 180); c.beginPath(); c.lineCap = c.lineJoin = 'round';
  if (m in CORNER && !node) { c.rotate(CORNER[m] * PI / 2); c.arc(h, -h, h, PI, PI / 2, true); }
  else { if (m & 1) { c.moveTo(0, 0); c.lineTo(0, -h); } if (m & 2) { c.moveTo(0, 0); c.lineTo(h, 0); } if (m & 4) { c.moveTo(0, 0); c.lineTo(0, h); } if (m & 8) { c.moveTo(0, 0); c.lineTo(-h, 0); } }
  c.strokeStyle = color; c.lineWidth = width; c.stroke(); if (joint && !node && deg(m) >= 3) { c.fillStyle = color; dot(c, 0, 0, width * 1.15); } c.restore();
}
function wireColor(ink, lit, g, wave) { const a = hex(ink), b = hex(lit), w = Math.max(0, wave); const v = a.map((x, i) => { let q = x + (b[i] - x) * g; q += (255 - q) * w; return clamp(q, 0, 255) | 0; }); return 'rgba(' + v.join(',') + ',' + (0.3 + 0.7 * g).toFixed(3) + ')'; }
const diamond = (c, r, d) => { const e = r - d; c.beginPath(); c.moveTo(d, -e); c.lineTo(e, -d); c.quadraticCurveTo(r, 0, e, d); c.lineTo(d, e); c.quadraticCurveTo(0, r, -d, e); c.lineTo(-e, d); c.quadraticCurveTo(-r, 0, -e, -d); c.lineTo(-d, -e); c.quadraticCurveTo(0, -r, d, -e); c.closePath(); };
const orbit = (c, s) => { if (s) diamond(c, 33, 5); else { c.beginPath(); c.arc(0, 0, 25, 0, 2 * PI); } }, ball = (c, s) => { if (s) diamond(c, 20, 3); else { c.beginPath(); c.arc(0, 0, 15.5, 0, 2 * PI); } };
const hot = (h) => h < 0.5 ? mix('#d9421e', '#ff8a2b', h * 2) : mix('#ff8a2b', '#fff0c2', h * 2 - 1);
function drawBoard(c, g, l, look) {
  const { ink, lit, boss } = look, size = l.cell, calm = still(), t = g.t, lw = Math.max(2.2 * (l.d || 1), size * 0.062), pz = g.pz, burned = g.burned(), rules = pz.src2 >= 0 || pz.limits[0] > 0;
  for (let k = 0; k < g.size; k++) {
    if (!pz.base[k]) continue; const x = l.cx(k), y = l.cy(k), m = pz.base[k], s = g.sources.indexOf(k), v = Math.min(1, g.glow[k]), angle = g.va[k] * 90;
    const scorched = (burned && g.clash.path.includes(k)) || (g.owner[k] >= 0 && g.blown[g.owner[k]]);
    if (pz.danger.has(k)) { warning(c, g, k, x, y, size, lw, angle, look, calm); continue; }
    if (g.fixed.has(k)) { c.fillStyle = 'rgba(255,255,255,.28)'; dot(c, x, y, size * 0.42); }
    const wave = v > 0.05 && !calm ? 0.16 * Math.sin(t / 240 - g.dist[k] * 0.85) * v + g.flash * 0.5 : g.flash * 0.5 * v, col = wireColor(ink, lit, v, wave), w = lw * (1 + 0.2 * v), node = g.bulb[k] || s >= 0;
    if (scorched) { const sc = boss ? '#85707a' : '#2b2025'; shape(c, x, y, size, m, angle, node, size * 0.15, A(sc, 0.2 * (1 - v)), false); shape(c, x, y, size, m, angle, node, size * 0.084, mix(sc, lit, v)); }
    else { if (v > 0.02) { const blur = v * size * (0.2 + g.flash * 0.3); shape(c, x, y, size, m, angle, node, w + blur, A(lit, 0.16 * v)); shape(c, x, y, size, m, angle, node, w + blur * 0.45, A(lit, 0.26 * v)); } shape(c, x, y, size, m, angle, node, w, col); }
    if (g.bulb[k]) {
      const o = g.owner[k], dim = !g.dead && o >= 0 && g.over(o) && !g.blown[o] ? flicker(t, k, g.heat(o)) : 0;
      if (v > 0.02) glowAt(c, x, y, size * 0.5, [[0, A(lit, 0.42 * v * (1 - dim))], [1, A(lit, 0)]]);
      c.fillStyle = v > 0.02 ? A(lit, 0.25 + 0.75 * v) : 'rgba(255,255,255,.6)'; dot(c, x, y, size * 0.17); c.strokeStyle = col; c.lineWidth = lw; circle(c, x, y, size * 0.17);
      if (dim) { c.fillStyle = A(boss ? '#5a2230' : '#f7cfc5', dim * v); dot(c, x, y, size * 0.2); }
      if (v > 0.5) { c.fillStyle = A(WHITE, v); dot(c, x - size * 0.05, y - size * 0.05, size * 0.045); }
    }
    if (s >= 0) source(c, g, s, x, y, size, lw, look, burned, calm, rules);
  }
  c.lineWidth = 2; for (const r of g.ripples) { c.strokeStyle = A(WHITE, 0.7 * r.life); circle(c, l.cx(r.k), l.cy(r.k), size * (0.2 + 0.32 * (1 - r.life))); }
  if (g.clash) clash(c, g, l, calm); else if (g.rules.leaks && !g.won && !g.dead) leaks(c, g, l, lw, lit, calm);
}
function flicker(t, k, heat) { if (still()) return 0.4; const p = (t / (heat > 0.6 ? 1500 : 2400) + k * 7 % 5 * 0.2) % 1, X = [0, 0.3, 0.36, 0.42, 0.46, 0.52, 1], Y = [0, 0, 0.75, 0.2, 0.6, 0, 0]; let i = 1; while (p > X[i]) i++; return Y[i - 1] + (Y[i] - Y[i - 1]) * (p - X[i - 1]) / (X[i] - X[i - 1]); }
function source(c, g, s, x, y, size, lw, look, burned, calm, rules) {
  const { ink, lit, boss } = look, u = size / 100, t = g.t, blown = burned || g.blown[s], heat = g.heat(s), isHot = heat >= 0, left = g.left(s), counting = isHot && left >= 0;
  const since = Math.ceil(left / 1000) * 1000 - left, beat = counting && !calm && since < 260 ? 1 + 0.16 * Math.sin(PI * since / 260) : 1;
  const ring = blown ? (boss ? '#6b555d' : '#4a3a40') : isHot ? mix(boss ? '#ffb184' : '#7a2a1e', boss ? '#ffe9c4' : '#c2410c', heat) : ink;
  c.save(); c.translate(x, y); c.scale(u, u); c.lineCap = c.lineJoin = 'round';
  if (isHot) {
    const breath = calm ? 1 : 1 - 0.07 * Math.cos(t / 1600 * 2 * PI); glowAt(c, 0, 0, (46 + 18 * heat) * breath, [[0, 'rgba(255,192,77,.95)'], [0.5, 'rgba(255,122,26,.6)'], [1, 'rgba(255,90,26,0)']]);
    c.fillStyle = A(hot(heat), 0.33); orbit(c, s); c.fill(); c.lineWidth = 3;
    for (let i = 0; i < 3; i++) { const p = (t / 1800 + i / 3) % 1, a = calm ? 0.6 : p < 0.35 ? 0.85 * p / 0.35 : 0.85 * (1 - p) / 0.65, top = (i === 1 ? -39 : -35) + (calm ? 0 : 8 - 24 * p), q = 13 * (i - 1); c.strokeStyle = A(boss ? '#ff9a4d' : '#e8571e', a); c.beginPath(); c.moveTo(q, top); c.quadraticCurveTo(q - 4, top - 5, q, top - 9); c.quadraticCurveTo(q + 4, top - 13, q, top - 18); c.stroke(); }
  }
  if (!isHot && !blown && !calm && !g.dead) { const p = (t / 1500) % 1, grow = (0.22 + 0.2 * p) / 0.25; c.save(); c.scale(grow, grow); c.strokeStyle = A(lit, 0.6 * (1 - p)); c.lineWidth = lw * 0.8 / u / grow; orbit(c, s); c.stroke(); c.restore(); }
  c.strokeStyle = ring; c.lineWidth = lw * 0.7 / u; orbit(c, s); c.stroke(); c.fillStyle = blown ? (boss ? '#120a0d' : '#241a1e') : isHot ? hot(heat) : ink;
  c.save(); if (counting) { const k = (s ? 1.45 : 1.42) * beat; c.scale(k, k); } ball(c, s); c.fill(); if (blown) { c.lineWidth = 3; c.stroke(); } c.restore();
  if (!blown && !counting) { c.fillStyle = 'rgba(255,255,255,.7)'; dot(c, -4.5, -4.5, 4); }
  if (blown) for (let i = 0; i < 3; i++) { const p = (t / 2600 + i * 0.35) % 1, a = calm ? 0.3 : p < 0.25 ? 0.8 * p / 0.25 : 0.8 * (1 - p) / 0.75; c.fillStyle = A(boss ? '#d8c9ce' : '#5b4650', a); dot(c, [-4.5, 5.2, 0][i], -(21 + (calm ? 0 : 39 * p)), 7 * (calm ? 1 : 0.5 + 1.5 * p)); }
  if (counting) { const sz = 31 * beat; text(c, String(Math.ceil(left / 1000)), 0, sz * 0.35, sz, heat < 0.2 ? WHITE : INK, 'center'); }
  c.restore();
}
function zigzag(c, x, y, a, len, n, bend) { c.beginPath(); c.moveTo(x, y); for (let i = 0; i < n; i++) { a += (Math.random() - 0.5) * bend; x += Math.cos(a) * len; y += Math.sin(a) * len; c.lineTo(x, y); } }
function triangle(c, x, y, v, a, b, r) { c.beginPath(); const q = [[x, y - v], [x + v * a, y + v * b], [x - v * a, y + v * b]]; c.moveTo((q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2); q.forEach((p, i) => { const n = q[(i + 1) % 3]; c.arcTo(p[0], p[1], n[0], n[1], r); }); c.closePath(); }
function warning(c, g, k, x, y, size, lw, angle, look, calm) {
  const { ink, lit, boss } = look, on = g.on_[k], t = g.t, fl = on ? (calm ? 1 : 0.55 + 0.45 * Math.random()) : 0;
  shape(c, x, y, size, g.pz.base[k], angle, true, lw, on ? A(WHITE, 0.6 + 0.4 * fl) : A(ink, 0.5));
  if (!calm) { const p = (t / 900) % 1; c.strokeStyle = A(lit, 0.45 * (1 - p)); c.lineWidth = lw * 0.6; circle(c, x, y, size * (0.21 + 0.13 * p)); }
  c.lineCap = c.lineJoin = 'round';
  if (on) {
    for (const pass of [0, 1]) for (let b = 0; b < (calm ? 2 : 4); b++) { c.strokeStyle = pass ? WHITE : A(GOLD, 0.35); c.lineWidth = Math.max(1.2, lw * 0.45) * (pass ? 1 : 3); const a = Math.random() * 6.283; zigzag(c, x + Math.cos(a) * size * 0.2, y + Math.sin(a) * size * 0.2, a, size * 0.11, 3, 1.3); c.stroke(); }
    c.fillStyle = A(WHITE, fl); dot(c, x, y, size * 0.2); const u = size * 0.125; triangle(c, x, y, u, 0.98, 0.72, u * 0.2); c.fillStyle = lit; c.fill(); c.strokeStyle = WHITE; c.lineWidth = Math.max(1.4, u * 0.24); c.beginPath(); c.moveTo(x, y - u * 0.42); c.lineTo(x, y + u * 0.12); c.stroke(); c.fillStyle = WHITE; dot(c, x, y + u * 0.42, u * 0.13); return;
  }
  const at = (t + 400 + k * 1130) % 3300, sp = !calm && !g.dead && !g.won && at < 420 ? at / 420 : -1;
  if (sp >= 0) { const light = [1, 0.25, 1, 0.5, 0.9, 0.2][Math.min(5, sp * 6 | 0)], tw = (sp * 3 | 0) * 1.3 + 0.5; for (let b = 0; b < 3; b++) for (const pass of [0, 1]) { c.beginPath(); [0.2, 0.265, 0.3, 0.37].forEach((r, i) => { const a = b * 2.1 + tw + [0, 0.16, -0.1, 0.08][i]; c.lineTo(x + Math.cos(a) * size * r, y + Math.sin(a) * size * r); }); c.strokeStyle = pass ? A(boss ? WHITE : '#fff6c8', light) : A(boss ? GOLD : '#e88a00', 0.75 * light); c.lineWidth = Math.max(1, lw * 0.32) * (pass ? 1 : 2.6); c.stroke(); } }
  c.fillStyle = INK; dot(c, x, y, size * 0.23); const v = size * 0.16; triangle(c, x, y, v, 1.04, 0.78, v * 0.22); c.fillStyle = GOLD; c.fill(); c.strokeStyle = INK; c.lineWidth = Math.max(1.6, v * 0.2); c.beginPath(); c.moveTo(x, y - v * 0.38); c.lineTo(x, y + v * 0.16); c.stroke(); c.fillStyle = INK; dot(c, x, y + v * 0.48, Math.max(1, v * 0.12));
}
function leaks(c, g, l, lw, lit, calm) {
  const size = l.cell; c.lineCap = c.lineJoin = 'round';
  for (const [key, k] of g.leaks) {
    const d = key & 15, cell = key >> 4, x = l.cx(cell) + DX[d] / 2 * size, y = l.cy(cell) + DY[d] / 2 * size, fresh = k.born > -Infinity, age = g.t - k.born, power = !fresh ? 0.35 : k.burnt ? 1 : g.rules.fuses ? 0.45 + 0.55 * Math.min(1, age / 1500) : 0.6, len = size * 0.12 * (0.6 + power);
    for (const pass of [0, 1]) { c.lineWidth = Math.max(1.2, lw * 0.45) * (pass ? 1 : 3); c.strokeStyle = pass ? A(WHITE, 0.45 + 0.55 * power) : A(lit, 0.3 * power); for (let b = 0; b < (calm ? 2 : 3); b++) { zigzag(c, x, y, Math.atan2(DY[d], DX[d]) + (Math.random() - 0.5) * 1.9, len, 3, 1.2); c.stroke(); } }
    if (g.rules.fuses && fresh && !k.burnt) { c.strokeStyle = lit; c.lineWidth = Math.max(2, lw * 0.6); c.beginPath(); c.arc(x, y, size * 0.2, -PI / 2, -PI / 2 + 2 * PI * clamp(age / 1500)); c.stroke(); }
    c.fillStyle = WHITE; dot(c, x, y, lw * (0.6 + 0.6 * power));
  }
}
function route(g, l) {
  const p = g.clash.path, out = [[l.cx(p[0]), l.cy(p[0])]], line = (a, b) => { for (let i = 1; i <= 10; i++) out.push([a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10]); };
  p.forEach((k, i) => { const me = [l.cx(k), l.cy(k)], edge = (j) => [(me[0] + l.cx(p[j])) / 2, (me[1] + l.cy(p[j])) / 2]; if (i === 0) line(me, edge(1)); else if (i === p.length - 1) line(edge(i - 1), me); else { const e = edge(i - 1), o = edge(i + 1); if (g.mask(k) in CORNER) { const z = [e[0] + o[0] - me[0], e[1] + o[1] - me[1]]; for (let q = 1; q <= 14; q++) { const a = q * PI / 28; out.push([0, 1].map((n) => z[n] + (e[n] - z[n]) * Math.cos(a) + (o[n] - z[n]) * Math.sin(a))); } } else { line(e, me); line(me, o); } } });
  return out;
}
function starPath(c, x, y, n, outer, inner, tw) { c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * PI / n + tw, r = i % 2 ? inner : i % 4 ? outer * 0.72 : outer; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); }
const SPARK = [[0, 'rgba(255,246,220,1)'], [0.35, 'rgba(255,194,74,.75)'], [1, 'rgba(255,122,43,0)']];
function clash(c, g, l, calm) {
  const age = g.t - g.clash.at; if (calm || age >= 960 || age < 170) return; const r = route(g, l), u = l.cell / 100, mid = r.length >> 1; c.lineCap = c.lineJoin = 'round';
  if (age < 790) { const p = Math.pow((age - 170) / 620, 1.5), n = Math.max(1, Math.round(mid * p)); for (const end of [0, 1]) { const at = (i) => r[end ? r.length - 1 - i : i]; for (const [col, w] of [['rgba(255,176,58,.5)', 22], ['#fff3d0', 9]]) { c.beginPath(); for (let i = 0; i <= n; i++) c.lineTo(...at(i)); c.strokeStyle = col; c.lineWidth = w * u; c.stroke(); } const q = at(n); glowAt(c, q[0], q[1], 38 * u, SPARK); starPath(c, q[0], q[1], 6, 21 * u, 7 * u, end + p * 9); c.fillStyle = WHITE; c.fill(); c.strokeStyle = '#ff8a2b'; c.lineWidth = 3 * u; c.stroke(); } }
  else { const q = r[mid]; glowAt(c, q[0], q[1], 150 * u, SPARK); for (const [s, col] of [[1, '#ff8a2b'], [0.7, WHITE]]) { starPath(c, q[0], q[1], 9, 92 * u * s, 26 * u * s, 0.3); c.fillStyle = col; c.fill(); } }
}

// On show: mostly in view, and not touched in the last ten seconds. Things change by themselves only then.
function watch(el) { let seen = !window.IntersectionObserver, quiet = 0; const io = window.IntersectionObserver ? new IntersectionObserver((e) => { const x = e[e.length - 1]; seen = x.intersectionRatio >= 0.6 || x.intersectionRect.height >= (x.rootBounds ? x.rootBounds.height : 1e9) * 0.6; }, { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] }) : null, touch = () => { quiet = performance.now() + 10000; }; io && io.observe(el); el.addEventListener('pointerdown', touch, { passive: true }); return { get on() { return seen && performance.now() > quiet; }, stop() { io && io.disconnect(); el.removeEventListener('pointerdown', touch); } }; }
// A board with its effects at a place on a canvas.
class Play {
  constructor(pz, rules, look, calm) { this.fx = new Fx(); this.fx.calm = !!calm; this.look = look; this.l = { cell: 1, x0: 0, y0: 0, cx: (k) => this.l.x0 + (k % pz.w + 0.5) * this.l.cell, cy: (k) => this.l.y0 + ((k / pz.w | 0) + 0.5) * this.l.cell }; this.calm = calm; this.g = new Game(pz, rules, (e, a) => this.event(e, a)); this.ready = true; this.tasks = []; this.w = this.h = 300; }
  event(e, a) {
    if (!this.ready) return; const { fx, l, look: { lit, ink }, g } = this, s = l.cell, d = s / 72, t = g.t, tip = (key) => [l.cx(key >> 4) + DX[key & 15] * s / 2, l.cy(key >> 4) + DY[key & 15] * s / 2], max = this.calm ? s * 0.9 : 1e9, ring = (x, y, r, c) => fx.ring(x, y, Math.min(r, max), c);
    if (e === 'lit') a.forEach((k) => { fx.burst(l.cx(k), l.cy(k), 14, [lit, WHITE], 2.6, d); ring(l.cx(k), l.cy(k), s * 0.9, lit); });
    else if (e === 'hint') fx.burst(l.cx(a), l.cy(a), 12, [WHITE, lit], 2, d);
    else if (e === 'danger') { fx.burst(l.cx(a), l.cy(a), 26, [WHITE, lit, GOLD, '#333333'], 3.6, d); fx.smoke(l.cx(a), l.cy(a), 4, 5, d); ring(l.cx(a), l.cy(a), s * 2, GOLD); fx.flash(t, 0.4); fx.shake(t, false); let j = 0; g.bulb.forEach((b, k) => { if (b) this.tasks.push([t + 100 + j++ * 90, () => { fx.burst(l.cx(k), l.cy(k), 12, [WHITE, lit, '#3a3a3a'], 3, d); fx.smoke(l.cx(k), l.cy(k), 3, 4, d); }]); }); }
    else if (e === 'boom') { fx.flash(t, 0.95); fx.shake(t, true); fx.burst(l.cx(a), l.cy(a), 70, [WHITE, lit, '#2b2b2b', '#ffd27a'], 7.5, d); ring(l.cx(a), l.cy(a), this.w * 0.8, WHITE); ring(l.cx(a), l.cy(a), this.w * 0.5, lit); }
    else if (e === 'fuse' || e === 'blown') { const [x, y] = e === 'fuse' ? tip(a) : [l.cx(a), l.cy(a)]; fx.burst(x, y, 24, [WHITE, lit, '#ffd27a', '#3a3a3a'], 3.4, d); fx.smoke(x, y, 5, 5, d); ring(x, y, s * 1.5, WHITE); fx.flash(t, 0.3); fx.shake(t, false); this.fuseAt = t; }
    else if (e === 'bang') { const r = route(g, l), q = r[r.length >> 1]; fx.burst(q[0], q[1], 30, [WHITE, lit, '#ffd27a', '#3a3a3a'], 4, d); ring(q[0], q[1], s * 2, WHITE); g.sources.forEach((k) => fx.smoke(l.cx(k), l.cy(k), 4, 5, d)); fx.flash(t, 0.4); fx.shake(t, false); }
    else if (e === 'won') { const k = g.pz.src; ring(l.cx(k), l.cy(k), this.w * 0.8, WHITE); ring(l.cx(k), l.cy(k), this.w * 0.55, lit); g.bulb.forEach((b, j) => b && fx.burst(l.cx(j), l.cy(j), 18, [lit, WHITE, ink], 3.4, d)); if (!this.calm) fx.rain(70, this.w, this.h, [lit, WHITE, ink], d); }
    if (this.listen) this.listen(e);
  }
  place(cell, x0, y0) { Object.assign(this.l, { cell, x0, y0 }); }
  step(dt) {
    const { g, fx, l, look } = this; g.step(dt); fx.step(dt, this.h); this.tasks = this.tasks.filter(([at, f]) => at > g.t || (f(), false));
    if (g.rules.leaks && !g.won && !g.dead && !still()) for (const [key, k] of g.leaks) if (g.t > k.spark) { k.spark = g.t + 140 + Math.random() * 180; const d = key & 15; fx.burst(l.cx(key >> 4) + DX[d] * l.cell / 2, l.cy(key >> 4) + DY[d] * l.cell / 2, 2, [WHITE, look.lit, '#ffe9a8'], 1.6, l.cell / 72); }
  }
  draw(c) { const [x, y] = this.fx.offset(this.g.t); c.save(); c.translate(x, y); drawBoard(c, this.g, this.l, this.look); c.restore(); }
  hand(c, x, y, at, s) { const a = at < -350 ? (at + 650) / 300 : at > 200 ? 1 - (at - 200) / 250 : 1, off = Math.min(16, at < 0 ? Math.max(0, -at / 350) * 16 : at < 200 ? at / 50 : 4 + (at - 200) / 250 * 12), z = s * (at > -40 && at < 120 ? 0.9 : 1); c.save(); c.globalAlpha = clamp(a); c.translate(x + off, y + off); c.scale(z, z); c.translate(-10.5, -3); c.fillStyle = WHITE; c.fill(path('hand')); c.strokeStyle = INK; c.lineWidth = 1.3; c.lineJoin = 'round'; c.stroke(path('hand')); c.restore(); }
}
const DAY = { ink: INK, lit: LIT, boss: false }, BOSS = { ink: '#c09098', lit: LIT, boss: true };

// ---- Canvas on the page: sharp on every screen, and resting while it is out of sight ----
function mount(canvas, paint) {
  let raf = 0, last = 0, seen = true, alive = true, cost = 0; const ctx = canvas.getContext('2d');
  const draw = (dt) => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; const r = Math.min(3, (window.devicePixelRatio || 1) * (w < 300 ? 1.5 : 1), Math.sqrt(2.6e6 / (w * h))); if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); } ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, h); paint(ctx, w, h, dt); };
  const loop = (now) => { raf = 0; if (!alive) return; if (last && now - last < Math.min(50, cost * 5)) { wake(); return; } const dt = last ? clamp(now - last, 0, 100) : 16, t0 = performance.now(); last = now; draw(dt); cost += (performance.now() - t0 - cost) * 0.1; wake(); };
  const wake = () => { if (alive && !raf && seen && api.playing && !still()) raf = requestAnimationFrame(loop); };
  const api = { playing: true, redraw: () => draw(0), play(on) { api.playing = on; last = 0; if (on) wake(); else draw(0); }, stop() { alive = false; calmQuery.removeEventListener && calmQuery.removeEventListener('change', onCalm); cancelAnimationFrame(raf); io && io.disconnect(); ro && ro.disconnect(); } };
  const onCalm = () => { last = 0; draw(0); wake(); }; if (calmQuery.addEventListener) calmQuery.addEventListener('change', onCalm);
  const io = window.IntersectionObserver ? new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; last = 0; wake(); }, { rootMargin: '80px' }) : null, ro = window.ResizeObserver ? new ResizeObserver(() => draw(0)) : null;
  io && io.observe(canvas); ro && ro.observe(canvas); draw(0); wake(); document.fonts && document.fonts.ready.then(() => alive && draw(0)); return api;
}

// ---- The 12 small boards of How to play ----
const D = { leaks: true, fuses: true }, S = (base, start, src, moves, len, rest, o = {}) => ({ base, start, src, moves, len, rest, rules: {}, ...o });
const SCENES = {
  tap: S('2a8', '258', 0, [[1100, 1]], 3000, 700), bulbs: S('0402b8', '0402d8', 3, [[1100, 4]], 3200, 2900), moves: S('2c0010', '230010', 4, [[1000, 1], [2300, 1]], 4300, 700),
  undo: S('2a8', '2a8', 0, [[1000, 1], [2700, 1, 'undo']], 4400, 700), hint: S('2a8', '258', 0, [[1200, 1, 'hint']], 3400, 700), lives: S('2a8', '2a8', 0, [], 4600, 2900),
  warning: S('2c8010', '238010', 4, [[1100, 1]], 4300, 900, { danger: 2, boss: 1, rules: D }), fuse: S('2c0010', '230010', 4, [[900, 1], [4100, 1]], 6000, 2000, { boss: 1, rules: D }),
  timer: S('2e8010', '1e4010', 4, [[1600, 0], [4300, 2]], 6500, 3000, { boss: 1, timer: 5000 }), sources: S('65c101', '65c101', 0, [[1200, 1]], 4900, 900, { src2: 2 }),
  limits: S('0c82b8', '0382b8', 4, [[1200, 1], [4000, 1]], 5900, 2600, { limit: 2 }), overload: S('0c82b8', '0382b8', 4, [[1000, 1]], 8300, 3000, { limit: 2, boss: 1, rules: { overloadMs: 5000 } }),
};
function scenePlay(s, calm, night) {
  const base = digits(s.base), st = digits(s.start), rot = base.map((m, k) => [0, 1, 2, 3].find((i) => turn(m, i) === st[k]));
  return new Play({ w: 3, h: base.length / 3, base, rot, src: s.src, src2: s.src2 ?? -1, limits: [s.limit || 0, 0], danger: new Set(s.danger >= 0 ? [s.danger] : []) }, s.rules, (s.boss && !calm) || night ? BOSS : DAY, calm);
}
function scene(canvas, name, opt = {}) {
  const calm = !!opt.calm, turns = !!opt.turns; let s, play, next, t, back = 0;
  const begin = (n) => { s = SCENES[n]; play = scenePlay(s, calm, opt.night); next = 0; t = 0; };
  const step = (dt) => { t += dt; while (next < s.moves.length && s.moves[next][0] <= t) { const [, k, kind] = s.moves[next++]; if (kind) play.g[kind](k); else play.g.tap(k); } play.step(dt); };
  const pose = () => { play.ready = false; while (t < (turns && !still() ? 900 : s.rest)) step(16); play.g.flash = 0; play.ready = true; };
  const paint = (c, w, h, dt) => {
    const resting = calm || still() || (turns && (!api.playing || back > 0)), boss = (s.boss || opt.night) && !calm; if (back > 0 && dt && (back -= dt) <= 0) { back = 0; api.playing = false; api.busy = false; }
    if (!resting && dt && turns && t + dt >= s.len) { begin(api.name); pose(); back = 260; } else if (!resting && dt) { step(dt); if (t >= s.len) { const n = opt.onRound && opt.onRound(); begin(n || api.name); api.name = n || api.name; } }
    const g = play.g, top = calm ? 2 : 34, cell = calm ? Math.min((h - 10) / 2, w * 0.25) : Math.min(104, (h - top - 10) / 2, w * 0.27), x0 = (w - 3 * cell) / 2, y0 = top + (h - top - 6 - g.pz.h * cell) / 2; play.place(cell, x0, y0); play.w = w; play.h = h;
    if (!calm) { const b = c.createLinearGradient(0, 0, s.boss ? 0 : w, h); (boss ? [[0, '#3a0c18'], [1, '#1a050b']] : [[0, '#ffe3d0'], [0.5, '#ffc0a6'], [1, '#ff98a8']]).forEach((q) => b.addColorStop(...q)); c.fillStyle = b; c.fillRect(0, 0, w, h); }
    c.globalAlpha = 1; if (name_() === 'lives') hearts(c, w, h, calm ? h * 0.34 : 58); else { const a = turns && back > 0 ? 1 - back / 260 : resting ? 1 : clamp(Math.min(turns ? 1 : t / 220, (s.len - t) / 260)); c.save(); c.globalAlpha = a; if (a < 1) { const o = layer(w, h); play.draw(o); c.drawImage(o.canvas, 0, 0, w, h); } else play.draw(c); c.restore(); play.fx.draw(c, g.t, w, h); if (!calm) hud(c, w); }
    if (!resting) { const m = s.moves.find(([at]) => t > at - 650 && t < at + 450); if (m) play.hand(c, m[2] ? w - 34 : x0 + (m[1] % 3 + 0.5) * cell, m[2] ? 30 : y0 + ((m[1] / 3 | 0) + 0.5) * cell, t - m[0], 1.9); }
  };
  const name_ = () => api.name; let off; const layer = (w, h) => { off = off || document.createElement('canvas'); const r = 2; off.width = w * r; off.height = h * r; const o = off.getContext('2d'); o.setTransform(r, 0, 0, r, 0, 0); return o; };
  const hearts = (c, w, h, side) => { const since = t - 1100, back = t - 3400; for (let i = 0; i < 3; i++) { const x = w / 2 + (i - 1) * side * 1.25, y = h / 2 + (calm ? 0 : 10); if (i < 2 || since < 0 || back >= 0) icon(c, 'Heart', x, y, side * (i === 2 && back >= 0 && back < 400 ? 1 + 0.25 * Math.sin(PI * back / 400) : 1), LIT); else { const p = clamp(since / 1300), q = clamp(p / 0.54), f = p < 0.72 ? 1 : 1 - (p - 0.72) / 0.28; c.save(); c.translate(x, y); c.scale(side / 24, side / 24); c.translate(-12, -12); c.setLineDash([]); c.strokeStyle = '#b9979c'; c.lineWidth = 1.4; c.globalAlpha = q; c.stroke(path('Heart')); for (const z of [-1, 1]) { c.save(); c.globalAlpha = f; c.translate(12 + z * 2.6 * q, 12 + 5 * q * q); c.rotate(z * 0.3 * q); c.translate(-12, -12); c.fillStyle = LIT; c.fill(path(z < 0 ? 'HeartL' : 'HeartR')); c.restore(); } c.restore(); } } };
  const hud = (c, w) => {
    const g = play.g, n = api.name, pill = (x, y, a, b, f) => box(c, x, y, a, b, b / 2, f);
    if (n === 'moves') { pill(w - 116, 9, 104, 30, 'rgba(255,255,255,.72)'); text(c, 7 - g.moves + ' moves', w - 64, 30, 16, INK, 'center'); }
    if (n === 'undo' || n === 'hint') { const at = t - s.moves[s.moves.length - 1][0], r = 20 * (at >= 0 && at < 260 ? 1 - 0.14 * Math.sin(PI * at / 260) : 1); c.fillStyle = 'rgba(255,255,255,.85)'; dot(c, w - 34, 30, r); icon(c, n === 'undo' ? 'undo' : 'bulb', w - 34, 30, r * 1.2, '#7a1c2e', 2.2); }
    if (n === 'fuse' || n === 'overload') { pill(w - 92, 10, 80, 28, 'rgba(255,255,255,.08)'); for (let i = 0; i < 3; i++) { const age = g.t - (play.fuseAt ?? -1e9), z = i !== g.fuses || age >= 450 ? 1 : age < 150 ? 1 + age / 300 : 1.5 - (age - 150) / 600; icon(c, 'fuse', w - 75 + i * 23, 24, 20 * z, i < g.fuses ? '#ffb020' : 'rgba(255,255,255,.22)'); } }
    if (n === 'timer') { if (!g.won) play.clock = Math.max(0, Math.ceil((5000 - t) / 1000)); pill(w - 92, 10, 80, 30, 'rgba(255,255,255,.08)'); if (!g.won) box(c, w - 95, 7, 86, 36, 18, null, A('#ff5566', 0.3 + 0.25 * Math.sin(t / 160)), 2); icon(c, 'clock', w - 73, 25, 18, g.won ? '#ffd6bb' : '#ff5566'); text(c, '0:0' + (play.clock ?? 5), w - 58, 31, 17, WHITE); }
    if (n === 'limits') { const o = g.over(0); pill(w - 140, 8, 128, 32, 'rgba(255,255,255,.72)'); c.strokeStyle = INK; c.lineWidth = 2; circle(c, w - 122, 24, 7.5); c.fillStyle = INK; dot(c, w - 122, 24, 4.6); pill(w - 106, 20, 46, 8, o ? '#ff8a2b' : LIT); text(c, g.load[0] + '/2', w - 24, 30, 16, o ? '#c2410c' : INK, 'right'); }
  };
  begin(name); if (calm || turns || still()) pose(); let api = { name }; const m = mount(canvas, paint); if (calm || turns) m.play(false); api = Object.assign(m, { name, busy: false, start() { begin(api.name); back = 0; api.busy = true; api.play(true); }, rest() { begin(api.name); pose(); back = 0; api.busy = false; api.play(false); }, set(n) { api.name = n; begin(n); if (still()) pose(); api.redraw(); } }); api.redraw(); return api;
}

// ---- A level a visitor can play ----
function levelBoard(canvas, n, opt) {
  let play, pend = null, eat = -1, done = null, idle = 0, hand = 0;
  const make = (k) => { const pz = level(k); play = new Play(pz, { leaks: false }, opt.look()); play.fx.flash = () => {}; play.listen = (e) => { if (e === 'change' || e === 'won' || e === 'boom') opt.change(api.state()); }; api.n = k; idle = 0; };
  const fit = (w, h) => { const { w: a, h: b } = play.g.pz, cell = Math.min(w / 1.3 * 0.94 / a, h / 1.3 * 0.94 / b); play.place(cell, (w - a * cell) / 2, (h - b * cell) / 2); play.w = w; play.h = h; };
  const api = { state: () => { const g = play.g, p = g.pz.par; return { moves: g.moves, lit: g.lit, total: g.total, loose: g.leaks.size > 0, won: g.won, lost: !!g.boomed, stars: g.moves <= p ? 3 : g.moves <= p + Math.ceil(p / 2) + 1 ? 2 : 1 }; }, size: () => play.g.pz, load(k) { if (pend) clearTimeout(pend.id); pend = done = null; eat = -1; make(k); m.redraw(); opt.change(api.state()); },
    // One tap turns clockwise, two quick ones turn back. As in the game, the wait runs from lifting the finger to the next touch.
    press(k, at = performance.now()) { eat = -1; const q = done; done = null; if (!pend) { if (q && q.k === k && at - q.at <= 200 && !play.g.won) { eat = k; play.g.moves--; play.g.tap(k, -2); m.redraw(); } return; } // the page was busy and the single turn went first: make it a turn back
      const p = pend; clearTimeout(p.id); pend = null; idle = -1e9; if (p.k === k) { eat = k; play.g.tap(k, -1); } else play.g.tap(p.k); m.redraw(); },
    tap(k, at = performance.now()) { idle = -1e9; if (eat === k) { eat = -1; return; } if (pend) { api.press(k, at); const twice = eat === k; eat = -1; if (twice) return; } pend = { k, id: setTimeout(() => { pend = null; play.g.tap(k); done = { k, at }; m.redraw(); }, 200) }; }, look() { play.look = opt.look(); m.redraw(); } };
  make(n); const m = mount(canvas, (c, w, h, dt) => { fit(w, h); if (still() && !dt) for (let i = 0; i < 40; i++) play.g.step(16); else play.step(dt); play.draw(c); if (!still()) play.fx.draw(c, play.g.t, w, h); idle += dt; if (api.n === n && idle > 900 && !play.g.won) { const k = play.g.rot.findIndex((r, j) => play.g.pz.base[j] && play.g.steps(j)); hand = (idle - 900) % 2200; if (k >= 0 && hand < 1100) play.hand(c, play.l.cx(k), play.l.cy(k), hand - 650, 2.1); } });
  api.stop = m.stop; return api;
}

// ---- The night city, one town for each chapter ----
function rng(seed) { let a = seed || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const TYPES = 'lswlswslwswlswlswlwb', BIG = [[170, 46], [170, 44], [226, 132], [170, 20], [170, 72]], GY = 124, towns = {};
function town(ch) {
  if (towns[ch]) return towns[ch]; const r = rng(ch * 131 + 17), b = [], deco = [], wins = [], signs = [], people = [], stars = [], lamps = [28, 74, 120, 220, 266, 312];
  for (const [x0, x1] of [[8, 138], [202, 332]]) { const w = (x1 - x0 - 10) / 3; for (let i = 0; i < 3; i++) { const h = 50 + Math.floor(r() * 36); b.push({ x: x0 + i * (w + 5), w, h, roof: Math.floor(r() * 3) }); } }
  let tall = 0; b.forEach((q, i) => { if (q.h > b[tall].h) tall = i; });
  b.forEach((q, i) => { const top = GY - q.h; for (let y = top + 12; y <= GY - 34; y += 15) for (const f of [0.3, 0.7]) { const p = [q.x + q.w * f, y]; deco.push(p); if (y === top + 12 && (f === 0.3 || i === tall)) wins.push(p); } signs.push([q.x + 4, GY - 21, q.w - 8]); }); wins.sort((p, q) => p[0] - q[0]);
  for (let i = 0; i < 11; i++) people.push({ x: 16 + i * 30 + r() * 10, y: GY + 23 + r() * 2, ph: r() * 6, s: 1.1 + r() * 0.3 }); for (let i = 0; i < 18; i++) stars.push([r() * 340, 4 + r() * 54, 0.5 + r() * 0.9, 0.15 + r() * 0.35]);
  let l = 0, s = 0, w = 0; const spots = [...TYPES].map((t) => { if (t === 'w') { const p = wins[w++]; return { t, x: p[0], y: p[1], cx: p[0], cy: p[1] }; } if (t === 's') { const p = signs[s++]; return { t, x: p[0], y: p[1], w: p[2], cx: p[0] + p[2] / 2, cy: p[1] + 3.5 }; } if (t === 'l') { const x = lamps[l++] + 5; return { t, x, y: GY - 13, cx: x, cy: GY - 13 }; } return { t, cx: BIG[ch][0], cy: BIG[ch][1] }; });
  return towns[ch] = { b, deco, lamps, stars, people, spots };
}
const part = (f) => '#' + f.map((v) => clamp(v, 0, 255) | 0).map((v) => v.toString(16).padStart(2, '0')).join(''), I3 = hex(INK), L3 = hex(LIT);
const T = { lt: part(L3.map((v) => v + (255 - v) * 0.55)), sil: part(I3.map((v) => v * 0.42)), hill: part(I3.map((v) => v * 0.62)), street: part(I3.map((v) => v * 0.3)), hand: part(I3.map((v) => v * 0.4)), top: part(I3.map((v) => v * 0.55)), low: part(I3.map((v, i) => v + (L3[i] - v) * 0.22)) };
const EDGE = 'rgba(255,255,255,.2)', DIM = 'rgba(255,255,255,.09)', lite = (g, base) => g > 0 ? A(T.lt, 0.25 + 0.75 * g) : base;
// count: how many places are lit. t0: when the newest one came on. cheer: ms since the whole part was lit, or -1.
function drawTown(c, ch, count, t0, cheer, now, calm) {
  const o = town(ch), gy = GY, glow = (i) => i < count - 1 ? 1 : i >= count ? 0 : (() => { const p = (now - t0) / 700; return p <= 0 ? 0 : p >= 1 || calm ? 1 : p * (0.55 + 0.45 * Math.sin(now / 28)); })(), all = count >= 20 && glow(19) >= 1, gb = glow(19);
  const halo = (x, y, r, g) => { if (g > 0) glowAt(c, x, y, r, [[0, A(T.lt, 0.5 * g)], [1, A(T.lt, 0)]]); }, poly = (...p) => { c.beginPath(); p.forEach((q) => c.lineTo(q[0], q[1])); c.closePath(); }, shp = (col = T.sil) => { c.fillStyle = col; c.fill(); c.strokeStyle = EDGE; c.stroke(); }, rect = (x, y, x2, y2) => poly([x, y], [x2, y], [x2, y2], [x, y2]), seg = (...p) => { c.beginPath(); p.forEach((q) => c.lineTo(q[0], q[1])); c.stroke(); }, put = (x, y, x2, y2, col) => { c.fillStyle = col; c.fillRect(x, y, x2 - x, y2 - y); };
  const sky = c.createLinearGradient(0, 0, 0, 150); sky.addColorStop(0, T.top); sky.addColorStop(1, T.low); c.fillStyle = sky; c.fillRect(0, 0, 340, 150); c.lineCap = c.lineJoin = 'round'; for (const s of o.stars) { c.fillStyle = A(WHITE, s[3] * (calm ? 1 : 0.75 + 0.25 * Math.sin(now / 700 + s[0]))); dot(c, s[0], s[1], s[2]); }
  c.lineWidth = 1.2;
  if (ch === 0) { halo(170, gy - 78, 46, gb); rect(157, gy - 92, 183, gy); shp(); poly([153, gy - 92], [170, gy - 110], [187, gy - 92]); shp(); const q = all ? A(T.lt, 0.5) : DIM; put(167, gy - 52, 173, gy - 44, q); put(167, gy - 32, 173, gy - 24, q); c.fillStyle = lite(gb, DIM); dot(c, 170, gy - 78, 8); c.strokeStyle = EDGE; circle(c, 170, gy - 78, 8); c.strokeStyle = T.hand; c.lineWidth = 1.4; seg([170, gy - 84], [170, gy - 78], [174, gy - 78]); c.lineWidth = 1.2; }
  else if (ch === 1) { c.beginPath(); c.moveTo(70, gy); c.quadraticCurveTo(170, gy - 110, 270, gy); c.closePath(); shp(T.hill); c.strokeStyle = 'rgba(255,255,255,.08)'; for (let r = 0; r < 3; r++) { c.beginPath(); c.moveTo(110 + r * 6, gy - 14 - r * 12); c.quadraticCurveTo(170, gy - 34 - r * 12, 230 - r * 6, gy - 14 - r * 12); c.stroke(); } halo(170, gy - 80, 44, gb); rect(161, gy - 69, 179, gy - 55); shp(); poly([158, gy - 69], [170, gy - 96], [182, gy - 69]); shp(); if (gb > 0) { c.fillStyle = A(T.lt, 0.3 * gb); c.fill(); } c.strokeStyle = EDGE; seg([170, gy - 96], [170, gy - 105]); poly([170, gy - 105], [178, gy - 102], [170, gy - 99]); c.fillStyle = lite(gb, 'rgba(255,255,255,.25)'); c.fill(); put(167, gy - 66, 173, gy - 55, lite(gb, DIM)); }
  else if (ch === 2) { rect(146, gy - 40, 194, gy); shp(); poly([140, gy - 40], [170, gy - 58], [200, gy - 40]); shp(); const q = all ? A(T.lt, 0.55) : DIM; put(152, gy - 30, 160, gy - 21, q); put(180, gy - 30, 188, gy - 21, q); put(165, gy - 22, 175, gy, q); c.fillStyle = all ? A(T.lt, 0.8) : DIM; dot(c, 170, gy - 47, 4); c.strokeStyle = EDGE; circle(c, 170, gy - 47, 4); }
  else if (ch === 3) { if (gb > 0) { const a = calm ? -0.4 : now / 900; c.fillStyle = A(T.lt, 0.16 * gb); for (const s of [0, PI]) { poly([170, gy - 104], ...[-0.13, 0.13].map((q) => [170 + Math.cos(a + s + q) * 190, gy - 104 + Math.sin(a + s + q) * 85.5])); c.fill(); } } halo(170, gy - 104, 34, gb); poly([159, gy], [181, gy], [176, gy - 98], [164, gy - 98]); shp(); c.strokeStyle = 'rgba(255,255,255,.14)'; seg([161, gy - 34], [179, gy - 34]); seg([163, gy - 66], [177, gy - 66]); put(163, gy - 110, 177, gy - 98, lite(gb, DIM)); rect(163, gy - 110, 177, gy - 98); c.strokeStyle = EDGE; c.stroke(); poly([160, gy - 110], [170, gy - 121], [180, gy - 110]); shp(); }
  else { const y = gy - 52, a = gb > 0 && !calm ? now / 5000 : 0; halo(170, y, 64, gb * 0.7); c.strokeStyle = EDGE; c.lineWidth = 2; seg([148, gy], [170, y], [192, gy]); c.lineWidth = 1.2; circle(c, 170, y, 40); c.strokeStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 8; i++) seg([170, y], [170 + Math.cos(a + i * PI / 4) * 40, y + Math.sin(a + i * PI / 4) * 40]); for (let i = 0; i < 12; i++) { const q = a + i * PI / 6; c.fillStyle = gb > 0 ? A(T.lt, gb * (0.65 + 0.35 * Math.sin(now / 180 + i))) : 'rgba(255,255,255,.18)'; dot(c, 170 + Math.cos(q) * 40, y + Math.sin(q) * 40, 2.3); } c.fillStyle = lite(gb, 'rgba(255,255,255,.25)'); dot(c, 170, y, 3); }
  for (const b of o.b) { rect(b.x, gy - b.h, b.x + b.w, gy); shp(); if (b.roof === 1) { poly([b.x - 2, gy - b.h], [b.x + b.w / 2, gy - b.h - 10], [b.x + b.w + 2, gy - b.h]); shp(); } else if (b.roof === 2) { rect(b.x + b.w * 0.55, gy - b.h - 8, b.x + b.w * 0.83, gy - b.h); shp(); } }
  for (const d of o.deco) put(d[0] - 3.5, d[1] - 4, d[0] + 3.5, d[1] + 4, all ? A(T.lt, 0.45) : DIM); put(0, gy, 340, gy + 26, T.street); c.strokeStyle = EDGE; seg([0, gy], [340, gy]);
  if (ch === 2) { c.strokeStyle = 'rgba(255,255,255,.1)'; for (let x = 2; x < 340; x += 8) seg([x, gy + 15], [x, gy + 19]); c.strokeStyle = EDGE; seg([0, gy + 16], [340, gy + 16]); } else if (ch === 3) { c.strokeStyle = 'rgba(255,255,255,.13)'; for (const y of [gy + 9, gy + 18]) { c.beginPath(); for (let x = 0; x <= 340; x += 4) c.lineTo(x, y + Math.sin(x / 9 + (calm ? 0 : now / 700) + y) * 1.3); c.stroke(); } }
  c.strokeStyle = EDGE; c.lineWidth = 1.4; for (const p of o.lamps) seg([p, gy + 14], [p, gy - 14], [p + 5, gy - 14]); c.lineWidth = 1.2;
  o.spots.forEach((s, i) => { const g = glow(i); if (s.t === 'w') { halo(s.x, s.y, 16, g); put(s.x - 3.5, s.y - 4, s.x + 3.5, s.y + 4, all ? A(T.lt, Math.max(0.45, g)) : lite(g, DIM)); } else if (s.t === 's') { halo(s.cx, s.cy, 18, g * 0.8); box(c, s.x, s.y, s.w, 7, 2, lite(g, 'rgba(255,255,255,.12)')); put(s.cx - 3, s.y + 9, s.cx + 3, s.y + 21, g > 0 ? A(T.lt, 0.35 * g) : DIM); } else if (s.t === 'l') { if (g > 0) { poly([s.x - 1.5, s.y + 2], [s.x - 10, gy + 14], [s.x + 10, gy + 14]); c.fillStyle = A(T.lt, 0.13 * g); c.fill(); } halo(s.x, s.y, 14, g); c.fillStyle = lite(g, 'rgba(255,255,255,.22)'); dot(c, s.x, s.y, 2.6); } });
  if (ch === 2) { if (gb > 0) { poly([226, gy + 8], [340, gy - 4], [340, gy + 20]); c.fillStyle = A(T.lt, 0.2 * gb); c.fill(); } halo(226, gy + 8, 26, gb); for (const [a, b, y] of [[110, 148, 3], [152, 190, 3], [194, 224, 1]]) { rect(a, gy + y, b, gy + 15); shp(); } for (const x of [110, 152]) for (let j = 0; j < 3; j++) put(x + 5 + j * 11, gy + 6, x + 11 + j * 11, gy + 11, lite(gb, DIM)); put(208, gy + 4, 217, gy + 9, lite(gb, DIM)); c.fillStyle = lite(gb, 'rgba(255,255,255,.25)'); dot(c, 226, gy + 8, 2.5); }
  const party = cheer > 0; for (let i = 0; i < o.people.length; i++) { const p = o.people[i], s = p.s, y = p.y - (party && !calm ? Math.abs(Math.sin(cheer / 130 + p.ph)) * 5.5 * s : 0), col = party ? A(T.lt, 0.95) : 'rgba(255,255,255,.32)'; c.lineWidth = 1.3; c.strokeStyle = c.fillStyle = col; dot(c, p.x, y - 13 * s, 2.3 * s); seg([p.x, y - 10.5 * s], [p.x, y - 5 * s], [p.x - 2 * s, y]); seg([p.x, y - 5 * s], [p.x + 2 * s, y]); if (party) { const v = calm ? 0 : Math.sin(cheer / 90 + p.ph) * 1.5; seg([p.x - 4 * s - v, y - 15.5 * s], [p.x, y - 9.5 * s], [p.x + 4 * s + v, y - 15.5 * s]); if (!calm && (i === 2 || i === 8)) { const hx = p.x + 4 * s + v, hy = y - 15.5 * s; c.lineWidth = 0.9; for (let j = 0; j < 8; j++) { const a = j * PI / 4 + (now / 70 + p.ph) % 1, n = 2.5 + 3.5 * ((now / 90 + j * 0.37 + p.ph) % 1); c.strokeStyle = A(j % 2 ? WHITE : '#ffd27a', 0.9); seg([hx + Math.cos(a) * 1.2, hy + Math.sin(a) * 1.2], [hx + Math.cos(a) * n, hy + Math.sin(a) * n]); } } } else seg([p.x - 2.6 * s, y - 5 * s], [p.x, y - 9.5 * s], [p.x + 2.6 * s, y - 5 * s]); }
  if (party && !calm) for (const f of [[60, 30, 0], [270, 26, 350], [170, 18, 700], [110, 40, 1100], [230, 36, 1500]]) firework(c, f[0], f[1], cheer - f[2], 2000);
  const q = (now - t0 - 450) / 900; if (count > 0 && q > 0 && q < 1 && !calm) { const s = o.spots[count - 1]; c.strokeStyle = A(T.lt, 1 - q); c.lineWidth = 1.6; circle(c, s.cx, s.cy, 4 + (count === 20 ? 60 : 26) * q); }
}
function firework(c, x, y, ms, cycle, from = 64) {
  if (ms < -500) return; const u = (ms + 500) % cycle - 500, n = Math.floor((ms + 500) / cycle); if (u > 1300) return; if (n > 0) { x += n * 53 % 60 - 30; y += n * 37 % 16 - 8; }
  if (u < 0) { const p = 1 + u / 500, r = from + (y - from) * (1 - (1 - p) * (1 - p)); c.lineWidth = 1.4; c.strokeStyle = 'rgba(255,210,122,.9)'; c.beginPath(); c.moveTo(x, r); c.lineTo(x, r + 7); c.stroke(); c.fillStyle = WHITE; dot(c, x, r, 1.3); return; }
  const q = Math.min(1, u / 1100); if (q < 1) { const r = 3 + 28 * (1 - (1 - q) * (1 - q)); for (let j = 0; j < 18; j++) { c.fillStyle = A([T.lt, '#ffd27a', '#ff9aa8', WHITE][j % 4], 1 - q); dot(c, x + Math.cos(j * PI / 9) * r, y + Math.sin(j * PI / 9) * r + q * q * 10, 1.4); } }
}
const FIRST = 500, EACH = 210, FULL = FIRST + 19 * EACH, CITY = FULL + 5200;
// The five towns stand side by side: the ones before are lit, the next one is still dark.
function city(canvas, opt = {}) {
  let t = FIRST + 7 * EACH, at = 0, pos = 0, held = false; const show = watch(canvas);
  const api = mount(canvas, (c, w, h, dt) => {
    const calm = still(), k = h / 150, W = 340 * k; if (!held) t += dt; pos = calm ? at : pos + (at - pos) * Math.min(1, dt / 190); if (Math.abs(at - pos) < 0.001) pos = at;
    const tt = calm ? FULL + 900 : t, count = tt < FIRST ? 0 : Math.min(20, Math.floor((tt - FIRST) / EACH) + 1);
    for (let i = Math.floor(pos - w / W); i <= Math.ceil(pos + w / W); i++) { const x = (w - W) / 2 + (i - pos) * W; if (x > w || x + W < 0) continue; const ch = ((i % 5) + 5) % 5; c.save(); c.translate(x, 0); c.scale(k, k); c.beginPath(); c.rect(0, 0, 340.4, 150); c.clip(); if (i === at) drawTown(c, ch, count, calm ? -1e6 : FIRST + (count - 1) * EACH, tt - FULL - 500, calm ? 0 : t, calm); else { drawTown(c, ch, i < at ? 20 : 0, -1e6, -1, calm ? 0 : t, calm); const left = i < at, g = c.createLinearGradient(left ? 340 : 0, 0, left ? 290 : 50, 0); g.addColorStop(0, 'rgba(20,8,18,0)'); g.addColorStop(1, 'rgba(20,8,18,.5)'); c.fillStyle = g; c.fillRect(0, 0, 340.4, 150); } c.restore(); }
    if (opt.tick) opt.tick(count, clamp((calm ? CITY : t) / CITY)); if (t >= CITY && !calm && dt && show.on) { api.go(at + 1); }
  });
  api.go = (n) => { at = n; t = 0; if (opt.change) opt.change(((n % 5) + 5) % 5); api.redraw(); }; api.step = (d) => api.go(at + d); api.pick = (ch) => api.go(at - ((at % 5) + 5) % 5 + ch); api.hold = (v) => { held = v; }; return api;
}
// ---- Spark City drawn for a phone held upright: five tall scenes in the game's night colours ----
// Every scene is made from one kit: far skyline, houses on both sides, one landmark, string lights, lamps, a street and its people.
// The middle 390 x 560 always shows; the sides, from X0 to X1, fill wider or shorter boxes.
const TW = 390, TH = 560, X0 = -200, X1 = 590, SIL = '#1c0d17', EDG = 'rgba(255,214,205,.17)', GLD = '#ffd9a0', TRIM = '#4a2338', CLOTH = ['#e8364f', '#ff9fae', '#ffd9a0', '#a8476a', '#ffb98a', '#c25b7c'];
// pass: 0 what stands still behind, 1 what moves, 2 what stands still in front, 3 what moves in front; none draws it all.
function tall(c, ch, L, now, cheer, calm, pass) {
  const P = (n) => pass === undefined || pass === n, n = calm ? 0 : now, on = (i) => L(i), big = on(19);
  const lit = (i, base = 'rgba(255,225,215,.09)', col = T.lt) => on(i) > 0 ? A(col, 0.25 + 0.75 * on(i)) : base;
  const halo = (x, y, r, g, a = 0.45, col = T.lt) => { if (g > 0) glowAt(c, x, y, r, [[0, A(col, a * g)], [1, A(col, 0)]]); };
  const path = (p) => { c.beginPath(); p.forEach((q) => c.lineTo(q[0], q[1])); c.closePath(); };
  const poly = (fill, ...p) => { path(p); c.fillStyle = fill; c.fill(); c.strokeStyle = EDG; c.lineWidth = 1; c.stroke(); };
  const rect = (x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
  const line = (w, col, ...p) => { c.beginPath(); p.forEach((q) => c.lineTo(q[0], q[1])); c.lineWidth = w; c.strokeStyle = col; c.lineCap = 'round'; c.stroke(); };
  const wall = (x, w, a, b) => { const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
  const arch = (x, y, w, h) => { c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + w / 2); c.arc(x + w / 2, y + w / 2, w / 2, PI, 0); c.lineTo(x + w, y + h); c.closePath(); };
  // A window: frame, glass, bars and sill; sometimes a person, a curtain or a flower box.
  const win = (x, y, w, h, i, col = T.lt, o = {}) => {
    const g = on(i); if (o.round) { arch(x - 1.6, y - 1.6, w + 3.2, h + 3); c.fillStyle = TRIM; c.fill(); arch(x, y, w, h); } else { rect(x - 1.6, y - 1.6, w + 3.2, h + 3.2, TRIM); c.beginPath(); c.rect(x, y, w, h); } c.fillStyle = '#120810'; c.fill(); c.fillStyle = lit(i, 'rgba(255,225,215,.1)', col); c.fill();
    if (g > 0) { rect(x, y + h * 0.62, w, h * 0.38, A('#ff7f8c', 0.28 * g)); if (o.who) { c.fillStyle = 'rgba(42,15,29,.8)'; dot(c, x + w * 0.5, y + h * 0.5, w * 0.18); c.fillRect(x + w * 0.28, y + h * 0.66, w * 0.44, h * 0.34); } if (o.veil) { rect(x, y, w * 0.22, h, A('#a8476a', 0.75)); rect(x + w * 0.78, y, w * 0.22, h, A('#a8476a', 0.75)); } }
    line(0.9, TRIM, [x + w / 2, y], [x + w / 2, y + h]); line(0.9, TRIM, [x, y + h * 0.45], [x + w, y + h * 0.45]); rect(x - 3, y + h + 1.4, w + 6, 2, '#5d3047');
    if (o.box) { rect(x - 2, y + h + 0.5, w + 4, 4, '#5a2438'); for (let j = 0; j < 4; j++) { c.fillStyle = j % 2 ? '#e8506a' : '#c98a7a'; dot(c, x + j * w / 3, y + h - 0.5, 1.9); } }
  };
  // A house in the city's one style. Its windows share the given lights, so one level lights a few of them.
  const bldg = (x, top, w, ids, o = {}) => {
    const b = o.b ?? 500, r = rng(Math.abs(x * 71 + top * 13 + w * 7 | 0) + 3), back = o.back, f = back ? wall(x, w, '#43203a', '#31152a') : wall(x, w, '#341a2b', '#190b14'), rf = back ? '#3a1a31' : '#26111e', cx = x + w / 2, kind = o.roof ?? 0;
    if (kind === 1) { const t = w * 0.44; poly(rf, [x - 5, top], [cx, top - t], [x + w + 5, top]); for (let j = 1; j < 4; j++) line(0.8, 'rgba(255,214,205,.09)', [x - 5 + j * (w / 2 + 5) / 4, top - j * t / 4], [x + w + 5 - j * (w / 2 + 5) / 4, top - j * t / 4]); c.fillStyle = TRIM; dot(c, cx, top - t * 0.38, 5.6); c.fillStyle = lit(ids[0], 'rgba(255,225,215,.1)', GLD); dot(c, cx, top - t * 0.38, 4); poly(rf, [x + w * 0.74, top - t * 0.3], [x + w * 0.74, top - t * 0.95], [x + w * 0.86, top - t * 0.95], [x + w * 0.86, top - t * 0.2]); }
    else if (kind === 2) { poly(rf, [x - 3, top], [x + 6, top - 25], [x + w - 6, top - 25], [x + w + 3, top]); for (let j = 1; j < 4; j++) line(0.7, 'rgba(255,214,205,.08)', [x - 3 + j * 2, top - j * 6], [x + w + 3 - j * 2, top - j * 6]); for (const q of w > 50 ? [0.28, 0.72] : [0.5]) { const dx = x + w * q; poly(rf, [dx - 8, top - 16], [dx, top - 25], [dx + 8, top - 16]); win(dx - 4, top - 16, 8, 11, ids[1 % ids.length], GLD); } line(1.2, EDG, [x + w - 12, top - 25], [x + w - 12, top - 44]); line(1, EDG, [x + w - 18, top - 39], [x + w - 6, top - 39]); line(1, EDG, [x + w - 16, top - 34], [x + w - 8, top - 34]); }
    else if (kind === 3) { const q = w * 0.34; rect(cx - q, top - 9, q * 2, 9, rf); c.beginPath(); c.moveTo(cx - q, top - 9); c.bezierCurveTo(cx - q * 1.25, top - 9 - q * 1.1, cx - q * 0.3, top - 9 - q * 1.25, cx, top - 12 - q * 1.7); c.bezierCurveTo(cx + q * 0.3, top - 9 - q * 1.25, cx + q * 1.25, top - 9 - q * 1.1, cx + q, top - 9); c.closePath(); c.fillStyle = wall(cx - q, q * 2, '#6b2a44', '#2f1424'); c.fill(); c.strokeStyle = EDG; c.stroke(); line(1.4, GLD, [cx, top - 12 - q * 1.7], [cx, top - 22 - q * 1.7]); c.fillStyle = GLD; dot(c, cx, top - 23 - q * 1.7, 2); for (const s of [-1, 1]) line(0.8, 'rgba(255,214,205,.14)', [cx + s * q * 0.5, top - 10], [cx + s * q * 0.34, top - 10 - q]); }
    else { rect(x - 3, top - 6, w + 6, 7, rf); for (let j = 0; j < w / 9; j++) rect(x - 2 + j * 9, top - 10, 5, 4, rf); if (r() > 0.45) { const tx = x + w * 0.58; line(1.4, rf, [tx + 2, top - 6], [tx + 2, top - 16]); line(1.4, rf, [tx + 16, top - 6], [tx + 16, top - 16]); box(c, tx, top - 32, 18, 17, 3, rf, EDG, 1); poly(rf, [tx - 2, top - 32], [tx + 9, top - 40], [tx + 20, top - 32]); } else { rect(x + w * 0.2, top - 22, 8, 16, rf); rect(x + w * 0.2 - 1.5, top - 24, 11, 3, TRIM); } }
    poly(f, [x, top], [x + w, top], [x + w, b], [x, b]); rect(x - 2.5, top, w + 5, 3.5, TRIM); rect(x, top + 3.5, 1.6, b - top - 3.5, 'rgba(255,170,160,.13)');
    const cols = Math.max(2, Math.floor(w / 23)), foot = o.foot ?? 44, step = 31; let k = 0, fl = 0;
    for (let y = top + 13; y + 16 < b - foot + 4; y += step, fl++) {
      rect(x, y + 22, w, 1.3, 'rgba(255,214,205,.07)'); const balc = o.balc && fl % 2 === 1 && !back;
      for (let j = 0; j < cols; j++) { const i = ids[(k++) % ids.length], wx = x + (j + 0.5) * w / cols - 5, q = r(); if (on(i) > 0 && k % 2) halo(wx + 5, y + 8, 22, on(i), 0.32); win(wx, y, 10, 15, i, q > 0.52 ? GLD : T.lt, { round: o.arch, who: q > 0.84 && q < 0.95, veil: q < 0.22, box: !balc && q > 0.32 && q < 0.48 }); }
      if (balc) { rect(x + 2, y + 18, w - 4, 2.6, '#5d3047'); line(1, '#6d3a52', [x + 3, y + 9], [x + w - 3, y + 9]); for (let q = x + 4; q < x + w - 2; q += 5) line(0.9, '#6d3a52', [q, y + 9], [q, y + 18]); }
    }
    if (foot >= 40) { const i = ids[ids.length - 1], y = b - foot + 8; rect(x - 1, y - 7, w + 2, 3, TRIM); if (o.door) { halo(cx, y + 16, 30, on(i), 0.35); arch(cx - 9, y + 3, 18, foot - 11); c.fillStyle = TRIM; c.fill(); arch(cx - 7, y + 5, 14, foot - 13); c.fillStyle = '#5a2438'; c.fill(); arch(cx - 7, y + 5, 14, 9); c.fillStyle = lit(i, 'rgba(255,225,215,.1)', GLD); c.fill(); c.fillStyle = GLD; dot(c, cx + 4, y + 24, 1.1); rect(cx - 12, b - 3, 24, 3, '#5d3047'); } else { halo(cx, y + 16, 40, on(i), 0.4); rect(x + 5, y + 8, w - 10, 20, TRIM); rect(x + 7, y + 10, w - 14, 16, lit(i, 'rgba(255,225,215,.1)', GLD)); for (let q = 1; q < 3; q++) line(1, TRIM, [x + 7 + q * (w - 14) / 3, y + 10], [x + 7 + q * (w - 14) / 3, y + 26]); awning(x + 2, y - 3, w - 4, 11, i, 9); } }
  };
  const awning = (x, y, w, h, i, sw = 13) => { const m = Math.max(3, Math.round(w / sw)), s = w / m; for (let j = 0; j < m; j++) { c.beginPath(); c.moveTo(x + 3 + j * (w - 6) / m, y); c.lineTo(x + 3 + (j + 1) * (w - 6) / m, y); c.lineTo(x + (j + 1) * s, y + h); c.arc(x + (j + 0.5) * s, y + h, s / 2, 0, PI); c.closePath(); c.fillStyle = j % 2 ? on(i) > 0 ? mix('#3d1828', '#ffe3cf', 0.3 + 0.55 * on(i)) : '#6b4150' : on(i) > 0 ? mix('#3d1828', LIT, 0.35 + 0.5 * on(i)) : '#5a2438'; c.fill(); } line(1.2, 'rgba(255,255,255,.25)', [x + 3, y], [x + w - 3, y]); };
  // A market stall with its goods under a striped roof.
  const stall = (x, w, i, kind) => {
    line(2, '#5d3047', [x + 5, 440], [x + 5, 502]); line(2, '#5d3047', [x + w - 5, 440], [x + w - 5, 502]); halo(x + w / 2, 468, w * 0.62, on(i), 0.55); rect(x + 7, 447, w - 14, 32, on(i) > 0 ? mix('#2a1220', '#f0849a', 0.15 + 0.45 * on(i)) : '#2a1220'); rect(x + 7, 447, w - 14, 5, 'rgba(0,0,0,.25)');
    for (let j = 0; j < 3; j++) { const lx = x + w * (0.25 + j * 0.25); line(0.9, 'rgba(255,255,255,.3)', [lx, 447], [lx, 455]); c.fillStyle = lit(i, 'rgba(255,255,255,.2)', GLD); box(c, lx - 3, 454, 6, 8, 2.6, lit(i, 'rgba(255,255,255,.2)', GLD)); }
    const m = Math.floor((w - 16) / 9), dim = on(i) > 0 ? 1 : 0.4; c.save(); c.globalAlpha = dim; for (let j = 0; j < m; j++) { const gx = x + 12 + j * 9; c.fillStyle = CLOTH[(j + kind * 2) % 6]; if (kind % 3 === 0) { dot(c, gx, 477, 4); dot(c, gx + 4.5, 472, 3.6); } else if (kind % 3 === 1) { c.fillRect(gx - 3, 466 + j % 2 * 3, 6, 14); } else { c.beginPath(); c.moveTo(gx - 4, 471); c.quadraticCurveTo(gx, 466, gx + 4, 471); c.lineTo(gx + 2.6, 480); c.lineTo(gx - 2.6, 480); c.fill(); } } c.restore();
    box(c, x + 3, 480, w - 6, 21, 2, '#3b1a2b', EDG, 1); for (let j = 1; j < 4; j++) line(0.9, 'rgba(255,214,205,.1)', [x + 3 + j * (w - 6) / 4, 482], [x + 3 + j * (w - 6) / 4, 500]); rect(x + 1, 478, w - 2, 3.5, '#6d3a52'); awning(x, 423, w, 21, i);
  };
  const lamp = (x, i, h = 78, y = 512) => {
    if (on(i) > 0) { c.beginPath(); c.moveTo(x - 4, y - h); c.lineTo(x - 27, y + 7); c.lineTo(x + 27, y + 7); c.lineTo(x + 4, y - h); c.closePath(); const g = c.createLinearGradient(0, y - h, 0, y + 7); g.addColorStop(0, A(GLD, 0.28 * on(i))); g.addColorStop(1, A(GLD, 0.03)); c.fillStyle = g; c.fill(); c.save(); c.translate(x, y + 7); c.scale(1, 0.22); halo(0, 0, 40, on(i), 0.5, GLD); c.restore(); }
    line(2.6, '#6d3a52', [x, y], [x, y - h + 8]); rect(x - 4.5, y - 3, 9, 6, '#6d3a52'); rect(x - 3.3, y - 12, 6.6, 9, '#5d3047'); line(1.5, '#6d3a52', [x - 7, y - h + 13], [x + 7, y - h + 13]); halo(x, y - h, 34, on(i), 0.7, GLD); c.beginPath(); [[x - 4, y - h + 7], [x - 6, y - h - 6], [x + 6, y - h - 6], [x + 4, y - h + 7]].forEach((q) => c.lineTo(q[0], q[1])); c.closePath(); c.fillStyle = lit(i, 'rgba(255,225,215,.22)', GLD); c.fill(); c.strokeStyle = '#6d3a52'; c.lineWidth = 1.2; c.stroke(); path([[x - 8, y - h - 6], [x, y - h - 13], [x + 8, y - h - 6]]); c.fillStyle = '#6d3a52'; c.fill();
  };
  // Small bulbs on a string, sometimes with paper flags.
  const string = (x1, y1, x2, y2, sag, i, flags) => { const at = (q) => [x1 + (x2 - x1) * q, y1 + (y2 - y1) * q + sag * 4 * q * (1 - q)], m = Math.max(6, Math.round(Math.abs(x2 - x1) / 15)); line(1, 'rgba(255,255,255,.24)', ...Array.from({ length: 25 }, (_, j) => at(j / 24))); for (let j = 1; j < m; j++) { const [x, y] = at(j / m); if (flags && j % 2) { path([[x - 4.5, y], [x + 4.5, y], [x, y + 9]]); c.fillStyle = A(CLOTH[j % 6], on(i) > 0 ? 0.9 : 0.3); c.fill(); continue; } const a = on(i) * (calm ? 1 : 0.72 + 0.28 * Math.sin(n / 260 + j * 1.9 + i)); if (a > 0) { halo(x, y + 4, 12, a, 0.5); c.fillStyle = A(j % 3 ? T.lt : GLD, a); } else c.fillStyle = 'rgba(255,255,255,.2)'; dot(c, x, y + 4, 2.9); } };
  const tree = (x, y, s, i) => { line(3.4 * s, '#3b1a2b', [x, y], [x, y - 24 * s]); for (const [a, b, q] of [[-10, -28, 12], [10, -29, 12], [0, -40, 14], [-3, -25, 11]]) { c.fillStyle = '#2f1626'; dot(c, x + a * s, y + b * s, q * s); } for (const [a, b, q] of [[-12, -32, 7], [6, -45, 8], [9, -32, 6]]) { c.fillStyle = '#4b2338'; dot(c, x + a * s, y + b * s, q * s); } if (i !== undefined) for (let j = 0; j < 9; j++) { const q = j * 2.4, d = 4 + j * 1.5, bx = x + Math.cos(q) * d * s, by = y - 34 * s + Math.sin(q) * d * 0.8 * s; if (j % 3 === 0) halo(bx, by, 10, on(i), 0.5); c.fillStyle = lit(i, 'rgba(255,255,255,.14)', j % 2 ? GLD : T.lt); dot(c, bx, by, 1.7); } };
  // The far side of the city, small and hazy, the same behind every landmark.
  const far = (ids, top = 330) => { const r = rng(ch * 17 + 40); for (let row = 0; row < 2; row++) { let x = X0 - 10, k = 0; while (x < X1) { const w = 20 + r() * 26, h = (row ? 60 : 110) + r() * 90, y = Math.max(top, 500 - h - (row ? 0 : 30)), q = r(); c.fillStyle = row ? '#4c1e37' : '#5f2440'; c.fillRect(x, y, w, 500 - y); if (q < 0.25) { path([[x, y], [x + w / 2, y - 14], [x + w, y]]); c.fill(); } else if (q < 0.4) { c.beginPath(); c.arc(x + w / 2, y, w * 0.34, PI, 0); c.fill(); } else if (q < 0.52) { c.fillRect(x + w * 0.45, y - 20, 1.6, 20); } for (let wy = y + 8; wy < 490; wy += 11) for (let wx = x + 4; wx < x + w - 5; wx += 7) if (r() > 0.6) { const i = ids[k++ % ids.length]; c.fillStyle = on(i) > 0 ? A(k % 3 ? GLD : T.lt, 0.5 * on(i)) : 'rgba(255,225,215,.07)'; c.fillRect(wx, wy, 2.6, 4); } x += w + (row ? 3 : 1); } } const g = c.createLinearGradient(0, 380, 0, 500); g.addColorStop(0, 'rgba(190,60,84,0)'); g.addColorStop(1, 'rgba(190,60,84,.34)'); c.fillStyle = g; c.fillRect(X0, 380, X1 - X0, 120); };
  const street = () => { const g = c.createLinearGradient(0, 500, 0, 560); g.addColorStop(0, '#3a1a2b'); g.addColorStop(0.16, '#26111d'); g.addColorStop(1, '#120a0f'); c.fillStyle = g; c.fillRect(X0, 500, X1 - X0, 61); rect(X0, 500, X1 - X0, 2.4, '#6d3a52'); for (const y of [511, 525, 543]) line(0.9, 'rgba(255,214,205,.07)', [X0, y], [X1, y]); for (let x = X0 - 60; x < X1 + 60; x += 30) line(0.9, 'rgba(255,214,205,.055)', [195 + (x - 195) * 0.9, 503], [195 + (x - 195) * 1.3, 560]); };
  // The people: coats in the city's colours, arms up when the last light is on. Some hold a balloon.
  const crowd = () => { const r = rng(ch * 31 + 5), up = cheer > 0, tone = (col) => up ? col : mix('#2a1220', col, 0.42); for (let i = 0; i < 20; i++) { const x = X0 + 14 + i * 40.5 + r() * 14, ph = r() * 6, kid = r() > 0.76, s = (kid ? 0.78 : 1.08) + r() * 0.16, col = tone(CLOTH[(i * 5 + ch) % 6]), skin = tone(['#ffd2bd', '#d99a80', '#a86a58'][i % 3]), y = 530 + r() * 20 - (up && !calm ? Math.abs(Math.sin(cheer / 150 + ph)) * 8 : 0), v = calm ? 0 : Math.sin(cheer / 100 + ph) * 2.4;
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(x, 532 + (i * 7 % 20), 7 * s, 1.8, 0, 0, 2 * PI); c.fill(); line(2.2 * s, tone('#7a3a52'), [x - 2 * s, y - 7 * s], [x - 2.4 * s, y]); line(2.2 * s, tone('#7a3a52'), [x + 2 * s, y - 7 * s], [x + 2.4 * s, y]); if (up) { line(2.3 * s, col, [x - 3.6 * s, y - 18 * s], [x - 7 * s - v, y - 27 * s]); line(2.3 * s, col, [x + 3.6 * s, y - 18 * s], [x + 7 * s + v, y - 27 * s]); c.fillStyle = skin; dot(c, x - 7 * s - v, y - 28 * s, 1.5 * s); dot(c, x + 7 * s + v, y - 28 * s, 1.5 * s); } else { line(2.3 * s, col, [x - 4 * s, y - 18 * s], [x - 5.4 * s, y - 9 * s]); line(2.3 * s, col, [x + 4 * s, y - 18 * s], [x + 5.4 * s, y - 9 * s]); }
    c.beginPath(); c.moveTo(x - 3.6 * s, y - 20 * s); c.quadraticCurveTo(x, y - 22.5 * s, x + 3.6 * s, y - 20 * s); c.lineTo(x + (i % 2 ? 6 : 4.4) * s, y - 6 * s); c.lineTo(x - (i % 2 ? 6 : 4.4) * s, y - 6 * s); c.closePath(); c.fillStyle = col; c.fill(); c.fillStyle = skin; dot(c, x, y - 24.5 * s, 3.3 * s); c.fillStyle = tone('#3b1526'); c.beginPath(); c.arc(x, y - 25.2 * s, 3.5 * s, PI * 0.95, PI * 2.05); c.fill(); if (i % 2) { c.beginPath(); c.arc(x + 2.6 * s, y - 24 * s, 1.9 * s, 0, 2 * PI); c.fill(); }
    if (i % 6 === 2) { const bx = x + 10 + (calm ? 0 : Math.sin(n / 700 + i) * 2), by = y - 52 * s; line(0.8, 'rgba(255,255,255,.4)', [x + 6 * s, y - 26 * s], [bx, by + 8]); c.fillStyle = tone(i % 4 ? '#e8364f' : GLD); c.beginPath(); c.ellipse(bx, by, 6, 7.4, 0, 0, 2 * PI); c.fill(); c.fillStyle = 'rgba(255,255,255,.4)'; dot(c, bx - 2, by - 3, 1.5); } } };
  const clockFace = (x, y, r) => { c.fillStyle = TRIM; dot(c, x, y, r + 4); c.fillStyle = '#241019'; dot(c, x, y, r + 1.5); c.fillStyle = lit(19, 'rgba(255,225,215,.12)', '#ffc4b8'); dot(c, x, y, r); for (let i = 0; i < 12; i++) { const a = i * PI / 6, q = i % 3 ? 0.84 : 0.76; line(i % 3 ? 1 : 1.8, big > 0 ? '#5a1f33' : 'rgba(255,255,255,.25)', [x + Math.cos(a) * r * q, y + Math.sin(a) * r * q], [x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92]); } };
  const hands = (x, y, r) => { const h = big > 0 && !calm ? n / 2400 : 0.9, ink = big > 0 ? '#2a0f1d' : 'rgba(255,255,255,.3)'; line(r / 10, ink, [x, y], [x + Math.sin(h) * r * 0.72, y - Math.cos(h) * r * 0.72]); line(r / 8, ink, [x, y], [x + Math.sin(h / 12 + 2) * r * 0.48, y - Math.cos(h / 12 + 2) * r * 0.48]); c.fillStyle = ink; dot(c, x, y, r / 9); };

  if (ch === 0) { // Old bazaar: the clock tower over the market
    if (P(0)) {
      far([10, 12, 14, 16]); bldg(-196, 296, 64, [11, 13], { arch: 1, roof: 3 }); bldg(-130, 330, 62, [15, 10], { roof: 1, balc: 1 }); bldg(-66, 282, 66, [12, 17], { arch: 1, roof: 2 }); bldg(2, 316, 62, [10, 11], { arch: 1, roof: 3, balc: 1 }); bldg(68, 274, 60, [12, 13], { roof: 2 }); bldg(264, 288, 58, [14, 15], { roof: 1, balc: 1 }); bldg(326, 318, 64, [16, 17], { arch: 1, roof: 3 }); bldg(392, 276, 62, [13, 16], { roof: 2, balc: 1 }); bldg(456, 322, 64, [11, 14], { arch: 1, roof: 3 }); bldg(522, 296, 66, [15, 12], { roof: 1 });
      halo(195, 206, 140, big, 0.55); for (const s of [-1, 1]) { const x = 195 + s * 47; poly(wall(x - 9, 18, '#3c1d31', '#1d0d18'), [x - 9, 258], [x + 9, 258], [x + 9, 500], [x - 9, 500]); poly('#5a2438', [x - 11, 258], [x, 232], [x + 11, 258]); c.fillStyle = GLD; dot(c, x, 230, 1.8); for (let j = 0; j < 4; j++) win(x - 3, 274 + j * 44, 6, 16, 18, GLD, { round: 1 }); }
      poly(wall(157, 76, '#46223a', '#1d0d18'), [157, 176], [233, 176], [233, 500], [157, 500]); for (let y = 268; y < 490; y += 11) for (let j = 0; j < 6; j++) if ((y / 11 + j | 0) % 3 === 0) rect(160 + j * 12 + (y % 2) * 4, y, 9, 4, 'rgba(255,214,205,.05)');
      rect(151, 172, 88, 7, TRIM); rect(154, 168, 82, 4, '#5d3047'); rect(151, 246, 88, 7, TRIM); rect(154, 253, 82, 4, '#5d3047'); poly(wall(168, 54, '#3c1d31', '#1d0d18'), [168, 140], [222, 140], [222, 168], [168, 168]); for (let j = 0; j < 3; j++) { arch(173 + j * 16, 145, 12, 23); c.fillStyle = lit(18, 'rgba(255,225,215,.09)', GLD); c.fill(); } c.fillStyle = '#3b1526'; c.beginPath(); c.arc(195, 156, 4.6, PI, 0); c.lineTo(201, 161); c.lineTo(189, 161); c.fill();
      rect(162, 136, 66, 5, TRIM); poly(wall(160, 70, '#7a2c47', '#35162a'), [160, 136], [195, 78], [230, 136]); for (let j = 1; j < 5; j++) line(0.8, 'rgba(255,214,205,.16)', [160 + j * 7, 136 - j * 11.6], [230 - j * 7, 136 - j * 11.6]); line(1.8, GLD, [195, 78], [195, 60]); c.fillStyle = GLD; dot(c, 195, 66, 2.6); poly('#e8364f', [195, 60], [207, 64], [195, 68]); clockFace(195, 212, 27); for (let j = 0; j < 4; j++) { halo(195, 295 + j * 38, 28, on(18), 0.35); win(187, 272 + j * 38, 16, 25, 18, j % 2 ? T.lt : GLD, { round: 1, box: j === 1 }); }
    }
    if (P(1)) { hands(195, 212, 27); string(-200, 352, 0, 322, 30, 5); string(0, 322, 158, 262, 30, 4, 1); string(232, 262, 390, 322, 30, 5, 1); string(390, 322, 590, 350, 30, 4); string(-60, 392, 148, 346, 30, 6); string(242, 346, 450, 392, 30, 7); }
    if (P(2)) { street(); [[-190, 1, 3], [-96, 2, 1], [0, 0, 0], [97, 1, 1], [206, 2, 2], [303, 3, 3], [400, 0, 4], [496, 3, 2]].forEach(([x, i, k]) => stall(x, 86, i, k)); [[-105, 9], [93, 9], [195, 8], [298, 9], [492, 8]].forEach(([x, i]) => lamp(x, i, 84)); }
  } else if (ch === 1) { // Tea hills: a lantern path up to the tea house
    if (P(0)) {
      far([12, 14, 16], 360); const hill = (top, l, rr, a, b) => { c.beginPath(); c.moveTo(X0, 562); c.lineTo(X0, l + 50); c.bezierCurveTo(-60, l + 10, 80, top, 195, top); c.bezierCurveTo(310, top, 450, rr + 10, X1, rr + 50); c.lineTo(X1, 562); c.closePath(); const g = c.createLinearGradient(0, top, 0, 520); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fill(); c.strokeStyle = EDG; c.lineWidth = 1.1; c.stroke(); };
      // Tea bushes in rows that follow the hill.
      const rows = (top, l, rr, m, gap, s, id) => { const B = (p, q) => { const u = 1 - q; return u * u * u * p[0] + 3 * u * u * q * p[1] + 3 * u * q * q * p[2] + q * q * q * p[3]; }; for (let j = 1; j <= m; j++) for (let q = 0.01; q < 1; q += 0.021) for (const side of [0, 1]) { const x = side ? B([195, 310, 450, X1], q) : B([X0, -60, 80, 195], q), y = (side ? B([top, top, rr + 10, rr + 50], q) : B([l + 50, l + 10, top, top], q)) + j * gap + Math.sin(x * 1.7 + j) * 0.8; c.fillStyle = j % 2 ? '#552a40' : '#4a2338'; c.beginPath(); c.ellipse(x, y, 4.6 * s, 3.1 * s, 0, 0, 2 * PI); c.fill(); if ((x * 3 + j * 5 | 0) % 9 === 0) { c.fillStyle = lit(id, 'rgba(255,214,205,.12)', GLD); dot(c, x, y - 2 * s, 1); } } };
      hill(206, 330, 320, '#46203a', '#3a1a2e'); rows(206, 330, 320, 5, 17, 0.9, 17); halo(195, 160, 140, big, 0.55);
      // The tea house: two floors under curved roofs.
      const eave = (y, w, h, col) => { c.beginPath(); c.moveTo(195 - w, y - 3); c.quadraticCurveTo(195 - w * 0.5, y - 2, 195 - w * 0.3, y - h); c.lineTo(195 + w * 0.3, y - h); c.quadraticCurveTo(195 + w * 0.5, y - 2, 195 + w, y - 3); c.lineTo(195 + w * 0.9, y + 3); c.lineTo(195 - w * 0.9, y + 3); c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = EDG; c.stroke(); for (const s of [-1, 1]) { line(0.8, 'rgba(255,255,255,.3)', [195 + s * w * 0.88, y + 2], [195 + s * w * 0.88, y + 8]); halo(195 + s * w * 0.88, y + 11, 13, big, 0.7, GLD); c.fillStyle = lit(19, 'rgba(255,225,215,.2)', GLD); dot(c, 195 + s * w * 0.88, y + 11, 3.3); } };
      poly(wall(160, 70, '#46223a', '#1d0d18'), [162, 172], [228, 172], [228, 212], [162, 212]); for (const [x, w] of [[168, 12], [210, 12]]) win(x, 182, w, 17, 19, T.lt, { veil: 1 }); arch(187, 180, 16, 32); c.fillStyle = lit(19, 'rgba(255,225,215,.12)', GLD); c.fill(); rect(156, 210, 78, 5, '#6d3a52'); eave(172, 52, 16, wall(150, 90, '#8a3350', '#3b182c')); poly(wall(174, 42, '#46223a', '#1d0d18'), [175, 134], [215, 134], [215, 157], [175, 157]); for (let j = 0; j < 3; j++) win(180 + j * 12, 140, 7, 12, 19, GLD); eave(134, 38, 18, wall(160, 70, '#8a3350', '#3b182c')); line(1.8, GLD, [195, 116], [195, 96]);
      tree(132, 222, 0.8, 18); tree(258, 224, 0.85, 18); hill(300, 388, 392, '#3c1a30', '#301526'); rows(300, 388, 392, 6, 18, 1.1, 16); bldg(18, 322, 48, [12, 13], { b: 386, roof: 1, foot: 16 }); bldg(322, 326, 50, [14, 15], { b: 390, roof: 1, foot: 16 }); bldg(-120, 360, 54, [13, 14], { b: 430, roof: 1, foot: 16 }); bldg(456, 362, 54, [12, 15], { b: 432, roof: 1, foot: 16 }); tree(84, 378, 0.8, 16); tree(300, 378, 0.75, 16);
      hill(398, 450, 446, '#331628', '#26101d'); rows(398, 450, 446, 5, 20, 1.3, 17); const way = (q) => [195 + Math.sin(q * PI * 2.6) * (70 - 56 * q), 502 - 288 * q], pts = Array.from({ length: 61 }, (_, j) => way(j / 60)); line(15, '#4d2539', ...pts); line(11, '#65344a', ...pts); for (let j = 0; j < 30; j++) { const [x, y] = way((j + 0.5) / 30), s = 5 - j * 0.1; line(1, '#4d2539', [x - s, y], [x + s, y]); }
      for (let i = 0; i < 12; i++) { const [px, y] = way((i + 0.4) / 12), s = 1.25 - i * 0.05, x = px + (i % 2 ? 9 : -9) * s; halo(x, y - 12 * s, 28 * s, on(i), 0.7); line(1.6, '#8a5068', [x, y], [x, y - 9 * s]); box(c, x - 4 * s, y - 18 * s, 8 * s, 10 * s, 3.4 * s, lit(i, 'rgba(255,225,215,.22)', i % 3 ? T.lt : GLD), '#8a5068', 1); line(1.6 * s, '#8a5068', [x - 4 * s, y - 18 * s], [x + 4 * s, y - 18 * s]); }
      bldg(-196, 372, 62, [13, 15], { roof: 2, arch: 1 }); bldg(-60, 404, 60, [12, 14], { roof: 1, door: 1 }); bldg(-2, 386, 56, [17, 18], { roof: 1, balc: 1 }); bldg(336, 384, 58, [18, 16], { roof: 2, balc: 1 }); bldg(398, 404, 62, [14, 13], { roof: 1, door: 1 }); bldg(524, 368, 62, [15, 12], { roof: 2, arch: 1 });
    }
    if (P(1)) { const wv = calm ? 0 : Math.sin(n / 300) * 3; poly(lit(19, 'rgba(255,225,215,.25)', '#ff8c9c'), [195, 97], [219, 103 + wv], [195, 110]); string(54, 398, 142, 420, 16, 17, 1); string(248, 420, 336, 396, 16, 18, 1); string(-134, 398, -60, 412, 14, 16); string(460, 412, 524, 394, 14, 16); }
    if (P(2)) { street(); stall(60, 76, 17, 2); stall(256, 76, 18, 2); stall(-132, 70, 16, 0); stall(462, 62, 16, 1); tree(150, 504, 0.7, 0); tree(242, 504, 0.7, 1); [[-144, 1], [50, 0], [343, 1], [530, 0]].forEach(([x, i]) => lamp(x, i, 84)); }
  } else if (ch === 2) { // Railway station: the glass hall and its train
    if (P(0)) {
      far([10, 12, 11, 13]); bldg(-196, 300, 64, [11, 12], { roof: 2, balc: 1 }); bldg(-130, 334, 60, [13, 10], { roof: 1, arch: 1 }); bldg(-68, 286, 62, [12, 11], { roof: 3, arch: 1 }); bldg(-4, 304, 50, [10, 11], { roof: 2, balc: 1 }); bldg(344, 300, 52, [12, 13], { roof: 1, balc: 1 }); bldg(398, 286, 62, [10, 13], { roof: 3, arch: 1 }); bldg(462, 332, 60, [11, 12], { roof: 1 }); bldg(524, 300, 64, [13, 10], { roof: 2, balc: 1 });
      halo(195, 180, 130, big, 0.5); for (const s of [-1, 1]) { const x = 195 + s * 140; poly(wall(x - 14, 28, '#46223a', '#1d0d18'), [x - 14, 268], [x + 14, 268], [x + 14, 500], [x - 14, 500]); rect(x - 17, 264, 34, 6, TRIM); poly(wall(x - 15, 30, '#7a2c47', '#35162a'), [x - 15, 264], [x, 234], [x + 15, 264]); c.fillStyle = GLD; dot(c, x, 232, 2.2); for (let j = 0; j < 4; j++) win(x - 5, 284 + j * 46, 10, 22, 14 + j, GLD, { round: 1 }); }
      c.beginPath(); c.moveTo(66, 500); c.lineTo(66, 330); c.arc(195, 330, 129, PI, 0); c.lineTo(324, 500); c.closePath(); c.fillStyle = wall(66, 258, '#46223a', '#1d0d18'); c.fill(); c.strokeStyle = EDG; c.lineWidth = 1.2; c.stroke(); c.strokeStyle = TRIM; c.lineWidth = 6; c.beginPath(); c.arc(195, 330, 125, PI, 0); c.stroke(); for (let i = 0; i <= 18; i++) { const a = PI + i * PI / 18; c.fillStyle = lit(18, 'rgba(255,225,215,.16)', GLD); dot(c, 195 + Math.cos(a) * 125, 330 + Math.sin(a) * 125, 1.7); }
      for (let i = 0; i < 9; i++) { const a = PI + i * PI / 9 + 0.025, b = PI + (i + 1) * PI / 9 - 0.025, id = 14 + [0, 1, 2, 3, 4, 3, 2, 1, 0][i], m = (a + b) / 2; halo(195 + Math.cos(m) * 92, 330 + Math.sin(m) * 92, 42, on(id), 0.3); for (const [q0, q1, f] of [[113, 91, 1], [88, 64, 0.8]]) { c.beginPath(); c.arc(195, 330, q0, a, b); c.arc(195, 330, q1, b, a, true); c.closePath(); c.fillStyle = on(id) > 0 ? A(i % 3 === 1 ? GLD : T.lt, (0.25 + 0.75 * on(id)) * f) : 'rgba(255,225,215,.08)'; c.fill(); } line(0.9, TRIM, [195 + Math.cos(m) * 64, 330 + Math.sin(m) * 64], [195 + Math.cos(m) * 113, 330 + Math.sin(m) * 113]); }
      c.beginPath(); c.arc(195, 330, 58, PI, 0); c.closePath(); c.fillStyle = lit(18, 'rgba(255,225,215,.08)', GLD); c.fill(); for (let i = 1; i < 6; i++) { const a = PI + i * PI / 6; line(1.2, TRIM, [195, 330], [195 + Math.cos(a) * 58, 330 + Math.sin(a) * 58]); } c.strokeStyle = TRIM; c.lineWidth = 1.2; c.beginPath(); c.arc(195, 330, 32, PI, 0); c.stroke(); rect(66, 330, 258, 6, '#5d3047'); rect(66, 336, 258, 4, TRIM);
      poly(wall(160, 70, '#46223a', '#1d0d18'), [160, 206], [160, 164], [195, 130], [230, 164], [230, 206]); poly(wall(154, 82, '#7a2c47', '#35162a'), [153, 168], [195, 124], [237, 168], [230, 170], [195, 134], [160, 170]); line(1.6, GLD, [195, 124], [195, 106]); c.fillStyle = GLD; dot(c, 195, 105, 2.4); clockFace(195, 178, 18);
      for (let i = 0; i < 5; i++) { const x = 78 + i * 49, id = 6 + i % 4; halo(x + 19, 400, 42, on(id), 0.45); arch(x - 2, 354, 42, 106); c.fillStyle = TRIM; c.fill(); arch(x, 356, 38, 104); c.fillStyle = '#1a0b14'; c.fill(); arch(x, 356, 38, 104); c.fillStyle = lit(id, 'rgba(255,225,215,.08)', i % 2 ? GLD : T.lt); c.fill(); line(1.2, TRIM, [x + 19, 356], [x + 19, 460]); line(1.2, TRIM, [x, 376], [x + 38, 376]); line(1.2, TRIM, [x, 410], [x + 38, 410]); }
    }
    if (P(1)) { hands(195, 178, 18); string(-136, 342, -4, 312, 24, 4); string(46, 340, 68, 330, 8, 0); string(394, 312, 524, 342, 24, 4); }
    if (P(2)) { // the platform roof
      for (let x = X0 + 20; x < X1; x += 68) { line(3, '#5d3047', [x, 430], [x, 502]); line(1.4, '#5d3047', [x - 12, 430], [x, 444]); line(1.4, '#5d3047', [x + 12, 430], [x, 444]); } for (let j = 0, x = X0; x < X1; x += 13, j++) { c.beginPath(); c.moveTo(x, 418); c.lineTo(x + 13, 418); c.lineTo(x + 13, 430); c.lineTo(x + 6.5, 437); c.lineTo(x, 430); c.closePath(); c.fillStyle = j % 2 ? '#7a2c47' : '#4a2034'; c.fill(); } rect(X0, 414, X1 - X0, 5, '#6d3a52'); for (let k = 0, x = X0 + 54; x < X1; x += 68, k++) { const i = k % 6; line(1, 'rgba(255,255,255,.3)', [x, 434], [x, 441]); halo(x, 446, 26, on(i), 0.6, GLD); c.fillStyle = lit(i, 'rgba(255,225,215,.22)', GLD); c.beginPath(); c.arc(x, 446, 5, 0, 2 * PI); c.fill(); } street(); line(2.2, '#8a5068', [X0, 515], [X1, 515]); for (let x = X0; x < X1; x += 12) line(2, '#4a2338', [x, 518], [x - 1, 522]);
      for (const [x, i] of [[30, 2], [360, 3], [-100, 4], [490, 5]]) { line(2.2, '#6d3a52', [x, 512], [x, 470]); c.fillStyle = '#26111e'; box(c, x - 5, 456, 10, 20, 4, '#26111e', '#6d3a52', 1); c.fillStyle = lit(i, 'rgba(255,255,255,.15)', '#e8364f'); dot(c, x, 461, 2.8); c.fillStyle = 'rgba(255,255,255,.14)'; dot(c, x, 470, 2.8); }
    }
    if (P(3)) { // the train: an engine with its smoke, then four coaches
      const go = big >= 1 && !calm ? ((n / 9) % 1260) - 620 : 0, nose = 330 + go; for (let j = 4; j >= 1; j--) { const x = nose - 60 - j * 96, w = 92; if (x > X1 || x + w < X0) continue; box(c, x, 462, w, 44, 6, wall(x, w, '#7a2740', '#4a182c'), 'rgba(255,214,205,.3)', 1.2); rect(x + 2, 459, w - 4, 4, '#a04058'); rect(x + 3, 489, w - 6, 2, GLD); for (let q = 0; q < 4; q++) { const wx = x + 9 + q * 20, a = on(19) > 0 ? 19 : Math.min(5, j); if (q % 2) halo(wx + 7, 475, 18, on(a), 0.3); rect(wx - 1, 467, 16, 17, '#2a1020'); rect(wx, 468, 14, 15, lit(a, 'rgba(255,225,215,.12)', q % 3 ? T.lt : GLD)); if (on(a) > 0 && (q + j) % 2) { c.fillStyle = 'rgba(42,15,29,.75)'; dot(c, wx + 7, 476, 2.7); c.fillRect(wx + 3.6, 479, 6.8, 4); } } c.fillStyle = '#0f060b'; for (const q of [16, 32, 60, 76]) { c.fillStyle = '#0f060b'; dot(c, x + q, 508, 6.2); c.fillStyle = '#8a5068'; dot(c, x + q, 508, 2); } line(2, '#5d3047', [x + w, 500], [x + w + 5, 500]); }
      if (nose > X0 && nose - 70 < X1) { const x = nose - 58; rect(x, 452, 26, 52, '#5a1c33'); rect(x - 3, 448, 32, 5, '#a04058'); rect(x + 6, 459, 14, 14, lit(19, 'rgba(255,225,215,.12)', GLD)); box(c, x + 24, 466, 46, 36, 12, wall(x, 70, '#8a2c48', '#541a30'), 'rgba(255,214,205,.3)', 1.2); for (const q of [36, 50]) line(1.6, GLD, [x + q, 467], [x + q, 501]); rect(x + 52, 448, 9, 19, '#3b1526'); rect(x + 49, 445, 15, 5, '#a04058'); c.fillStyle = '#a04058'; dot(c, x + 40, 465, 5); path([[x + 64, 510], [x + 82, 510], [x + 70, 496]]); c.fillStyle = '#6d3a52'; c.fill(); for (const [q, s] of [[12, 8.5], [34, 8.5], [56, 6]]) { c.fillStyle = '#0f060b'; dot(c, x + q, 514 - s, s); c.strokeStyle = '#a04058'; c.lineWidth = 1.3; circle(c, x + q, 514 - s, s - 1.6); c.fillStyle = '#a04058'; dot(c, x + q, 514 - s, 1.8); } c.fillStyle = lit(19, 'rgba(255,225,215,.25)', GLD); dot(c, x + 70, 476, 4); if (big > 0) { path([[x + 72, 474], [x + 190, 452], [x + 190, 510], [x + 72, 479]]); const g = c.createLinearGradient(x + 72, 0, x + 190, 0); g.addColorStop(0, A(GLD, 0.5 * big)); g.addColorStop(1, A(GLD, 0)); c.fillStyle = g; c.fill(); halo(x + 70, 476, 24, big, 0.8, GLD); if (!calm) for (let j = 0; j < 6; j++) { const q = (n / 1500 + j / 6) % 1; c.fillStyle = 'rgba(255,214,205,' + 0.22 * (1 - q) + ')'; dot(c, x + 56 - q * 70, 440 - q * 42, 5 + q * 13); } } }
    }
  } else if (ch === 3) { // Harbour: the lighthouse, the ships and the quay
    const lx = 274; if (P(0)) {
      far([6, 8, 10, 12], 352); bldg(-196, 288, 62, [6, 7], { b: 440, roof: 2, back: 1 }); bldg(-130, 312, 60, [8, 9], { b: 440, roof: 1, back: 1 }); bldg(-66, 274, 60, [10, 11], { b: 440, roof: 3, arch: 1, back: 1 }); bldg(-4, 286, 54, [6, 7], { b: 440, roof: 2, back: 1 }); bldg(54, 318, 50, [8, 9], { b: 440, roof: 1, back: 1 }); bldg(-34, 352, 52, [12, 13], { b: 440, roof: 1, foot: 20 }); bldg(22, 366, 54, [14, 15], { b: 440, roof: 2, foot: 20 }); bldg(80, 372, 56, [16, 17], { b: 440, roof: 1, foot: 20 });
      bldg(430, 296, 58, [10, 13], { b: 440, roof: 1, back: 1 }); bldg(490, 276, 62, [8, 11], { b: 440, roof: 3, arch: 1, back: 1 }); bldg(552, 320, 60, [7, 12], { b: 440, roof: 2, back: 1 }); halo(lx, 160, 100, big, 0.7, GLD);
      // the rock, the keeper's house and the tower
      poly('#3a1a2e', [188, 446], [206, 424], [226, 418], [240, 402], [300, 398], [330, 410], [352, 414], [382, 432], [398, 446]); for (const q of [[[210, 430], [232, 422], [244, 436]], [[300, 404], [318, 420], [346, 424]], [[252, 410], [268, 426]]]) line(1, 'rgba(255,214,205,.14)', ...q); bldg(310, 366, 50, [17, 18], { b: 416, roof: 1, foot: 12 });
      const e = (y) => 13 + (y - 186) * 0.062, bar = (y0, y1, f) => poly(f, [lx - e(y0), y0], [lx + e(y0), y0], [lx + e(y1), y1], [lx - e(y1), y1]); bar(186, 402, wall(lx - 24, 48, '#5b3348', '#26111e')); for (let j = 0; j < 4; j++) bar(206 + j * 50, 231 + j * 50, on(18) > 0 ? wall(lx - 24, 48, mix('#5a2438', LIT, 0.3 + 0.6 * on(18)), mix('#2a1220', LIT, 0.1 + 0.35 * on(18))) : wall(lx - 24, 48, '#5a2438', '#2f1424')); for (let j = 0; j < 3; j++) win(lx - 4, 237 + j * 50, 8, 14, 18, GLD, { round: 1 }); arch(lx - 7, 380, 14, 22); c.fillStyle = lit(18, '#1a0b14', GLD); c.fill();
      rect(lx - 21, 182, 42, 5, '#6d3a52'); for (let q = -20; q <= 20; q += 5) line(1, '#6d3a52', [lx + q, 182], [lx + q, 172]); line(1.2, '#6d3a52', [lx - 21, 172], [lx + 21, 172]); rect(lx - 12, 148, 24, 34, lit(19, 'rgba(255,225,215,.14)', GLD)); for (const q of [-12, -4, 4, 12]) line(1.2, '#4a2338', [lx + q, 148], [lx + q, 182]); c.beginPath(); c.arc(lx, 148, 15, PI, 0); c.closePath(); c.fillStyle = wall(lx - 15, 30, '#a33550', '#4a1a2e'); c.fill(); c.strokeStyle = EDG; c.stroke(); line(1.6, GLD, [lx, 133], [lx, 120]); c.fillStyle = GLD; dot(c, lx, 119, 2);
      const sea = c.createLinearGradient(0, 438, 0, 504); sea.addColorStop(0, '#6a2442'); sea.addColorStop(1, '#2b1122'); c.fillStyle = sea; c.fillRect(X0, 438, X1 - X0, 66); rect(X0, 436, 346, 5, '#5d3047'); for (let x = X0 + 6; x < 146; x += 18) rect(x, 440, 3.5, 11, '#3b1a2b');
      // harbour cranes
      for (const [x, s] of [[166, -1], [416, 1]]) { line(3, '#4a2338', [x, 440], [x, 340]); line(2, '#4a2338', [x - 12, 440], [x, 400], [x + 12, 440]); line(2.4, '#4a2338', [x - s * 16, 350], [x + s * 34, 330]); line(1, '#6d3a52', [x, 336], [x + s * 34, 330]); line(1, '#6d3a52', [x + s * 30, 332], [x + s * 30, 372]); rect(x + s * 30 - 7, 372, 14, 10, '#8a2c48'); halo(x, 338, 14, on(5), 0.7); c.fillStyle = lit(5, 'rgba(255,225,215,.2)', '#e8364f'); dot(c, x, 338, 2.6); }
    }
    if (P(1)) {
      if (big > 0) { const a = calm ? 2.7 : n / 1300; for (const s of [0, PI]) { const q = a + s; path([[lx, 164], [lx + Math.cos(q - 0.13) * 520, 164 + Math.sin(q - 0.13) * 140], [lx + Math.cos(q + 0.13) * 520, 164 + Math.sin(q + 0.13) * 140]]); const g = c.createRadialGradient(lx, 164, 0, lx, 164, 500); g.addColorStop(0, A(GLD, 0.45 * big)); g.addColorStop(1, A(GLD, 0)); c.fillStyle = g; c.fill(); } }
      [[-150, 6], [-90, 8], [-10, 12], [46, 14], [106, 16], [lx, 19], [470, 10], [540, 8]].forEach(([x, i]) => { if (on(i) > 0) for (let j = 0; j < 5; j++) { const w = (i === 19 ? 34 : 20) * (1 - j * 0.1), s = calm ? 0 : Math.sin(n / 420 + j * 1.4 + x) * 5; line(2.6, A(i === 19 || i % 4 ? GLD : T.lt, on(i) * (0.5 - j * 0.07)), [x - w / 2 + s, 452 + j * 10], [x + w / 2 + s, 452 + j * 10]); } }); for (let y = 450; y < 502; y += 11) { c.beginPath(); for (let x = X0; x <= X1; x += 10) c.lineTo(x, y + Math.sin(x / 17 + (calm ? 0 : n / 800) + y) * 1.7); c.strokeStyle = 'rgba(255,200,200,.12)'; c.lineWidth = 1; c.stroke(); }
      const sail = (x, y, s, i, j, q) => { c.save(); c.translate(x, y + (calm ? 0 : Math.sin(n / 700 + q * 2) * 2.4)); c.rotate(calm ? 0 : Math.sin(n / 900 + q) * 0.03); c.scale(s, s); line(1.8, '#8a5068', [0, 0], [0, -60]); poly(on(j) > 0 ? mix('#4a2038', '#ffc4b8', 0.3 + 0.6 * on(j)) : '#4a2338', [3, -58], [34, -9], [3, -9]); poly(on(j) > 0 ? mix('#4a2038', LIT, 0.25 + 0.55 * on(j)) : '#3b182c', [-3, -50], [-26, -9], [-3, -9]); for (const k of [-22, -36]) line(0.8, 'rgba(42,15,29,.35)', [4, k], [30 + k * 0.4 + 9, k]); poly(wall(-36, 76, '#6b2a44', '#2a1220'), [-36, -3], [40, -3], [28, 13], [-26, 13]); line(1.3, GLD, [-34, 1], [38, 1]); halo(-22, -10, 26, on(i), 0.8, GLD); c.fillStyle = lit(i, 'rgba(255,225,215,.25)', GLD); dot(c, -22, -10, 4); c.restore(); }; sail(72, 482, 1, 0, 1, 0); sail(-90, 476, 0.9, 4, 1, 3); sail(196, 470, 0.72, 2, 3, 1); sail(500, 480, 1, 2, 3, 4);
      // a steamer with two rows of lit windows
      c.save(); c.translate(352, 480 + (calm ? 0 : Math.sin(n / 1100) * 1.5)); rect(-26, -34, 56, 18, '#4f2a3f'); rect(-14, -48, 34, 14, '#5d3047'); rect(-4, -68, 11, 20, '#a33550'); rect(-4, -62, 11, 4, '#ffe3cf'); for (let j = 0; j < 5; j++) { rect(-21 + j * 10, -29, 6, 7, lit(4, 'rgba(255,225,215,.14)', j % 2 ? GLD : T.lt)); if (j < 3) rect(-9 + j * 10, -44, 6, 6, lit(5, 'rgba(255,225,215,.14)', GLD)); } halo(2, -28, 44, on(4), 0.4); poly(wall(-52, 104, '#6b2340', '#26101d'), [-52, -16], [56, -16], [42, 12], [-42, 12]); line(1.4, GLD, [-49, -11], [53, -11]); c.restore();
      string(-134, 322, -4, 300, 20, 13); string(104, 330, 160, 342, 10, 15);
    }
    if (P(2)) { street(); for (let x = X0; x < X1; x += 15) line(1.5, '#6d3a52', [x, 501], [x, 483]); line(2, '#8a5068', [X0, 483], [X1, 483]); line(1.2, '#6d3a52', [X0, 491], [X1, 491]); stall(-176, 78, 1, 0); stall(-6, 76, 0, 1); stall(420, 78, 3, 2); [[-76, 4], [90, 2], [195, 3], [300, 5], [524, 1]].forEach(([x, i]) => lamp(x, i, 84)); for (const x of [134, 246, 356]) { box(c, x - 5, 502, 10, 13, 3, '#5d3047', EDG, 1); rect(x - 7, 500, 14, 4, '#8a5068'); } }
  } else { // Festival ground: the big wheel over the tents
    const cx = 195, cy = 246, R = 130, a = big > 0 && !calm ? n / 5200 : 0;
    if (P(0)) { far([16, 17, 12, 13]); bldg(-196, 298, 62, [16, 12], { roof: 1, balc: 1 }); bldg(-132, 276, 62, [17, 13], { roof: 3, arch: 1 }); bldg(-68, 318, 60, [12, 16], { roof: 2 }); bldg(-6, 336, 54, [16, 17], { roof: 1, balc: 1 }); bldg(342, 330, 54, [17, 16], { roof: 2, balc: 1 }); bldg(398, 314, 60, [13, 12], { roof: 1 }); bldg(460, 280, 62, [16, 17], { roof: 3, arch: 1 }); bldg(524, 302, 64, [12, 13], { roof: 2, balc: 1 }); halo(cx, cy, 190, big, 0.42); }
    if (P(1)) {
      for (const s of [-1, 1]) { line(6, '#5d3047', [cx + s * 74, 500], [cx, cy]); line(1.4, 'rgba(255,214,205,.28)', [cx + s * 77, 500], [cx, cy]); for (let j = 1; j < 6; j++) line(1.6, '#5d3047', [cx + s * 74 * j / 6, cy + (500 - cy) * j / 6], [cx + s * 74 * (j + 1) / 6 - s * 22, cy + (500 - cy) * (j + 0.7) / 6]); } line(3, '#5d3047', [cx - 45, 400], [cx + 45, 400]);
      for (let i = 0; i < 12; i++) { const q = a + i * PI / 6, q2 = q + PI / 6; line(1.5, big > 0 ? A(T.lt, 0.42) : 'rgba(255,214,205,.18)', [cx, cy], [cx + Math.cos(q) * R, cy + Math.sin(q) * R]); line(1, big > 0 ? A(T.lt, 0.28) : 'rgba(255,214,205,.11)', [cx + Math.cos(q) * R * 0.55, cy + Math.sin(q) * R * 0.55], [cx + Math.cos(q2) * (R - 16), cy + Math.sin(q2) * (R - 16)]); } c.strokeStyle = big > 0 ? A(T.lt, 0.45 + 0.4 * big) : 'rgba(255,214,205,.26)'; c.lineWidth = 3.4; circle(c, cx, cy, R); c.lineWidth = 1.5; circle(c, cx, cy, R - 16); circle(c, cx, cy, R * 0.55);
      for (let i = 0; i < 48; i++) { const q = a + i * PI / 24, g = big * (calm ? 0.9 : 0.55 + 0.45 * Math.sin(n / 150 - i * 0.8)); c.fillStyle = big > 0 ? A(i % 2 ? GLD : T.lt, g) : 'rgba(255,214,205,.18)'; dot(c, cx + Math.cos(q) * (R - 8), cy + Math.sin(q) * (R - 8), 2.3); if (i % 2) dot(c, cx + Math.cos(q) * R * 0.55, cy + Math.sin(q) * R * 0.55, 1.6); }
      for (let i = 0; i < 12; i++) { const q = a + i * PI / 6 - PI / 2, x = cx + Math.cos(q) * R, y = cy + Math.sin(q) * R, col = CLOTH[i % 3]; halo(x, y + 13, 28, on(i), 0.55); line(1.5, '#8a5068', [x, y], [x - 9, y + 8]); line(1.5, '#8a5068', [x, y], [x + 9, y + 8]); path([[x - 12, y + 9], [x, y + 1], [x + 12, y + 9]]); c.fillStyle = on(i) > 0 ? mix('#3d1828', col, 0.35 + 0.65 * on(i)) : '#4a2338'; c.fill(); rect(x - 9, y + 9, 18, 6, lit(i, 'rgba(255,225,215,.1)', GLD)); if (on(i) > 0) { c.fillStyle = '#2a0f1d'; dot(c, x - 3.5, y + 13, 2.2); dot(c, x + 3.5, y + 13, 2.2); } box(c, x - 11, y + 15, 22, 9, 3.5, on(i) > 0 ? mix('#3d1828', col, 0.35 + 0.65 * on(i)) : '#4a2338', 'rgba(255,255,255,.3)', 1); }
      for (const [q, f] of [[14, TRIM], [10.5, lit(19, 'rgba(255,225,215,.25)', GLD)], [4, '#a33550']]) { c.fillStyle = f; dot(c, cx, cy, q); } string(-70, 330, 48, 396, 22, 12, 1); string(48, 396, 148, 420, 16, 13, 1); string(242, 420, 342, 396, 16, 12, 1); string(342, 396, 460, 330, 22, 13, 1); string(-196, 352, -70, 330, 24, 13); string(460, 330, 590, 352, 24, 12);
    }
    if (P(2)) {
      street(); [[-180, 100, 15, 62], [-4, 104, 14, 66], [290, 104, 15, 66], [462, 104, 14, 62], [118, 154, 18, 84]].forEach(([x, w, i, h]) => { const top = 502 - h, mx = x + w / 2, lo = top + h * 0.34, m = Math.round(w / 13) | 1; halo(mx, 470, Math.min(74, w * 0.62), on(i), 0.5); const red = on(i) > 0 ? mix('#3d1828', LIT, 0.35 + 0.55 * on(i)) : '#5a2438', pale = on(i) > 0 ? mix('#3d1828', '#ffe3cf', 0.25 + 0.6 * on(i)) : '#6b4150'; for (let j = 0; j < m; j++) { const s = w / m, x1 = x + j * s, x2 = x1 + s, q = (v) => mx + (v - mx) * 0.9; c.fillStyle = j % 2 ? pale : red; path([[q(x1), lo], [q(x2), lo], [q(x2), 502], [q(x1), 502]]); c.fill(); c.beginPath(); c.moveTo(mx, top - 24); c.quadraticCurveTo(mx + (x1 - mx) * 0.45, lo - 12, x1, lo); c.arc(x1 + s / 2, lo, s / 2, PI, 0, true); c.quadraticCurveTo(mx + (x2 - mx) * 0.45, lo - 12, mx, top - 24); c.fill(); } rect(x + w * 0.05, lo + 7, w * 0.9, 5, 'rgba(30,8,18,.22)'); for (let j = 0; j <= m; j++) { c.fillStyle = lit(i, 'rgba(255,225,215,.25)', GLD); dot(c, x + j * w / m, lo + 1, 2); }
        const dw = w * 0.17, dy = 502 - h * 0.46; c.beginPath(); c.moveTo(mx, dy - 8); c.quadraticCurveTo(mx - dw * 0.5, 480, mx - dw, 502); c.lineTo(mx + dw, 502); c.quadraticCurveTo(mx + dw * 0.5, 480, mx, dy - 8); c.fillStyle = '#26101d'; c.fill(); c.fillStyle = lit(i, 'rgba(255,225,215,.08)', GLD); c.fill(); line(1.8, '#8a5068', [mx, top - 24], [mx, top - 44]); path([[mx, top - 44], [mx + 16, top - 39], [mx, top - 33]]); c.fillStyle = lit(i, 'rgba(255,225,215,.25)', '#ff8c9c'); c.fill(); });
      // the popcorn cart and the balloon seller's stand
      for (const [x, i] of [[107, 13], [406, 12], [-60, 12]]) { halo(x, 480, 26, on(i), 0.6, GLD); box(c, x - 11, 470, 22, 18, 2, lit(i, 'rgba(255,225,215,.1)', GLD), '#8a5068', 1.2); for (let j = 0; j < 7; j++) { c.fillStyle = on(i) > 0 ? '#fff1e0' : 'rgba(255,255,255,.14)'; dot(c, x - 8 + j * 2.7, 485 - j % 3 * 2, 2); } rect(x - 12, 488, 24, 13, on(i) > 0 ? '#b52c44' : '#5a2438'); awning(x - 14, 461, 28, 7, i, 7); c.fillStyle = '#8a5068'; dot(c, x - 6, 504, 4.4); dot(c, x + 7, 504, 4.4); }
      [[-76, 16], [88, 16], [302, 17], [448, 17]].forEach(([x, i]) => lamp(x + (x < 195 ? -4 : 4), i, 84));
    }
  }
  if (P(3)) crowd();
}
// The phone city: drag it sideways, tap the sky for a firework, or let it move on by itself.
function cityTall(canvas, opt = {}) {
  let t = FIRST + 7 * EACH, at = 0, pos = 0, held = false, drag = null, view = { V: TW, k: 1 }; const store = new Map(), kept = (ch, on, q, w, h, k, xa) => { const key = [ch, on, q, canvas.width, canvas.height].join(); let p = store.get(key); if (!p) { if (store.size > 5) { const old = store.keys().next().value; p = store.get(old); store.delete(old); } else p = document.createElement('canvas'); p.width = canvas.width; p.height = canvas.height; const o = p.getContext('2d'), r = canvas.width / w; o.setTransform(r * k, 0, 0, r * k, -xa * k * r, (h - TH * k) * r); tall(o, ch, (j) => j < on ? 1 : 0, 0, -1, true, q); } store.delete(key); store.set(key, p); return p; }; const show = watch(canvas); const shots = [], r = rng(99), stars = Array.from({ length: 84 }, () => [X0 + r() * (X1 - X0), 10 + r() * 300, 0.7 + r() * 1.2, r() * 6]);
  const api = mount(canvas, (c, w, h, dt) => {
    const calm = still(), k = Math.max(w / (X1 - X0), h / TH), V = w / k, xa = TW / 2 - V / 2; view = { V, k }; if (!held && !drag) t += dt; if (!drag) { pos = calm ? at : pos + (at - pos) * Math.min(1, dt / 170); if (Math.abs(at - pos) < 0.001) pos = at; }
    const tt = calm ? FULL + 900 : t, count = tt < FIRST ? 0 : Math.min(20, Math.floor((tt - FIRST) / EACH) + 1), now = calm ? 0 : t, cheer = tt - FULL - 500;
    c.save(); c.translate(-xa * k, h - TH * k); c.scale(k, k); const sky = c.createLinearGradient(0, 0, 0, 500); [[0, '#20121c'], [0.35, '#3a1730'], [0.72, '#7a2440'], [1, '#b83a50']].forEach((s) => sky.addColorStop(...s)); c.fillStyle = sky; c.fillRect(xa - 2, -60, V + 4, TH + 120);
    for (const s of stars) { c.fillStyle = A(WHITE, calm ? 0.5 : 0.35 + 0.35 * Math.sin(now / 800 + s[3])); dot(c, s[0], s[1], s[2]); } const mx = 318 - (pos - Math.round(pos)) * 40; glowAt(c, mx, 78, 74, [[0, 'rgba(255,214,200,.4)'], [1, 'rgba(255,214,200,0)']]); c.fillStyle = '#ffdccb'; dot(c, mx, 78, 23); c.fillStyle = 'rgba(190,90,90,.2)'; dot(c, mx - 7, 73, 5); dot(c, mx + 8, 84, 3.5);
    for (let i = 0; i < 4; i++) { const cw = V + 260, x = xa - 130 + ((i * 231 + now / 160 * (1 + i % 2 * 0.5)) % cw), y = 96 + i * 47 % 120; c.fillStyle = 'rgba(255,190,190,.055)'; for (const [a, b, q, e] of [[0, 0, 62, 9], [-26, 6, 44, 7], [30, 5, 50, 7], [6, -7, 30, 9]]) { c.beginPath(); c.ellipse(x + a, y + b, q, e, 0, 0, 2 * PI); c.fill(); } }
    const fire = (x, y, ms) => { c.save(); c.scale(2, 2); firework(c, x / 2, y / 2, ms, 1e9, 190); c.restore(); };
    if (cheer > 0 && !calm) [[90, 90, 0], [290, 120, 420], [190, 60, 900], [70, 170, 1400], [320, 60, 1900], [180, 130, 2500], [100, 70, 3100], [280, 90, 3600]].forEach(([x, y, d]) => fire(x, y, cheer - d));
    for (let i = Math.floor(pos); i <= Math.ceil(pos); i++) { const ch = ((i % 5) + 5) % 5, me = i === at, light = (j) => !me ? (i < at ? 1 : 0) : j < count - 1 ? 1 : j >= count ? 0 : calm ? 1 : (() => { const p = (tt - FIRST - (count - 1) * EACH) / 600; return p >= 1 ? 1 : Math.max(0, p * (0.6 + 0.4 * Math.sin(now / 28))); })(); c.save(); c.translate((i - pos) * V, 0); c.beginPath(); c.rect(xa, -60, V + 0.5, TH + 60); c.clip(); const lights = !me ? (i < at ? 20 : 0) : count, glow = me && count ? light(count - 1) : 1, ch2 = me ? cheer : -1;
      // What stands still is kept as pictures, one for each number of lights; the newest light fades in between two of them.
      for (const q of [0, 1, 2, 3]) if (q % 2) tall(c, ch, light, now, ch2, calm, q); else { const put = (m) => c.drawImage(kept(ch, m, q, w, h, k, xa), xa, TH - h / k, V, h / k); if (glow < 1) { put(lights - 1); c.globalAlpha = glow; } put(lights); c.globalAlpha = 1; } c.restore(); }
    for (const s of shots) s.t += dt; while (shots.length && shots[0].t > 1400) shots.shift(); for (const s of shots) fire(s.x, s.y, s.t - 300); c.restore();
    if (opt.tick) opt.tick(count, clamp((calm ? CITY : t) / CITY)); if (t >= CITY && !calm && dt && !drag && show.on) api.go(at + 1);
  });
  api.go = (n) => { at = n; t = 0; if (opt.change) opt.change(((n % 5) + 5) % 5); api.redraw(); }; api.step = (d) => api.go(at + d); api.pick = (ch) => api.go(at - ((at % 5) + 5) % 5 + ch); api.hold = (v) => { held = v; };
  const down = (e) => { drag = { x: e.clientX, y: e.clientY, pos }; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} }, move = (e) => { if (drag) { pos = drag.pos - (e.clientX - drag.x) / canvas.clientWidth; if (still()) api.redraw(); } };
  const up = (e) => { if (!drag) return; const d = e.clientX - drag.x, s = drag; drag = null; if (Math.abs(d) > 45) api.step(d < 0 ? 1 : -1); else { pos = Math.abs(d) < 8 ? at : pos; if (Math.abs(d) < 8 && Math.abs(e.clientY - s.y) < 8 && !still()) { const b = canvas.getBoundingClientRect(); shots.push({ x: TW / 2 + ((e.clientX - b.left) / b.width - 0.5) * view.V, y: Math.min(330, TH - (b.bottom - e.clientY) / view.k), t: 0 }); } api.redraw(); } }, off = () => { drag = null; api.redraw(); };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', off); return api;
}
// Small boards that take turns: one plays to its end, then the next one that is in sight.
function turns(list, boxes, change) {
  const seen = boxes.map(() => !window.IntersectionObserver), io = window.IntersectionObserver ? new IntersectionObserver((es) => es.forEach((e) => { seen[boxes.indexOf(e.target)] = e.intersectionRatio >= 0.6; }), { threshold: [0, 0.6, 1] }) : null; let at = -1, gap = 0;
  if (io) boxes.forEach((b) => io.observe(b));
  const timer = setInterval(() => {
    if (document.hidden) return; if (still()) { if (at >= 0) { list[at].rest(); at = -1; change(-1); } return; }
    if (at >= 0 && list[at].busy) { if (seen[at]) { gap = 3; return; } list[at].rest(); gap = 0; } if (gap-- > 0) return;
    for (let j = 1; j <= list.length; j++) { const k = (at + j) % list.length; if (seen[k]) { at = k; list[k].start(); change(k); return; } }
    if (at >= 0) { at = -1; change(-1); }
  }, 150);
  return { stop() { clearInterval(timer); io && io.disconnect(); } };
}
// Screens side by side, one at a time: swipe or drag them, or let them move on by themselves.
function swiper(box, opt) {
  let i = 0, left = opt.every, drag = null, held = false, last = performance.now(), busy = 0; const show = watch(box), n = () => box.children.length, wide = () => box.scrollWidth > box.clientWidth + 8;
  const go = (k, soft = true) => { i = (k + n()) % n(); left = opt.every; busy = performance.now() + 700; box.scrollTo({ left: i * box.clientWidth, behavior: soft && !still() ? 'smooth' : 'auto' }); opt.change(i); };
  const timer = setInterval(() => { const now = performance.now(), d = now - last; last = now; if (held || drag || !show.on || still() || !wide() || document.hidden) return; if ((left -= d) <= 0) go(i + 1); }, 200);
  const scrolled = () => { if (drag || performance.now() < busy || !box.clientWidth) return; const k = Math.round(box.scrollLeft / box.clientWidth); if (k !== i && k < n()) { i = k; left = opt.every; opt.change(i); } };
  const down = (e) => { left = opt.every; if (e.pointerType === 'mouse' && wide()) { drag = { x: e.clientX, from: box.scrollLeft }; box.style.scrollSnapType = 'none'; try { box.setPointerCapture(e.pointerId); } catch (_) {} } }, move = (e) => { if (drag) box.scrollLeft = drag.from - (e.clientX - drag.x); }, up = (e) => { if (!drag) return; const d = e.clientX - drag.x; drag = null; go(Math.max(0, Math.min(n() - 1, i + (d < -40 ? 1 : d > 40 ? -1 : 0)))); setTimeout(() => { box.style.scrollSnapType = ''; }, 600); };
  const ev = { scroll: scrolled, pointerdown: down, pointermove: move, pointerup: up, pointercancel: up }; for (const k in ev) box.addEventListener(k, ev[k], { passive: true });
  return { go, hold(v) { held = v; }, stop() { clearInterval(timer); show.stop(); for (const k in ev) box.removeEventListener(k, ev[k]); } };
}

// The lit city with its fireworks, for the card after the last level.
function party(canvas) { let t = 0; return mount(canvas, (c, w, h, dt) => { t += dt; const k = Math.max(w / 340, h / 150); c.save(); c.translate((w - 340 * k) / 2, h - 150 * k); c.scale(k, k); drawTown(c, 0, 20, -1e6, still() ? 1 : t + 1, t, still()); c.restore(); }); }
// Small lights that drift and twinkle behind the title, like in the game's menus.
function sparks(canvas, n) {
  const r = rng(7), all = Array.from({ length: n }, () => [r(), r(), 1 + r() * 2.2, r() * 6, 0.4 + r()]); let t = 0;
  return mount(canvas, (c, w, h, dt) => { t += dt; for (const [x, y, s, p, v] of all) { const a = still() ? 0.5 : 0.5 + 0.5 * Math.sin(t / 900 * v + p), px = ((x + t * 0.000004 * v) % 1) * w, py = (((y - t * 0.000009 * v) % 1) + 1) % 1 * h; c.fillStyle = A(WHITE, 0.85 * a); dot(c, px, py, s * (0.6 + 0.4 * a)); glowAt(c, px, py, s * 5, [[0, A(WHITE, 0.3 * a)], [1, A(WHITE, 0)]]); } });
}

// ---- The game's screens, playing by themselves ----
const glass = (c, x, y, w, h, boss, r = h / 2) => { if (boss) box(c, x, y, w, h, r, 'rgba(255,255,255,.1)', 'rgba(255,255,255,.18)'); else { c.save(); c.shadowColor = 'rgba(150,40,60,.22)'; c.shadowBlur = 10; c.shadowOffsetY = 3; const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#fff0e8'); box(c, x, y, w, h, r, g); c.restore(); } };
const shade = (c, x, y, w, h, stops, across) => { const g = c.createLinearGradient(x, y, across ? x + w : x, across ? y : y + h); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
function backdrop(c, w, h, boss) {
  if (boss) { const g = c.createRadialGradient(w / 2, h * 0.15, 0, w / 2, h * 0.15, Math.max(w, h)); g.addColorStop(0, '#3d0e1a'); g.addColorStop(0.55, '#1e0509'); g.addColorStop(1, '#0f0206'); c.fillStyle = g; c.fillRect(0, 0, w, h); return; }
  c.fillStyle = shade(c, 0, 0, w, h, ['#ffd6bb', '#ffb79f', '#ff9aa6']); c.fillRect(0, 0, w, h); glowAt(c, w * 0.06, h, w, [[0, '#ff7f9c'], [1, 'rgba(255,127,156,0)']]); glowAt(c, w * 0.88, h * 0.06, w * 0.8, [[0, '#fff3e6'], [1, 'rgba(255,243,230,0)']]);
}
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
const mark = (c, x, y, s, boss, size) => { c.save(); c.translate(x, y); c.scale(size / 72, size / 72); c.strokeStyle = c.fillStyle = boss ? '#c09098' : INK; c.lineWidth = 4.4; orbit(c, s); c.stroke(); ball(c, s); c.fill(); c.restore(); };
function screen(canvas, kind) {
  const boss = kind !== 'phone', n = { phone: 59, tablet: 97, boss: 93, upright: 97 }[kind], up = kind === 'upright', W = kind === 'tablet' ? 1280 : up ? 600 : 400, H = kind === 'tablet' ? 800 : up ? 860 : 745; let play, plan, at, t, end, ends, total;
  const begin = () => { const pz = level(n); play = new Play(pz, { leaks: boss }, boss ? BOSS : DAY); plan = play.g.plan(); at = 0; t = 0; end = 0; total = plan.length; ends = Math.ceil((10 + 2.5 * pz.par) / 5) * 5000; };
  const beat = 430; begin(); if (still()) { play.ready = false; plan.splice(0, total * 0.7 | 0).forEach((m) => play.g.tap(...m)); play.ready = true; for (let i = 0; i < 60; i++) play.g.step(16); }
  return mount(canvas, (c, w, h, dt) => {
    const k = w / W; c.save(); c.scale(k, h / H); t += dt; const g = play.g, pz = g.pz; play.w = W; play.h = H;
    if (dt) { while (at < plan.length && t > 1100 + at * beat) g.tap(...plan[at++]); if (g.won) { end += dt; if (end > 4200) { begin(); } } }
    const ink = boss ? WHITE : INK, soft = boss ? 'rgba(255,255,255,.65)' : '#8a3a52', order = [0, 1].sort((a, b) => g.sources[a] % pz.w - g.sources[b] % pz.w), left = ends - Math.min(t, 1100 + total * beat), movesLeft = Math.ceil(pz.par * (boss ? 1.4 : 1.6) + 2) - g.moves; backdrop(c, W, H, boss);
    if (kind === 'tablet') {
      play.step(dt); const cell = Math.min(140, (H - 128 - 30) / pz.h); play.place(cell, (W - cell * pz.w) / 2, 112 + (H - 112 - 24 - cell * pz.h) / 2); play.draw(c);
      const y = 16; box(c, 82, y, 126, 64, 32, shade(c, 0, y, 0, 64, ['#f07a8a', LIT, LIT])); text(c, 'BOSS', 106, y + 25, 11, 'rgba(255,255,255,.8)', 'left', 700, 1.2); text(c, 'Level ' + n, 106, y + 48, 22, '#fff3e6');
      glass(c, 220, y, 260, 64, 1); c.fillStyle = shade(c, 0, y, 0, 64, ['#ff8a5b', LIT]); dot(c, 252, y + 32, 22); icon(c, 'Bolt', 252, y + 32, 20, WHITE); text(c, 'POWER', 286, y + 30, 11, soft, 'left', 700, 1.2); text(c, '/ ' + g.total, 458, y + 31, 14, soft, 'right', 600); text(c, String(g.lit), 424, y + 31, 20, ink, 'right'); box(c, 286, y + 40, 172, 8, 4, 'rgba(255,255,255,.14)'); if (g.lit) box(c, 286, y + 40, Math.max(8, 172 * g.lit / g.total), 8, 4, shade(c, 286, 0, 172, 0, ['#ff8a5b', LIT], 1));
      glass(c, 492, y, 536, 64, 1); [['fwd', LIT, movesLeft, '', 'MOVES'], ['Star', LIT, pz.par, '', 'PAR'], ['Heart', '#ff4d64', 3, '/3', 'LIVES'], ['fuse', GOLD, 3, '/3', 'FUSES']].forEach(([ic, col, v, of, name], i) => { const x = 510 + i * 132; if (i) { c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x - 14, y + 16, 1, 32); } c.fillStyle = 'rgba(255,255,255,.1)'; dot(c, x + 18, y + 32, 18); icon(c, ic, x + 18, y + 32, 18, col); text(c, String(v), x + 46, y + 33, i ? 20 : 25, ink); if (of) text(c, of, x + 59, y + 33, 14, soft, 'left', 600); text(c, name, x + 46, y + 49, 10, soft, 'left', 700, 1.2); });
      glass(c, 1040, y, 148, 64, 1); c.fillStyle = 'rgba(255,255,255,.1)'; dot(c, 1072, y + 32, 18); icon(c, 'clock', 1072, y + 32, 20, GOLD); text(c, clock(left), 1100, y + 35, 24, ink); text(c, 'TIME', 1100, y + 50, 10, soft, 'left', 700, 1.2);
      order.forEach((s, i) => { const x = i ? W - 80 : 16, py = 190, lim = pz.limits[s], load = g.load[s], over = g.over(s); box(c, x, py, 64, 270, 32, '#3a1722', 'rgba(255,255,255,.18)'); mark(c, x + 32, py + 29, s, true, 38); box(c, x + 10, py + 58, 44, 133, 10, 'rgba(255,255,255,.14)'); if (load) { const hh = 133 * Math.min(1, load / lim); box(c, x + 10, py + 191 - hh, 44, hh, 10, over ? '#ff8a2b' : LIT); } icon(c, 'Bulb', x + 15, py + 212, 15, LIT); text(c, load + '/' + lim, x + 25, py + 219, 19, ink); text(c, over ? load - lim + ' over' : load === lim ? 'Full' : lim - load + ' free', x + 32, py + 243, 12, ink, 'center', 500); });
      const btn = (x, yy, ic, main) => { c.fillStyle = main ? shade(c, 0, yy - 32, 0, 64, ['#ff8a98', '#ff4d64', '#ff4d64']) : 'rgba(255,255,255,.12)'; dot(c, x, yy, 32); c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 1; circle(c, x, yy, 31.5); icon(c, ic, x, yy, 28, '#fff3e6'); }; btn(48, 596, 'back'); btn(48, 674, 'sound'); btn(48, 752, 'info'); btn(W - 48, 674, 'restart'); btn(W - 48, 752, 'undo', 1);
      play.fx.draw(c, g.t, W, H); if (g.won) { const a = clamp(end / 300); c.globalAlpha = a; box(c, W / 2 - 170, H / 2 - 52, 340, 104, 52, '#fff3ec'); text(c, 'Boss beaten!', W / 2, H / 2 + 4, 34, INK, 'center'); for (let i = 0; i < 3; i++) { const z = clamp((end - 250 - i * 180) / 260); icon(c, 'Star', W / 2 + (i - 1) * 34, H / 2 + 28, 28 * (z < 1 ? z * 1.2 : 1), '#f6b41e'); } c.globalAlpha = 1; }
    } else {
      const red = boss ? '#ff8a96' : LIT, disc = boss ? 'rgba(255,255,255,.12)' : '#fff', fg = boss ? '#fff' : '#7a1c2e', well = boss ? 'rgba(255,255,255,.14)' : 'rgba(59,32,51,.14)', my = boss ? 131 : 105, cell = up ? 74 : boss ? 59.5 : 58.5, cw = up ? 520 : 372, L = (W - cw) / 2, E = L + cw, M = W / 2, half = (cw - 12) / 2, mid = (L + 46 + M - 31) / 2, mid2 = (M + 31 + E - 46) / 2; play.step(dt); play.place(cell, (W - cell * pz.w) / 2, up ? 196 : boss ? 190 : 152); play.draw(c);
      glass(c, L, 17, cw, 52, boss); c.fillStyle = disc; dot(c, L + 26, 43, 20); dot(c, E - 26, 43, 20); icon(c, 'back', L + 26, 43, 19, fg, 2.2); icon(c, 'sound', E - 26, 43, 19, fg);
      icon(c, 'Bolt', mid - 17, 40, 11, LIT); text(c, g.lit + '/' + g.total, mid - 8, 45, 15, ink); box(c, mid - 24, 51, 45, 4, 2, well); if (g.lit) box(c, mid - 24, 51, 45 * g.lit / g.total, 4, 2, boss ? LIT : '#c11f3a'); text(c, String(movesLeft), mid2, 42, 16, red, 'center'); text(c, 'moves left', mid2, 57, 11.5, boss ? '#d8b9c1' : '#6e4257', 'center', 400);
      c.save(); c.shadowColor = boss ? 'rgba(232,54,79,.7)' : 'rgba(122,28,46,.4)'; c.shadowBlur = boss ? 16 : 8; c.fillStyle = shade(c, 170, 12, 60, 60, boss ? ['#ff5a70', LIT, '#a3213a'] : ['#8f2036', '#7a1c2e']); dot(c, M, 43, 31); c.restore(); c.strokeStyle = WHITE; c.lineWidth = 3; circle(c, M, 43, 30); text(c, boss ? 'BOSS' : 'LEVEL', M, 32, 8.5, '#ffd6dc', 'center', 400, 1); text(c, String(n), M, 55, 22, WHITE, 'center', 900);
      if (boss) { glass(c, L, 82, 80, 38, 1); glass(c, E - 217, 82, 125, 38, 1); glass(c, E - 84, 82, 84, 38, 1); for (let i = 0; i < 3; i++) icon(c, 'fuse', E - 194 + i * 21, 101, 17, '#ffb020'); text(c, 'fuses', E - 138, 106, 14, '#d8b9c1', 'left', 400); icon(c, 'clock', E - 61, 101, 16, WHITE); text(c, clock(left), E - 45, 107, 16, WHITE); } else text(c, 'SPARK CITY', M, 91, 11, '#7a1c2e', 'center', 600, 1.2); for (let i = 0; i < 3; i++) icon(c, 'Heart', L + 21 + i * 19, boss ? 101 : 87, 16, LIT);
      order.forEach((s, i) => { const x = i ? L + half + 12 : L, bar = half - 114, lim = pz.limits[s], y = my + 19.5; glass(c, x, my, half, 39, boss); mark(c, x + 21, y, s, boss, 28); if (!lim) text(c, 'No limit', x + half / 2 + 14, y + 4.5, 13, ink, 'center', 500); else { box(c, x + 47, y - 7.5, bar, 15, 6, well); if (g.load[s]) box(c, x + 47, y - 7.5, bar * Math.min(1, g.load[s] / lim), 15, 6, g.over(s) ? '#ff8a2b' : LIT); icon(c, 'Bulb', x + half - 52, y, 17, LIT); text(c, g.load[s] + '/' + lim, x + half - 42, y + 6.5, 18, ink); } });
      [['undo', M - 77], ['restart', M], [boss ? 'info' : 'bulb', M + 77]].forEach(([ic, x]) => { glass(c, x - 27, H - 63, 54, 54, boss); icon(c, ic, x, H - 36, 24, fg); }); if (!boss) { c.fillStyle = '#7a1c2e'; dot(c, M + 98, H - 56, 9); text(c, '3', M + 98, H - 52, 11, WHITE, 'center'); } play.fx.draw(c, g.t, W, H);
    } c.restore();
  });
}
// The card after a beaten boss: the city, its fireworks and the stars.
function winCard(canvas) {
  const W = 400, H = 745, fx = new Fx(); let t = still() ? 4000 : 0, rain = 0;
  return mount(canvas, (c, w, h, dt) => {
    c.save(); c.scale(w / W, h / H); t += dt; if (t > 14000) t = 0; backdrop(c, W, H, true); if (t > 900 && t - rain > 2600) { rain = t; fx.rain(34, W, H, [LIT, WHITE, INK]); } if (t < rain) rain = 0;
    const x = 10, y = 120, cw = 380, th = cw * 150 / 340; c.save(); box(c, x, y, cw, H - y - 8, 28); c.clip(); c.fillStyle = shade(c, 0, y, 0, H - y, ['#fff3ec', '#ffe4db']); c.fillRect(x, y, cw, H); c.translate(x, y); c.scale(cw / 340, cw / 340); drawTown(c, 1, t < 500 ? 19 : 20, t < 500 ? -1e6 : 500, t - 1000, t, still()); c.restore();
    const sy = y + th; box(c, 134, sy - 22, 132, 44, 22, WHITE, '#ffd6bb'); for (let i = 0; i < 3; i++) { const z = clamp((t - 900 - i * 220) / 260); icon(c, 'Star', 200 + (i - 1) * 37, sy, 25 * (z < 1 ? z * 1.25 : 1), '#f6b41e'); }
    text(c, 'Boss beaten!', 200, sy + 64, 29, INK, 'center'); text(c, 'Level 40 · Spark City boss', 200, sy + 87, 14.5, '#5e3448', 'center', 400); box(c, 105, sy + 100, 190, 26, 13, '#f9dfb4'); icon(c, 'Bulb', 124, sy + 113, 14, '#8a5a00'); text(c, 'GOLDEN BULB EARNED', 134, sy + 117.5, 12, '#8a5a00', 'left', 700, 0.5);
    const q = sy + 140; box(c, 30, q, 340, 84, 20, 'rgba(255,255,255,.6)', WHITE); [['Bolt', '35', '/35', 'MOVES'], ['clock', '1:29', '', 'TIME'], ['fuse', '3', '/3', 'FUSES'], ['Heart', '3', '/3', 'LIVES']].forEach(([ic, v, of, l], i) => { const z = 72 + i * 85; icon(c, ic, z, q + 20, 15, '#c11f3a'); c.font = font(21); const a = c.measureText(v).width; c.font = font(13, 600); const b = c.measureText(of).width; text(c, v, z - (a + b) / 2, q + 53, 21, INK); text(c, of, z - (a + b) / 2 + a, q + 53, 13, '#5e3448', 'left', 600); text(c, l, z, q + 71, 10, '#5e3448', 'center', 600, 1); });
    box(c, 30, q + 98, 290 * clamp((t - 1200) / 900), 8, 4, shade(c, 30, 0, 290, 0, ['#ffc64d', '#f09a1e'], 1)); text(c, 'At par', 370, q + 107, 14, '#5e3448', 'right', 500); const b = q + 128; box(c, 30, b, 340, 50, 25, shade(c, 30, 0, 340, 0, ['#7a1c2e', '#a51f38'], 1)); text(c, 'Next level', 195, b + 31, 16, WHITE, 'center', 600); icon(c, 'fwd', 250, b + 25, 15, WHITE, 2.4); for (const [l, ic, bx] of [['Replay', 'restart', 30], ['All levels', 'grid', 205]]) { box(c, bx, b + 60, 165, 46, 23, WHITE); icon(c, ic, bx + 42, b + 83, 17, '#7a1c2e'); text(c, l, bx + 58, b + 88.5, 15.5, INK, 'left', 600); }
    fx.step(dt, H); fx.draw(c, t, W, H); c.restore();
  });
}
// Parts of the page rise a little as they come into view. Without support, or with less movement, they are simply there.
function rise(root) {
  if (still() || !window.IntersectionObserver || !root.animate) return () => {}; const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; io.unobserve(e.target); [...(e.target.dataset.rise === 'kids' ? e.target.children : [e.target])].forEach((el, i) => el.animate([{ opacity: 0.45, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: i * 70, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })); }), { threshold: 0.05 });
  root.querySelectorAll('[data-rise]').forEach((e) => io.observe(e)); return () => io.disconnect();
}
window.Spark = { scene, turns, level, levelBoard, city, cityTall, swiper, party, watch, sparks, screen, winCard, rise, still, Game, SCENES, DAY, BOSS, FULL };
})();
