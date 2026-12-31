// Where is the hand? The webcam sees the wrist (true place, but late and blurred in a swing); the phone's motion sensor feels every move at once but drifts.
// Metres. X right and Y up as the player sees them, facing the screen. Times are the PC's clock in ms.
const FOLLOW = (() => {
const mul = (a, b) => [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const axis = (x, y, z, r) => { const s = Math.sin(r / 2); return [x*s, y*s, z*s, Math.cos(r / 2)]; }, inv = (q) => [-q[0], -q[1], -q[2], q[3]], rot = (q, v) => mul(mul(q, [...v, 0]), inv(q)).slice(0, 3);
const D = Math.PI / 180, UP = axis(1, 0, 0, -Math.PI / 2), pose = (a, b, g) => mul(UP, mul(mul(axis(0, 0, 1, a*D), axis(1, 0, 0, b*D)), axis(0, 1, 0, g*D)));
const ARM = [0, 0.1, 0]; // from the wrist to the middle of the phone, in the phone's own directions

// Wrist place from the body points. Metres per pixel comes from the body's own size, learned slowly so it does not shake the hand.
class Wrist { constructor() { this.left = false; this.scale = 0; }
  read(m) { if (!m.body || !m.solid) return null; const A = m.body.map((p) => [p[0] * m.w, p[1] * m.h, p[2]]), B = m.solid, use = [0, 11, 12, 13, 14, 15, 16, 23, 24].filter((i) => A[i][2] > 0.6); if (use.length < 4) return null;
    const mean = (V, k) => use.reduce((s, i) => s + V[i][k], 0) / use.length, a = [mean(A, 0), mean(A, 1)], b = [mean(B, 0), mean(B, 1)]; let n = 0, d = 0; for (const i of use) for (const k of [0, 1]) { n += (A[i][k] - a[k]) * (B[i][k] - b[k]); d += (B[i][k] - b[k]) ** 2; }
    const s = n / d; if (!(s > 20)) return null; this.scale = this.scale ? this.scale + (s - this.scale) * 0.03 : s;
    const p = A[this.left ? 15 : 16]; if (p[2] < 0.4 || p[0] < 0 || p[1] < 0 || p[0] > m.w || p[1] > m.h) return null;
    return { p: [(m.w / 2 - p[0]) / this.scale, (m.h / 2 - p[1]) / this.scale], sure: p[2], px: [p[0], p[1]], fine: Math.max(0.004, 2.5 / this.scale), // a wrist outside the picture is reported at its edge, with full confidence: there the number only means "at least this far"
      out: [p[0] < 0.07 * m.w ? 1 : p[0] > 0.93 * m.w ? -1 : 0, p[1] < 0.07 * m.h ? 1 : p[1] > 0.93 * m.h ? -1 : 0] }; } }

// One guess of the camera's delay and of its size error, with its own running estimate of place, speed and sensor error for X and Y.
const START = () => [[4e-4,0,0],[0,1,0],[0,0,0.02]];
class Hand {
  constructor() { this.imu = []; this.bank = []; for (let l = -60; l <= 260; l += 20) this.bank.push({ lag: l, st: null, e: 0 }); this.pick = this.bank.findIndex((o) => o.lag === 60);
    // An arm stretched towards a near camera looks bigger than the body it is measured by, so camera metres are not the sensor's metres. size: how many times bigger.
    this.sizes = [0.7, 0.85, 1, 1.2, 1.45, 1.75, 2.1, 2.5].map((k) => ({ k, st: null, e: 0 })); this.size = 1; this.yaw = 0; this.seenAt = -1e9; this.n = 0; this.off = 0; this.sensor = true; this.blindFor = 450; this.calm = true; this.shown = null; }
  forget() { for (const o of [...this.bank, ...this.sizes]) o.st = null; this.shown = null; }
  // q: phone to gravity frame with free heading, a: true acceleration in the phone's directions
  motion(t, q, a) { const h = mul(axis(0, 1, 0, -this.yaw), q), w = rot(h, a), last = this.imu[this.imu.length - 1]; if (last && t <= last.t) t = last.t + 0.1; this.imu.push({ t, a: w, arm: rot(h, ARM) }); if (this.imu.length > 120) this.imu.shift(); }
  at(t, k) { const u = this.imu; let i = u.length - 1; if (i < 0) return [0, 0, 0]; while (i > 0 && u[i - 1].t > t) i--; if (!i || t >= u[i].t) return u[i][k]; const p = u[i - 1], n = u[i], f = (t - p.t) / (n.t - p.t); return p[k].map((v, j) => v + (n[k][j] - v) * f); }
  carry(st, to, k = this.size) { let { t } = st; const p = [...st.p], v = [...st.v], bias = [...st.bias], P = st.P.map((m) => m.map((r) => [...r]));
    while (t < to) { const n = Math.min(to, t + 8), dt = (n - t) / 1000, a = this.sensor ? this.at((t + n) / 2, 'a') : [0, 0];
      for (let i = 0; i < 2; i++) { const c = this.sensor ? a[i] * k - bias[i] : 0; p[i] += v[i] * dt + c * dt * dt / 2; v[i] += c * dt; const F = [[1, dt, -dt*dt/2], [0, 1, -dt], [0, 0, 1]], N = F.map((r) => [0,1,2].map((j) => r[0]*P[i][0][j] + r[1]*P[i][1][j] + r[2]*P[i][2][j])); P[i] = N.map((r) => F.map((f) => r[0]*f[0] + r[1]*f[1] + r[2]*f[2])); const s = this.sensor ? 1.2 + 0.25 * Math.abs(c) : 14; P[i][1][1] += s * s * dt * 0.02; P[i][2][2] += 0.004 * dt; }
      t = n; } return { p, v, bias, P, t }; }
  // One webcam picture that arrived at time t and showed the wrist at z.
  sight(t, z, sure, fine = 0.008, out = [0, 0]) { let far = 0; const lag = this.lag;
    for (const o of [...this.bank, ...this.sizes]) { const k = o.k || this.size, tc = t - (o.lag ?? lag), arm = this.at(tc, 'arm'), m = [z[0] + arm[0] * k, z[1] + arm[1] * k]; if (!o.st || tc - o.st.t > 600) { o.st = { p: m, v: [0, 0], bias: [0, 0], t: tc, P: [START(), START()] }; continue; } if (tc <= o.st.t) continue;
      const st = this.carry(o.st, tc, k), y = [m[0] - st.p[0], m[1] - st.p[1]], e = Math.hypot(out[0] ? 0 : y[0], out[1] ? 0 : y[1]); o.e = o.e * 0.992 + Math.min(e, 0.08) ** 2; if (o === this.bank[this.pick]) far = e;
      const speed = Math.hypot(...st.v), r0 = (fine + 0.012 * speed) ** 2 / Math.max(sure, 0.3) ** 2; for (let i = 0; i < 2; i++) { const r = out[i] && out[i] * y[i] < 0 ? 0.15 ** 2 : r0, P = st.P[i], S = P[0][0] + r, K = [P[0][0] / S, P[1][0] / S, P[2][0] / S]; st.p[i] += K[0] * y[i]; st.v[i] += K[1] * y[i]; st.bias[i] = Math.max(-0.8, Math.min(0.8, st.bias[i] + K[2] * y[i])); st.P[i] = P.map((row, a) => row.map((v, c) => v - K[a] * P[0][c])); } o.st = st; }
    this.off = far > 0.25 ? this.off + 1 : 0; if (this.off > 4) { this.forget(); this.off = 0; } // far from the guess for a while: start again there
    this.seenAt = t; if (++this.n > 40 && this.sensor) { const best = (v) => v.reduce((a, o, i) => o.e < v[a].e ? i : a, 0), b = best(this.bank), now = this.bank[this.pick].e; if (this.bank[b].e < now * 0.88 && now > 0.002) this.pick = b;
      // Size moves a little at a time towards the guess that was surprised least.
      const c = this.sizes[best(this.sizes)], near = this.sizes.reduce((a, o) => Math.abs(o.k - this.size) < Math.abs(a.k - this.size) ? o : a); if (c !== near && c.e < near.e * 0.9 && near.e > 0.002) this.size += (c.k - this.size) * 0.04; } }
  // For drawing. A resting hand is held still, a moving one is passed on at once: the known speed carries the shown place along, and only its error is eased out.
  show(t, ahead = 0) { const o = this.now(t, ahead); if (!o) { this.shown = null; return null; } const dt = this.shown ? (t - this.shown.t) / 1000 : 1; if (dt > 0.2 || !this.calm) { this.shown = { t, p: o.p, v: Math.hypot(...o.v) }; return o; }
    const S = this.shown, far = Math.hypot(o.p[0] - S.p[0], o.p[1] - S.p[1]), v = S.v + (Math.hypot(...o.v) - S.v) * (1 - Math.exp(-dt / 0.03)), go = Math.max(0, Math.min(1, (v - 0.06) / 0.25)), rate = 4 + 45 * go + 500 * Math.max(0, far - 0.02), k = 1 - Math.exp(-dt * rate); S.p = S.p.map((q, i) => { const n = q + o.v[i] * dt * go; return n + (o.p[i] - n) * k; }); S.t = t; S.v = v; return { ...o, p: S.p }; }
  get lag() { return this.bank[this.pick].lag; }
  // ahead: ms to look forward, to make up for the screen's own delay.
  now(t, ahead = 0) { const o = this.bank[this.pick]; if (!o.st) return null; const blind = t - this.seenAt, last = this.imu.length ? this.imu[this.imu.length - 1].t : t, s = this.carry(o.st, Math.max(o.st.t, Math.min(t + ahead, this.seenAt + this.blindFor, last + 40 + ahead))), arm = this.at(t, 'arm'); return { p: [s.p[0] - arm[0] * this.size, s.p[1] - arm[1] * this.size], v: s.v, blind }; }
}
return { Hand, Wrist, mul, axis, inv, rot, pose, ARM };
})();
if (typeof module !== 'undefined') module.exports = FOLLOW;
