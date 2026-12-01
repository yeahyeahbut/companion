/* Who Gets the AI Work? — simulation core.
   A fictional 400-person software firm. Every number on the page comes from this file.
   The simulated truth (b) is set by the reader; each design is run on many simulated
   firms with the same structure, and the page reports the average estimate and its spread. */
"use strict";

/* ---------- random numbers (seeded, reproducible) ---------- */
function rng(seed) {
  let a = seed >>> 0;
  const u = () => {                       // mulberry32
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  const n = () => {                       // standard normal, Box-Muller
    if (spare !== null) { const s = spare; spare = null; return s; }
    let x = 0, y = 0;
    while (x === 0) x = u();
    y = u();
    const r = Math.sqrt(-2 * Math.log(x));
    spare = r * Math.sin(2 * Math.PI * y);
    return r * Math.cos(2 * Math.PI * y);
  };
  return { u, n };
}

/* ---------- the firm ---------- */
const FIRM = {
  n: 400,
  groups: [
    { key: "tech",  label: "Engineering, product and design",     n: 140, women: 38 },
    { key: "impl",  label: "Implementation and customer success",  n: 160, women: 104 },
    { key: "other", label: "Sales, marketing and corporate",       n: 100, women: 52 },
  ],
};
FIRM.women = FIRM.groups.reduce((s, g) => s + g.women, 0);          // 194

/* The roster is fixed: who works where, and their gender. */
function buildRoster() {
  const R = [];
  FIRM.groups.forEach(g => {
    for (let i = 0; i < g.n; i++) R.push({ fn: g.key, woman: i < g.women });
  });
  return R;
}
const ROSTER = buildRoster();

/* ---------- the structural equations ----------
   A   ability, N(0,1), unrelated to gender or function
   P   prior performance rating = A + noise (what the firm's records hold)
   H   high-potential flag: the top 20% on 0.8A + 0.6[tech] + noise (the firm's forecast)
   vol volunteers for the pilot when 0.6A + noise > 0.3 (about four in ten)
   O   measured output = 0.5A + delta*D + noise
   p   promotion probability = 0.15 + 0.04A + 0.10H + 0.05[tech] + 0.10(O - 0.5A) + direct*D
   World "visibility":   direct = b, delta = 0  (the work puts you in front of the people who promote)
   World "augmentation": direct = 0, delta = b / 0.10  (the work raises output, and output is rewarded)
   Either way the total effect of the AI work on promotion is b.                         */
const PAR = { base: 0.15, a: 0.04, h: 0.10, tech: 0.05, out: 0.10, hTop: 0.20 };

function drawPeople(r) {
  const P = ROSTER.map(x => {
    const A = r.n();
    const tech = x.fn === "tech" ? 1 : 0;
    return {
      fn: x.fn, woman: x.woman, tech, A,
      P: A + 0.6 * r.n(),
      hs: 0.8 * A + 0.6 * tech + 0.6 * r.n(),
      vol: 0.6 * A + r.n() > 0.3,
      oe: r.n(),                       // output noise
      ai: 0.5 * A + 1.2 * tech + 0.8 * r.n(),   // current AI proficiency: higher in technical roles
    };
  });
  const cut = quantile(P.map(p => p.hs), 1 - PAR.hTop);
  P.forEach(p => { p.H = p.hs >= cut ? 1 : 0; });
  return P;
}

function promoProb(p, D, b, world) {
  const direct = world === "visibility" ? b : 0;
  const delta = world === "augmentation" ? b / PAR.out : 0;
  const O = 0.5 * p.A + delta * D + p.oe;
  const pr = PAR.base + PAR.a * p.A + PAR.h * p.H + PAR.tech * p.tech
           + PAR.out * (O - 0.5 * p.A) + direct * D;
  return { pr: Math.min(0.97, Math.max(0.01, pr)), O };
}

/* ---------- allocation rules ---------- */
function topK(people, score, k) {
  return people.map((p, i) => ({ i, s: score(p) })).sort((x, y) => y.s - x.s).slice(0, k).map(x => x.i);
}
function allocate(people, rule, k, r) {
  const D = new Array(people.length).fill(0);
  let idx = [];
  if (rule === "status")        idx = topK(people, p => 1.5 * p.H + 0.8 * p.tech + 0.3 * p.A + 0.5 * r.n(), k);
  else if (rule === "rating")   idx = topK(people, p => p.P, k);
  else if (rule === "proficiency") idx = topK(people, p => p.ai, k);
  else if (rule === "lottery") {
    const vols = shuffle(people.map((p, i) => i).filter(i => people[i].vol), r);
    idx = vols.slice(0, Math.min(k, vols.length));
  } else if (rule === "proportional") {
    FIRM.groups.forEach(g => {
      const ids = shuffle(people.map((p, i) => i).filter(i => people[i].fn === g.key), r);
      idx = idx.concat(ids.slice(0, Math.round(g.n * k / FIRM.n)));
    });
  } else if (rule === "random") idx = shuffle(people.map((p, i) => i), r).slice(0, k);
  idx.forEach(i => { D[i] = 1; });
  return D;
}

/* ---------- small statistics helpers ---------- */
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r.u() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function mean(a) { return a.reduce((s, x) => s + x, 0) / a.length; }
function quantile(a, q) { const s = a.slice().sort((x, y) => x - y); const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); }
/* OLS by the normal equations; returns the coefficient on column 1 (the treatment) */
function olsCoef(y, X) {
  const k = X[0].length, XtX = Array.from({ length: k }, () => new Array(k).fill(0)), Xty = new Array(k).fill(0);
  for (let r = 0; r < y.length; r++) {
    const x = X[r];
    for (let i = 0; i < k; i++) { Xty[i] += x[i] * y[r]; for (let j = 0; j < k; j++) XtX[i][j] += x[i] * x[j]; }
  }
  for (let c = 0; c < k; c++) {                         // Gauss-Jordan
    let piv = c; for (let r = c + 1; r < k; r++) if (Math.abs(XtX[r][c]) > Math.abs(XtX[piv][c])) piv = r;
    [XtX[c], XtX[piv]] = [XtX[piv], XtX[c]]; [Xty[c], Xty[piv]] = [Xty[piv], Xty[c]];
    const d = XtX[c][c]; if (Math.abs(d) < 1e-12) return NaN;
    for (let j = 0; j < k; j++) XtX[c][j] /= d; Xty[c] /= d;
    for (let r = 0; r < k; r++) if (r !== c) { const f = XtX[r][c]; for (let j = 0; j < k; j++) XtX[r][j] -= f * XtX[c][j]; Xty[r] -= f * Xty[c]; }
  }
  return Xty[1];
}
const diff = (y, D) => olsCoef(y, D.map(d => [1, d]));
function summarize(est) {
  const e = est.filter(x => Number.isFinite(x));
  return { mean: mean(e), lo: quantile(e, 0.05), hi: quantile(e, 0.95), n: e.length };
}

