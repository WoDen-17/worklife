import { state, save, uid, addDays } from "./store.js";

export const spans = () => (state.data.spans ||= []);
export const eventOf = (date, id) => ((state.data.days[date] || {}).events || []).find(e => e.id === id) || null;

export function ensureId(ev) { if (!ev.id) { ev.id = uid(); save(); } return ev.id; }

export function cleanSpans() {
  const list = spans();
  let changed = false;
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    if (!eventOf(s.from.date, s.from.id) || !(s.to.date > s.from.date)) { list.splice(i, 1); changed = true; continue; }
    if (s.to.id && !eventOf(s.to.date, s.to.id)) { s.to.id = null; changed = true; }
  }
  if (changed) save();
}

export function spansOn(date) {
  const out = [];
  for (const s of spans()) {
    if (date < s.from.date || date > s.to.date) continue;
    const role = date === s.from.date ? "start" : date === s.to.date ? (s.to.id ? "end" : "last") : "mid";
    out.push({ s, role });
  }
  return out;
}
export function spanLanes() {
  const lanes = new Map(), ends = [];
  for (const s of [...spans()].sort((a, b) => a.from.date.localeCompare(b.from.date) || a.to.date.localeCompare(b.to.date) || a.id.localeCompare(b.id))) {
    let i = ends.findIndex(e => e < s.from.date);
    if (i < 0) { i = ends.length; ends.push(""); }
    ends[i] = s.to.date; lanes.set(s.id, i);
  }
  return lanes;
}
export const spanFrom =(date, id) => spans().find(s => s.from.date === date && s.from.id === id) || null;
export const spanTo = (date, id) => spans().find(s => s.to.date === date && s.to.id === id) || null;

export function suggestLabel(ev, topic) {
  const t = String(ev.text || "").toLowerCase();
  if (/vacation|holiday|getaway/.test(t)) return "Vacation";
  if (/camp/.test(t)) return "Camping";
  if (/conference|summit|retreat/.test(t)) return "Conference";
  if (/trip|flight|fly|drive|road|travel|train/.test(t)) return "Traveling";
  return { travel: "Traveling", family: "With family", work: "Working", school: "School", health: "Recovering", social: "Visiting" }[topic && topic.id] || "Away";
}

export function addSpan(from, to, label, noWorkouts) {
  const list = spans();
  const old = list.findIndex(s => s.from.date === from.date && s.from.id === from.id);
  if (old >= 0) list.splice(old, 1);
  const s = { id: uid(), from: { date: from.date, id: from.id }, to: { date: to.date, id: to.id || null }, label: String(label || "").trim() || "Away" };
  if (noWorkouts) s.noWorkouts = true;
  list.push(s); save();
  return s;
}
export function removeSpan(s) { const list = spans(), i = list.indexOf(s); if (i >= 0) { list.splice(i, 1); save(); } }
export const daysIn = s => { let n = 0; for (let d = s.from.date; d <= s.to.date && n < 400; d = addDays(d, 1)) n++; return n; };
