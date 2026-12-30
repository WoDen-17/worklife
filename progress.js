const num = v => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
const round = n => Math.round(n * 100) / 100;
const UNIT = { weight: "lb", bodyweight: "lb", timed: "s", cardio: "mi" };
const countsReps = k => k === "weight" || k === "bodyweight";

export function summary(e) {
  const sets = e.sets || [], loads = sets.map(s => num(s.load)).filter(v => v != null), load = loads.length ? Math.max(...loads) : num(e.load) || 0;
  const reps = countsReps(e.kind) ? sets.filter(s => (num(s.load) ?? load) === load).map(s => num(s.reps)).filter(v => v != null) : [];
  return { kind: e.kind, db: !!e.dumbbell, load, each: e.dumbbell ? 2 * load : load, best: reps.length ? Math.max(...reps) : null, total: reps.reduce((a, b) => a + b, 0), n: reps.length, mins: e.kind === "cardio" ? num((sets[0] || {}).mins) : null };
}
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
export function progress(logs) {
  const out = new Map();
  for (const log of [...logs].sort((a, b) => a.date.localeCompare(b.date))) for (const entry of log.entries || []) {
    const sum = summary(entry), id = entry.exerciseId || entry.name; let x = out.get(id);
    if (!x) out.set(id, x = { id, name: entry.name, kind: entry.kind, days: [], most: null, withReps: null, last: null });
    if (x.kind !== entry.kind) { x.kind = entry.kind; x.most = x.last = x.withReps = null; } // (changed to another kind: a fresh start)
    x.name = entry.name;
    const was = x.last; let up = "";
    if (was) {
      const more = round(sum.each - was.each), r = x.withReps;
      if (more > 0) up = sum.db && was.db ? `+${round(sum.load - was.load)} lb each` : `+${more} ${UNIT[entry.kind] || ""}`.trim();
      else if (more === 0 && sum.best != null && r && r.each === sum.each) {
        if (sum.best > r.best) up = "+" + plural(sum.best - r.best, "rep");
        else if (sum.best === r.best && sum.n === r.n && sum.total > r.total) up = "+" + plural(sum.total - r.total, "rep");
      } else if (more === 0 && sum.mins && was.mins && sum.mins < was.mins && sum.load > 0) up = `${round(was.mins - sum.mins)} min faster`;
    }
    const record = x.most != null && sum.each > x.most; x.most = Math.max(x.most ?? sum.each, sum.each);
    x.days.push({ log, entry, sum, up, record });
    x.last = sum; if (sum.best != null) x.withReps = sum;
  }
  return out;
}
export const loadText = (kind, load, db) => kind === "bodyweight" ? (load ? `+${load} lb` : "Bodyweight") : db ? `2 × ${load} lb` : `${load} ${UNIT[kind] || ""}`.trim();
export function entryText(e) {
  const s = summary(e), sets = e.sets || [];
  if (e.kind === "cardio") return [s.load ? `${s.load} mi` : "", s.mins ? `${s.mins} min` : ""].filter(Boolean).join(" in ") || "Done";
  if (e.kind === "timed") return sets.map(x => `${num(x.load) ?? s.load} s`).join(", ");
  const done = sets.filter(x => num(x.reps) != null); if (!done.length) return `${loadText(e.kind, s.load, s.db)}, ${plural(sets.length, "set")}`;
  const groups = []; for (const x of done) { const l = num(x.load) ?? s.load, g = groups[groups.length - 1]; if (g && g.l === l) g.r.push(x.reps); else groups.push({ l, r: [x.reps] }); }
  return groups.map(g => `${loadText(e.kind, g.l, s.db)} × ${g.r.join(", ")}`).join(", ");
}
export function series(x) {
  const days = x.days.filter(d => d.entry.kind === x.kind), reps = countsReps(x.kind) && days.every(d => !d.sum.load);
  return { unit: reps ? "reps" : UNIT[x.kind] || "", label: reps ? "Best set" : { timed: "Time", cardio: "Distance", bodyweight: "Added weight" }[x.kind] || "Top weight",
    points: days.map(d => ({ date: d.log.date, v: reps ? d.sum.best : d.sum.each })).filter(p => p.v != null) };
}