/* ---------- one simulated firm under the status-quo allocation, three estimates ---------- */
function firmObservational(r, o) {
  const P = drawPeople(r);
  const D = allocate(P, "status", o.k, r);
  const Y = P.map((p, i) => (r.u() < promoProb(p, D[i], o.b, o.world).pr ? 1 : 0));
  const fe = p => [p.fn === "impl" ? 1 : 0, p.fn === "other" ? 1 : 0];
  return {
    naive: diff(Y, D),
    controls: olsCoef(Y, P.map((p, i) => [1, D[i], ...fe(p), p.P])),
    withH: olsCoef(Y, P.map((p, i) => [1, D[i], ...fe(p), p.P, p.H])),
    womenShare: P.filter((p, i) => D[i] && p.woman).length / o.k,
    gapWomen: mean(Y.filter((y, i) => P[i].woman)) - mean(Y.filter((y, i) => !P[i].woman)),
  };
}

/* ---------- one simulated firm running a pilot lottery among volunteers ---------- */
function firmPilot(r, o) {
  const P = drawPeople(r);
  const vols = P.map((p, i) => i).filter(i => P[i].vol);
  const pick = shuffle(vols.slice(), r).slice(0, Math.floor(vols.length / 2));
  const D = new Array(P.length).fill(0); pick.forEach(i => { D[i] = 1; });
  const draws = P.map((p, i) => promoProb(p, D[i], o.b, o.world));
  const Y = draws.map(d => (r.u() < d.pr ? 1 : 0));
  const yv = vols.map(i => Y[i]), dv = vols.map(i => D[i]), ov = vols.map(i => draws[i].O);
  // retention: the work and ability both keep people here; analysing stayers conditions on a collider
  const stay = vols.map(i => 1.5 * D[i] + 1.5 * P[i].A + r.n() > 0.3);
  const ys = yv.filter((y, j) => stay[j]), ds = dv.filter((d, j) => stay[j]);
  return { lottery: diff(yv, dv), output: diff(ov, dv), stayers: diff(ys, ds), nVol: vols.length };
}

