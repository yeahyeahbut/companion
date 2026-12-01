// Verification: run the core at the defaults and print every number the page will show.
const C = require("./core.js");
const f = x => x.toFixed(3);
const show = (lab, s) => console.log(lab.padEnd(28), f(s.mean), `[${f(s.lo)}, ${f(s.hi)}]`);
console.log("women", C.FIRM.women, "of", C.FIRM.n, (100 * C.FIRM.women / C.FIRM.n).toFixed(1) + "%");
C.FIRM.groups.forEach(g => console.log(g.key, g.n, g.women, (100 * g.women / g.n).toFixed(1) + "%"));
for (const world of ["visibility"]) {
  for (const b of [0.08]) {
    const o = { b, world, k: 60 };
    console.log(`\n== world=${world} b=${b}`);
    const obs = C.run("obs", o, 400, 20261201);
    show("naive", obs.naive); show("controls (F, rating)", obs.controls); show("controls + H", obs.withH);
    show("women share of AI work", obs.womenShare); show("women minus men promoted", obs.gapWomen);
    const pil = C.run("pilot", o, 400, 20261202);
    show("pilot lottery", pil.lottery); show("output gain (lottery)", pil.output); show("lottery, stayers only", pil.stayers);
    show("volunteers per firm", pil.nVol);
    for (const order of ["random", "techfirst"]) {
      const ro = C.run("roll", { ...o, order }, 400, 20261203);
      show(`rollout ${order}: year 1`, ro.year1); show(`rollout ${order}: change`, ro.change);
    }
    const g = C.gate({ ...o, bar: 0.10 }, 1000, 20261204);
    console.log("gate share", f(g.share), "pilot all", f(g.pilotAll), "pilot passed", f(g.pilotPassed), "rollout passed", f(g.rolloutPassed));
  }
}