/* ---------- staggered rollout after the pilot ----------
   Year 0: no one has the work. Year 1: wave 1 has it, wave 2 does not yet.
   Each year's promotion is drawn from the same person-level probability. */
function firmRollout(r, o) {
  const P = drawPeople(r);
  let w1 = new Array(P.length).fill(0);
  if (o.order === "random") shuffle(P.map((p, i) => i), r).slice(0, P.length / 2).forEach(i => { w1[i] = 1; });
  else {
    const tech = P.map((p, i) => i).filter(i => P[i].tech);
    const rest = shuffle(P.map((p, i) => i).filter(i => !P[i].tech), r).slice(0, P.length / 2 - tech.length);
    tech.concat(rest).forEach(i => { w1[i] = 1; });
  }
  const y0 = P.map(p => (r.u() < promoProb(p, 0, o.b, o.world).pr ? 1 : 0));
  const y1 = P.map((p, i) => (r.u() < promoProb(p, w1[i], o.b, o.world).pr ? 1 : 0));
  return { year1: diff(y1, w1), change: diff(y1.map((y, i) => y - y0[i]), w1) };
}

/* ---------- the allocation bench: expected counts across many draws of the same firm ---------- */
function bench(rule, k, reps, seed) {
  const r = rng(seed); let tech = 0, impl = 0, other = 0, w = 0, n = 0;
  for (let s = 0; s < reps; s++) {
    const P = drawPeople(r), D = allocate(P, rule, k, r);
    P.forEach((p, i) => { if (D[i]) { n++; if (p.woman) w++; if (p.fn === "tech") tech++; else if (p.fn === "impl") impl++; else other++; } });
  }
  return { tech: tech / reps, impl: impl / reps, other: other / reps, funded: n / reps, women: w / n };
}

/* ---------- many firms ---------- */
function run(kind, o, reps, seed) {
  const r = rng(seed);
  const out = [];
  for (let s = 0; s < reps; s++) out.push(kind === "obs" ? firmObservational(r, o) : kind === "pilot" ? firmPilot(r, o) : firmRollout(r, o));
  const keys = Object.keys(out[0]);
  const res = {}; keys.forEach(k => { res[k] = summarize(out.map(x => x[k])); });
  res.raw = out;
  return res;
}

/* ---------- rolling out only when the pilot clears a bar ---------- */
function gate(o, reps, seed) {
  const pilots = run("pilot", o, reps, seed).raw.map(x => x.lottery);
  const rolls = run("roll", { ...o, order: "random" }, reps, seed + 1).raw.map(x => x.change);
  const pass = pilots.map(e => e >= o.bar);
  const sel = pilots.filter((e, i) => pass[i]);
  const selRoll = rolls.filter((e, i) => pass[i]);
  return {
    share: sel.length / reps,
    pilotAll: mean(pilots),
    pilotPassed: sel.length ? mean(sel) : NaN,
    rolloutPassed: selRoll.length ? mean(selRoll) : NaN,
  };
}

if (typeof module !== "undefined") module.exports = { bench, FIRM, ROSTER, rng, drawPeople, allocate, run, gate, mean, quantile };
