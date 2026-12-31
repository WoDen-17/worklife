import { state, save, uid, todayYmd, addDays, parseYmd } from "./store.js";
import { h, icon, toast } from "./ui.js";
import { workoutForDate } from "./workouts.js";
import { lockedInOn, goalsFor, status, resetLockedIn } from "./lockedin.js";

/* ---------- the rules (shared with WorkDesk: taskcore.js) ---------- */
const TC = window.TaskCore;
export const { TIMES, DIFFS, WORK_MAX, isWork, isImportant, hoursOf, fmtH, weightOf, LEVELS, DEEP_TARGET, depthOf, depthHours } = TC;
export const kindClass = t => isWork(t) ? (depthOf(t) === "deep" ? ".k-deep" : ".k-busy") : ".k-other";
export const deepTarget = () => { const v = +((state.data.settings || {}).deepTarget); return v > 0 ? v : DEEP_TARGET; };
const { HOURS, W0, valOf, rawOf } = TC;
export const levelOf = load => load <= 0 ? null : LEVELS.find(l => load >= l[2] && load <= l[3]) || LEVELS[LEVELS.length - 1];
const core = TC.create({ data: () => data, ver: () => listVer, sets: phase => ((data.pics || {}).sets || {})[phase] || {} });
const { dayLevel, dayOf, breakdownOf } = core;
export const { clockRange, EVENT_CATS, shadeOf } = TC;
export const reasonsOf = core.reasonsOf;const PHASE_NAME = { challenge: "Challenge", fight: "Fight", release: "Release" };

/* ---------- the data ---------- */
let data = { v: 1, tasks: {}, mem: {}, days: {} };
const listeners = new Set();
export const onTasksChange = fn => listeners.add(fn);
const keyOf = text => String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const live = () => Object.values(data.tasks).filter(t => t && !t.gone);
let listVer = 0;
const stamp = o => { o.changed = Date.now(); o.by = "worklife"; listVer++; return o; };
let saveT = 0;
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveTasks, 250); };
export async function saveTasks() { clearTimeout(saveT); saveT = 0; const r = await window.api.tasksSave(data); if (r && !r.error) take(r, true); }
function take(d, quiet) {
  if (!d || !d.tasks) return false;
  listVer++;
  let changed = false;
  for (const part of ["tasks", "mem", "days", "subs"]) {
    const cur = data[part] || (data[part] = {});
    for (const [k, v] of Object.entries(d[part] || {})) {
      const c = cur[k];
      if (!c) { cur[k] = v; changed = true; }
      else if ((+v.changed || 0) > (+c.changed || 0)) { for (const x of Object.keys(c)) if (!(x in v)) delete c[x]; Object.assign(c, v); changed = true; }
    }
  }
  for (const k of Object.keys(d)) if (!["v", "tasks", "mem", "days", "subs"].includes(k) && d[k] && typeof d[k] === "object" && (+d[k].changed || 0) > (+(data[k] || {}).changed || 0)) { data[k] = d[k]; changed = true; }
  if (changed && !quiet) { fromOutside(); listeners.forEach(fn => fn()); }
  return changed;
}
export function refreshTasks() { migrate(); reweigh(); fromOutside(); publish(); }
function reweigh() {
  let n = 0; for (const t of live()) { const w = weightOf(t.w || W0, t.novel, t.cat); if (w !== t.weight) { t.weight = w; stamp(t); n++; } }
  if (n) saveSoon();
}
let tasksLoaded = false;
export async function loadTasks() {
  try { const r = await window.api.tasksLoad(); if (r && r.data) data = { v: 1, tasks: {}, mem: {}, days: {}, ...r.data }; } catch {} listVer++; tasksLoaded = true;
  migrate();
  reweigh();
  fromOutside();
  publish();
  window.api.onTasksChanged(d => take(d));
}

function guess(text) {
  const words = new Set(keyOf(text).split(" ").filter(w => w.length > 2));
  let best = null, score = 0;
  for (const m of Object.values(data.mem)) {
    const mw = new Set(keyOf(m.text).split(" ").filter(w => w.length > 2)); if (!mw.size || !words.size) continue;
    let both = 0; for (const w of words) if (mw.has(w)) both++;
    const s = both / Math.max(words.size, mw.size); if (s > score) { score = s; best = m; }
  }
  return score >= 0.5 && best && best.w ? { ...best.w } : { ...W0 };
}
function newTask(text, date, extra = {}) {
  const k = keyOf(text), m = data.mem[k];
  const w = m && m.w ? { ...m.w } : guess(text), novel = !(m && m.count > 0), now = Date.now();
  const cat = extra.src ? null : extra.cat || (m && m.cat) || null; if (cat === "work" && (!w.t || w.t === "none")) w.t = "1h";
  if (!m) data.mem[k] = stamp({ text, w, cat, count: 0, last: 0 });
  const depth = cat === "work" && m && (m.depth === "deep" || m.depth === "busy") ? { depth: m.depth } : {};
  return stamp({ id: uid(), text, date, done: false, w, novel, weight: weightOf(w, novel, cat), created: now, order: now, guessed: !m, ...depth, ...extra, cat });
}

/* ---------- your to-dos ---------- */
export function todosOn(date) {
  repeatsOn(date);
  return live().filter(t => t.date === date && !t.src).sort((a, b) => (a.order || a.created || 0) - (b.order || b.created || 0));
}
export function addTodo(date, text, cat, id) { // (id: a to-do added on the phone keeps the id it got there)
  text = String(text || "").trim().slice(0, 200); if (!text) return null;
  if (!data.mem[keyOf(text)]) cat = TC.readingCat(text, cat || null) || undefined;
  const t = newTask(text, date, { ...(cat ? { cat } : {}), ...(id ? { id } : {}) }); data.tasks[t.id] = t; saveSoon(); emit(); return t;
}
export function setKind(t, k) {
  if (k !== "deep" && k !== "busy") return setCat(t, null);
  t.depth = k; if (!isWork(t)) setCat(t, "work");
  const key = keyOf(t.text), m = data.mem[key] || (data.mem[key] = { text: t.text, w: t.w, count: 0, last: 0 }); m.depth = k; m.cat = "work"; stamp(m);
  stamp(t); spread(t); saveSoon();
}
export function setCat(t, cat) {
  t.cat = cat || null; t.w ||= { ...W0 }; if (t.cat !== "work") delete t.depth;
  if (cat === "work" && (!t.w.t || t.w.t === "none")) t.w = { ...t.w, t: "1h" };
  t.weight = weightOf(t.w, t.novel, t.cat);
  stamp(t); const k = keyOf(t.text), m = data.mem[k] || (data.mem[k] = { text: t.text, w: t.w, count: 0, last: 0 }); m.cat = t.cat; m.w = { ...t.w }; stamp(m);
  spread(t); saveSoon();
}
export const anyTask = id => data.tasks[id] || null; // (a removed one too: gone)
export function setDone(t, on) {
  const k = keyOf(t.text), m = data.mem[k] || (data.mem[k] = { text: t.text, w: t.w, count: 0, last: 0 });
  if (on && !t.done) { m.count = (m.count || 0) + 1; m.last = Date.now(); }
  if (!on && t.done) m.count = Math.max(0, (m.count || 0) - 1);
  stamp(m); t.done = !!on; t.doneAt = on ? Date.now() : null; stamp(t); saveSoon(); emit();
}
export function renameTodo(t, text) {
  text = String(text || "").trim().slice(0, 200); if (!text || text === t.text) return;
  t.text = text; const m = data.mem[keyOf(text)];
  if (m && m.w) t.w = { ...m.w };
  if (m && m.depth && isWork(t)) t.depth = m.depth; else delete t.depth;
  t.novel = !(m && m.count > 0); t.weight = weightOf(t.w || W0, t.novel, t.cat); stamp(t);
  if (!m) data.mem[keyOf(text)] = stamp({ text, w: t.w || { ...W0 }, count: 0, last: 0 });
  saveSoon(); emit();
}
/* ---------- ongoing tasks, and the hours you put in (the same as WorkDesk's todo.js) ---------- */
const AUTO_PAUSE = 7;
export const rootOf = t => (t.of && data.tasks[t.of] && data.tasks[t.of].ong) ? data.tasks[t.of] : t;
export const ongOf = t => rootOf(t).ong || null;
const seriesOf = r => live().filter(x => x.id === r.id || x.of === r.id);
export const hoursIn = r => seriesOf(r).reduce((s, x) => s + (+x.hrs || 0), 0);
export const timed = t => !t.src && !!t.w && !!t.w.t && t.w.t !== "none";
const onDay = (r, date) => { const d = (r.ong || {}).days; return !d || !d.length || d.includes(parseYmd(date).getDay()); };
function asksOn(r, date) {
  const o = r.ong; if (!o || o.status !== "on" || date <= r.date || !onDay(r, date)) return false;
  return !seriesOf(r).some(x => x.date === date) && !(o.skip || {})[date];
}
function autoPause(date) {
  let changed = false;
  for (const r of live().filter(t => t.ong && t.ong.status === "on" && !t.of)) {
    const on = new Set(seriesOf(r).map(x => x.date)); let n = 0;
    for (let d = addDays(date, -1), k = 0; d > r.date && d >= (r.ong.from || r.date) && k < 60 && !on.has(d); d = addDays(d, -1), k++) if (onDay(r, d)) n++;
    if (n >= AUTO_PAUSE) { r.ong = { ...r.ong, status: "paused", auto: date }; stamp(r); changed = true; }
  }
  if (changed) saveSoon();
}
export const ongoingAsks = date => { autoPause(date); return live().filter(t => t.ong && !t.of && asksOn(t, date)); };
export const pausedOngoing = () => live().filter(t => t.ong && !t.of && t.ong.status === "paused");
export function addOngoing(r, date) {
  const id = r.id + "@" + date, x = data.tasks[id];
  if (x) { delete x.gone; x.date = date; stamp(x); }
  else data.tasks[id] = stamp({ id, of: r.id, text: r.text, date, done: false, w: { ...r.w }, cat: r.cat || null, novel: false, weight: weightOf(r.w || W0, false, r.cat), created: Date.now(), order: Date.now() });
  saveSoon();
}
export function skipOngoing(r, date) {
  const skip = { ...(r.ong.skip || {}) }; skip[date] = true;
  for (const k of Object.keys(skip)) if (k < addDays(date, -30)) delete skip[k];
  r.ong = { ...r.ong, skip }; stamp(r); saveSoon();
}
export function setStatus(t, status) {
  const r = rootOf(t);
  if (!status) delete r.ong; else { const was = (r.ong || {}).status; r.ong = { ...(r.ong || {}), status }; delete r.ong.auto; if (status === "on" && was !== "on") r.ong.from = todayYmd(); }
  stamp(r); saveSoon();
}
function setOngDays(t, days) { const r = rootOf(t); r.ong = { ...(r.ong || { status: "on" }), days }; stamp(r); saveSoon(); }
export function setHours(t, h) { t.hrs = h > 0 ? Math.round(h * 4) / 4 : null; stamp(t); saveSoon(); }
export function removeTodo(t) { t.gone = true; stamp(t); saveSoon(); emit(); }
export function moveTodo(t, to) {
  if (t.date === to) return;
  t.from ||= t.date; t.moves = (t.moves || 0) + 1; t.date = to; t.order = Date.now(); stamp(t); saveSoon(); emit();
}
export // A weight or kind changed: the same task (by its words) on that day and the days after it that aren't done yet takes
function spread(t) {
  const k = keyOf(t.text), from = t.date > todayYmd() ? t.date : todayYmd();
  for (const x of Object.values(data.tasks)) {
    if (!x || x === t || x.gone || x.done || x.date < from || keyOf(x.text) !== k) continue;
    x.w = { ...t.w }; x.cat = t.cat || null; if (t.depth && x.cat === "work") x.depth = t.depth; else delete x.depth; x.weight = weightOf(x.w, x.novel, x.cat); x.guessed = false; stamp(x);
  }
}function setWeight(t, w) {
  t.w = { ...(t.w || W0), ...w }; t.weight = weightOf(t.w, t.novel, t.cat); t.guessed = false; stamp(t);
  const k = keyOf(t.text), m = data.mem[k] || (data.mem[k] = { text: t.text, count: 0, last: 0 }); m.w = { ...t.w }; stamp(m);
  spread(t); saveSoon(); emit();
}
export const suggestions = () => Object.values(data.mem).filter(m => m && m.text && m.count > 0).sort((a, b) => (b.count - a.count) || (b.last - a.last)).slice(0, 60).map(m => m.text);
const emit = () => {};

const falls = (t, date) => {
  if (!t.rep || date < t.date) return false;
  return TC.repFalls(t.rep, t.date, date);
};
function repeatsOn(date) {
  let made = false;
  for (const t of live()) {
    if (!t.rep || t.of || t.date === date || !falls(t, date)) continue;
    const id = t.id + "@" + date; if (data.tasks[id]) continue;
    data.tasks[id] = stamp({ id, of: t.id, text: t.text, date, done: false, w: { ...t.w }, cat: t.cat || null, novel: false, weight: weightOf(t.w || W0, false, t.cat), created: t.created || 0, order: t.created || 0 });
    made = true;
  }
  if (made) saveSoon();
}

export const repeatRoot = t => { const b = t.of && data.tasks[t.of]; return b && !b.gone ? b : t; };
export function setRepeat(t, every, date, today) {
  const b = repeatRoot(t); if (((b.rep || {}).every || "") === (every || "")) return;
  if (b.rep) for (let d = today > b.date ? today : b.date, i = 0; d <= date && i < 400; d = TC.addDays(d, 1), i++) repeatsOn(d);
  if (b === t && t.of) delete t.of;
  b.rep = every ? { every } : null; stamp(b);
  for (const x of Object.values(data.tasks)) {
    if (!x || x.of !== b.id || x.done || x.date <= date || x.date < today) continue;
    const on = falls(b, x.date);
    if (!on && !x.gone) { x.gone = true; x.repOff = true; stamp(x); } else if (on && x.gone && x.repOff) { x.gone = false; delete x.repOff; stamp(x); }
  }
  saveSoon(); emit();
}

function migrate() {
  let n = 0;
  for (const [date, d] of Object.entries(state.data.days || {})) {
    if (!d || !Array.isArray(d.todos) || !d.todos.length) continue;
    d.todos.forEach((td, i) => {
      const text = String(td.text || "").trim(); if (!text) return;
      const id = td.id || uid(); if (data.tasks[id]) return;
      const t = newTask(text, date, { id, done: !!td.done, doneAt: td.done ? Date.now() : null, created: i, order: i });
      if (td.from) t.from = td.from; if (td.moves) t.moves = td.moves;
      if (td.done) { const m = data.mem[keyOf(text)]; if (m) { m.count = (m.count || 0) + 1; stamp(m); } t.novel = false; t.weight = weightOf(t.w, false, t.cat); }
      data.tasks[id] = t; n++;
    });
    delete d.todos;
  }
  if (n) { save(); saveSoon(); }
  return n;
}

/* ---------- the Locked In goals and the workout, as tasks ---------- */
const goalId = (g, date) => `wl-goal:${g.id}@${date}`, workoutId = date => `wl-workout@${date}`;
function wanted(date, since) {
  const out = [], gs = lockedInOn() && date >= since ? goalsFor(date) : [], wgs = gs.filter(g => g.kind === "workout");
  for (const g of gs) { if (g.kind === "workout") continue; out.push({ id: goalId(g, date), text: g.name, done: !!status(g, date).met, kind: "goal", goal: g.id, li: true, core: !!g.core }); }
  const w = workoutForDate(date);
  if (w) out.push({ id: workoutId(date), text: "Workout: " + w.name, done: !!w.done, kind: "workout", li: wgs.length > 0, core: wgs.some(g => g.core) });
  return { out, auto: w ? 0 : wgs.length };
}
const markLi = (t, x) => { if (x.li) t.li = true; else delete t.li; if (x.core) t.core = true; else delete t.core; return t; };
const AHEAD = 14, MAX_AHEAD = 90;
function publishDate(date, today) {
  let changed = false;
  const li = state.data.settings.lockedIn, since = li && li.since ? li.since : today;
  const { out: want, auto } = wanted(date, since), ids = new Set(want.map(x => x.id));
  for (const x of want) {
    const t = data.tasks[x.id];
    if (!t) { const { li: _l, core: _c, ...rest } = x; data.tasks[x.id] = markLi(newTask(x.text, date, { ...rest, src: "worklife" }), x); changed = true; continue; }
    if (t.gone || t.text !== x.text || t.done !== x.done || t.date !== date || !!t.li !== !!x.li || !!t.core !== !!x.core) {
      delete t.gone; t.date = date; t.done = x.done; t.doneAt = x.done ? (t.doneAt || Date.now()) : null; markLi(t, x);
      if (t.text !== x.text) { t.text = x.text; const m = data.mem[keyOf(x.text)]; if (m && m.w) { t.w = { ...m.w }; t.weight = weightOf(t.w, t.novel, t.cat); } }
      stamp(t); changed = true;
    }
  }
  if (date >= today) for (const t of live()) if (t.src === "worklife" && t.date === date && !ids.has(t.id)) { t.gone = true; stamp(t); changed = true; }
  const la = (data.wl && data.wl.liAuto) || {};
  if ((la[date] || 0) !== auto) { const next = { ...la }; if (auto > 0) next[date] = auto; else delete next[date]; data.wl = stamp({ ...data.wl, liAuto: next }); changed = true; }
  return changed;
}
export function publish() {
  const today = todayYmd(); let changed = false;
  if (!data.wl || !data.wl.start) { data.wl = stamp({ start: today }); changed = true; }
  const until = data.wl.until && data.wl.until > addDays(today, AHEAD) ? (data.wl.until > addDays(today, MAX_AHEAD) ? addDays(today, MAX_AHEAD) : data.wl.until) : addDays(today, AHEAD);
  for (let date = addDays(today, -7); date <= until; date = addDays(date, 1)) { if (date < data.wl.start) continue; if (publishDate(date, today)) changed = true; }
  if (changed) saveSoon();
  return changed;
}
function ensureDay(date) {
  const today = todayYmd(); if (!data.wl || !data.wl.start || date <= addDays(today, AHEAD) || date > addDays(today, MAX_AHEAD) || date < data.wl.start) return;
  if (!data.wl.until || date > data.wl.until) { data.wl = stamp({ ...data.wl, until: date }); }
  if (publishDate(date, today)) saveSoon();
}
function fromOutside() {
  let n = 0;
  for (const t of live()) {
    if (t.src !== "worklife" || t.kind !== "goal" || t.by === "worklife") continue;
    const lk = ((state.data.days[t.date] ||= { note: "", events: [] }).lockin ||= {});
    if (!!lk[t.goal] !== !!t.done) { if (t.done) lk[t.goal] = true; else delete lk[t.goal]; n++; }
  }
  if (n) { resetLockedIn(); save(); }
  return n;
}
export const goalTask = (gid, date) => data.tasks[`wl-goal:${gid}@${date}`] || null;
export const workoutTask = date => data.tasks[workoutId(date)] || null;

/* ---------- the day's load, and its picture ---------- */
export function dayState(date) {
  repeatsOn(date); ensureDay(date);
  return dayOf(date, live().filter(t => t.date === date));
}
export function setActs(acts) {
  if (!tasksLoaded) return false;
  const was = (data.wl || {}).acts || {};
  if (JSON.stringify(was) === JSON.stringify(acts)) return false;
  data.wl = stamp({ ...(data.wl || {}), acts }); saveSoon(); emit();
  return true;
}
export const actWeight = e => Math.max(1, Math.round(rawOf(e)));
export function loadMenu(e, date) {
  e.preventDefault(); e.stopPropagation();
  document.querySelector(".load-menu")?.remove();
  const b = breakdownOf(dayState(date)); if (!b) return;
  const menu = h("div.topic-menu.load-menu", { role: "dialog", "aria-label": "The day's load rating" },
    h("div.lm-title", {}, b.title),
    b.lines.map(l => h("div.lm-line", {}, l)),
    b.heaviest.length ? h("div.lm-heavy", {}, "Heaviest: " + b.heaviest.join(", ")) : null,
    date <= todayYmd() ? h("div.lm-done", {}, b.done + "% done") : null);
  document.body.append(menu);
  menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, e.clientX)) + "px";
  menu.style.top = Math.max(8, Math.min(innerHeight - menu.offsetHeight - 8, e.clientY)) + "px";
  const away = ev => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener("mousedown", away, true); } };
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  document.addEventListener("keydown", function esc(ev) { if (ev.key === "Escape") { menu.remove(); document.removeEventListener("keydown", esc); } });
}
const picPool = new Map(); let picGen = 0, poolN = 0; // src -> elements ready to use (not on the page)
let spare = new Map();
export const picDrawing = () => { picGen++; spare = new Map(); for (const im of document.querySelectorAll(".dp img")) if (im.complete && im.naturalWidth) { const k = im.getAttribute("src"); if (!spare.has(k)) spare.set(k, []); spare.get(k).push(im); } };
const poolPut = (src, img) => { if (!picPool.has(src)) picPool.set(src, []); picPool.get(src).push(img); poolN++;
  while (poolN > 120) { const k = picPool.keys().next().value, l = picPool.get(k); l.shift(); poolN--; if (!l.length) picPool.delete(k); } };
function picImg(src) {
  const sp = spare.get(src); if (sp && sp.length) { const e = sp.pop(); e._gen = picGen; return e; }
  const l = picPool.get(src) || [], i = l.findIndex(x => !x.isConnected && x._gen !== picGen && x.complete && x.naturalWidth > 0);
  if (i >= 0) { const e = l.splice(i, 1)[0]; poolN--; if (!l.length) picPool.delete(src); e._gen = picGen; e.classList.remove("dp-new"); return e; }
  const img = h("img", { src, alt: "", decoding: "sync", draggable: false }); img._gen = picGen;
  if (!img.complete) { img.classList.add("dp-new"); img.addEventListener("load", () => img.classList.add("dp-in"), { once: true }); }
  return img;
}
let preT = 0;
export function preparePics(dates) {
  clearTimeout(preT);
  preT = setTimeout(async () => {
    const want = new Map();
    for (const d of dates) {
      const src = photoSrc(d); if (src) want.set(src, (want.get(src) || 0) + 1);
    }
    for (const [src, n] of want) {
      const have = (picPool.get(src) || []).length + [...document.querySelectorAll(".dp img")].filter(x => x.getAttribute("src") === src).length;
      for (let k = have; k < n + 1; k++) { const img = h("img", { src, alt: "", decoding: "sync", draggable: false }); img._gen = -1; poolPut(src, img); await img.decode().catch(() => {}); }
    }
  }, 150);
}// A day's picture is one you chose for it (nothing picks one for you): point at the day's picture spot and click the
const photoOf = date => ((state.data && state.data.days || {})[date] || {}).photo || null;
const photoSrc = date => { const p = photoOf(date); return p ? "cal://app/day-pictures/" + encodeURIComponent(p) : null; };
async function choosePhoto(date, redraw) {
  const r = await window.api.pickDayPicture(date);
  if (!r) return;
  if (r.error) { toast(r.error, "bad"); return; }
  const day = (state.data.days[date] ||= {}), old = day.photo;
  day.photo = r.name; save();
  if (old && old !== r.name) window.api.removeDayPicture(old);
  if (redraw) redraw();
}
function removePhoto(date, redraw) {
  const day = state.data.days[date]; if (!day || !day.photo) return;
  const old = day.photo; delete day.photo; save();
  window.api.removeDayPicture(old);
  if (redraw) redraw();
}
export function dayPicture(date, redraw) {
  const today = todayYmd(), st = dayState(date), photo = photoOf(date), src = photoSrc(date);
  const stop = e => e.stopPropagation();
  const tools = h("div.dp-tools", {},
    h("button.dp-add", { type: "button", title: photo ? "Change this day's picture" : "Add a picture for this day", "aria-label": photo ? "Change this day's picture" : "Add a picture for this day",
      onpointerdown: stop, onclick: e => { stop(e); choosePhoto(date, redraw); } }, icon(photo ? "photo-edit" : "photo-plus")),
    photo ? h("button.dp-del", { type: "button", title: "Remove this day's picture", "aria-label": "Remove this day's picture",
      onpointerdown: stop, onclick: e => { stop(e); removePhoto(date, redraw); } }, icon("x")) : null);
  if (!st.level) return h("div.dp" + (photo ? "" : ".dp-blank"), { title: photo ? "" : "Nothing on this day's list yet. Point here to add a picture." }, src ? picImg(src) : null, tools);
  const phase = date > today ? "challenge" : st.phase;
  const what = date > today ? "Coming up" : date < today ? (phase === "release" ? "All done" : phase === "fight" ? "Partly done" : "Not started") : PHASE_NAME[phase];
  const why = reasonsOf(st);
  return h("div.dp.dp-" + phase + (photo ? "" : ".dp-none"), { oncontextmenu: e => loadMenu(e, date), title: `Right-click for its load rating, broken down · ${st.level[1]} day${why.all.length ? ": " + why.all.join(" · ") : ""}${date <= today ? ` · ${Math.round(st.done / st.load * 100)}% done` : ""}` },
    src ? picImg(src) : null,
    h("div.dp-cap", h("span.dp-lv", {}, st.level[1]), why.short[0] ? h("span.dp-n" + (/^strain/.test(why.short[0]) ? ".strain" : ""), {}, "· " + why.short[0]) : null, h("span.dp-ph", {}, what)),
    tools);
}

/* ---------- an important task: a red ! before its words (bold); it doesn't change the weight ---------- */
export function impMark(t, after) {
  if (!t) return null;
  const on = isImportant(t);
  return h("button.todo-imp" + (on ? ".on" : ""), { type: "button", "aria-pressed": String(on), title: on ? "Important: click to unmark it" : "Mark it important", "aria-label": on ? "Important (click to unmark)" : "Mark important",
    onpointerdown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); setWeight(t, { i: on ? "normal" : "high" }); if (after) after(); } }, "!");
}
export const impFirst = list => list.map((t, i) => [t, i]).sort((a, b) => (isImportant(b[0]) - isImportant(a[0])) || a[1] - b[1]).map(x => x[0]);

/* ---------- subtasks ---------- */
const subsOwner = t => t && t.of && data.tasks[t.of] && data.tasks[t.of].ong ? data.tasks[t.of] : t;
const actKey = t => "act:" + t.id.slice(4, t.id.lastIndexOf("@"));
const subsOf = t => t.kind === "event" ? (((data.subs || {})[actKey(t)] || {}).items || []) : (subsOwner(t).subs || []);
function setSubs(t, items) {
  if (t.kind === "event") { data.subs = data.subs || {}; data.subs[actKey(t)] = stamp({ items }); }
  else { const o = subsOwner(t); o.subs = items; stamp(o); }
  saveSoon();
}
const subKey = t => t.kind === "event" ? actKey(t) : subsOwner(t).id;
const subOpen = new Set(); let subAdding = null;
export function subArrow(t, redraw) {
  const s = subsOf(t), open = subOpen.has(subKey(t)), n = s.filter(x => x.done).length;
  return h("button.sub-btn" + (open ? ".open" : "") + (s.length ? ".has" : ""), { type: "button", "aria-expanded": String(open), title: open ? "Hide the subtasks" : s.length ? "Show the subtasks" : "Subtasks: break it down",
    "aria-label": (open ? "Hide" : "Show") + " the subtasks of " + t.text, onpointerdown: e => e.stopPropagation(),
    onclick: e => { e.stopPropagation(); const k = subKey(t); if (open) { subOpen.delete(k); if (subAdding === k) subAdding = null; } else subOpen.add(k);
      const btn = e.currentTarget, row = btn.closest(".todo, .cal-act");
      if (!row) { redraw(); return; }
      const nx = row.nextElementSibling; if (nx && nx.classList.contains("subs")) nx.remove();
      const sl = subList(t, redraw); if (sl) row.after(sl);
      btn.replaceWith(subArrow(t, redraw)); } },
    s.length ? h("span.sub-n", {}, n + "/" + s.length) : null, h("span.sub-car", {}, open ? "▾" : "▸"));
}
export function subList(t, redraw) {
  const k = subKey(t); if (!subOpen.has(k)) return null;
  const items = subsOf(t).map(x => ({ ...x }));
  const refresh = () => { const row = box.previousElementSibling, nb = subList(t, redraw); if (nb) box.replaceWith(nb); else box.remove(); const b = row && row.querySelector(".sub-btn"); if (b) b.replaceWith(subArrow(t, redraw)); };
  const box = h("div.subs", { "data-subs": k });
  items.forEach((x, i) => {
    const cb = h("input.sub-check", { type: "checkbox", "aria-label": x.text }); cb.checked = !!x.done;
    cb.addEventListener("change", () => { items[i] = { ...x, done: cb.checked }; setSubs(t, items); refresh(); });
    box.append(h("div.sub" + (x.done ? ".done" : ""), {}, cb, h("span.sub-text", {}, x.text),
      h("button.sub-x", { type: "button", title: "Remove this subtask", "aria-label": "Remove " + x.text, onclick: () => { items.splice(i, 1); setSubs(t, items); refresh(); } }, "×")));
  });
  if (subAdding === k) {
    const inp = h("input.sub-add-in", { type: "text", placeholder: "A subtask, then Enter", "aria-label": "New subtask" });
    inp.addEventListener("keydown", e => { e.stopPropagation();
      if (e.key === "Enter" && inp.value.trim()) { items.push({ id: uid(), text: inp.value.trim().slice(0, 200), done: false }); setSubs(t, items); refresh(); }
      if (e.key === "Escape") { subAdding = null; refresh(); } });
    inp.addEventListener("blur", () => setTimeout(() => { if (subAdding === k && inp.isConnected && document.activeElement !== inp) { subAdding = null; refresh(); } }, 150));
    box.append(inp); setTimeout(() => { const n = document.querySelector(`.subs[data-subs="${k}"] .sub-add-in`); if (n && document.activeElement !== n) n.focus(); }, 0);
  } else box.append(h("button.sub-add", { type: "button", onclick: () => { subAdding = k; refresh(); } }, "+ Add sub-task"));
  return box;
}

/* ---------- a task's weight: shown as its shade (ld-1 to ld-5), changed with the small scale button ---------- */
export function scaleBtn(t, cls = "") {
  if (!t) return null;
  return h("button.wt-scale" + cls + (t.guessed ? ".guessed" : ""), { type: "button", title: `Its weight (${t.weight}${t.novel ? ", new to you: +2" : ""}${t.guessed ? ", guessed" : ""}): click to change it`, "aria-label": `Weight ${t.weight}: change it`,
    onpointerdown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); weightPop(e.currentTarget, t); } }, icon("scale"));
}
/* ---------- a task's weight: the small number by it (no longer shown by to-dos) ---------- */
export function weightChip(t) {
  if (!t) return null;
  return h("button.wt-chip" + (t.guessed ? ".guessed" : ""), { title: `Weight ${t.weight}${t.novel ? " (new to you: +2)" : ""}${t.guessed ? " (guessed: click to set it)" : ""}. Click to change it.`, "aria-label": `Weight ${t.weight}: change it`,
    onpointerdown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); weightPop(e.currentTarget, t); } }, String(t.weight || 0));
}
let redraw = null;
export const onWeightChanged = fn => { redraw = fn; };
export const openWeight = (anchor, t, side) => { if (t) weightPop(anchor, t, side); };
function weightPop(anchor, t, side) {
  document.querySelector(".wt-pop")?.remove();
  const sigOf = () => [t.weight, t.cat || "", t.depth || "", (t.w || {}).t, JSON.stringify(ongOf(t) || null)].join("|"), w0 = sigOf();
  const close = () => { pop.remove(); document.removeEventListener("mousedown", away, true); if (sigOf() !== w0 && redraw) redraw(); };
  const w = { ...W0, ...(t.w || {}) };
  const seg = (label, list, key) => h("div.wt-row", h("span.wt-lab", {}, label), h("div.wt-seg", list.map(([k, name]) => h("button.small" + (w[key] === k ? ".on" : ""), { onclick: () => { setWeight(t, { [key]: k }); draw(); } }, name))));
  const timeRows = () => { const k = w.t, m = TC.minsOfT(k), none = m === 0, H = m ? Math.floor(m / 60) : -1, M = m ? m % 60 : -1, work = isWork(t);
    const pick = part => { setWeight(t, { t: TC.timePick(k, part, work) }); draw(); };
    const chip = (text, on, fn, title) => h("button.small" + (on ? ".on" : ""), { onclick: fn, title }, text);
    const setBig = i => { const v = Math.round(+i.value); if (i.dataset.used || !(v >= 9 && v <= 24)) return; i.dataset.used = "1"; pick({ h: v }); };
    const big = H >= 9 ? h("input.wt-hrs-in", { type: "number", min: 9, max: 24, step: 1, value: String(H), "aria-label": "Hours", onchange: e => setBig(e.target), onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); setBig(e.target); } } }) : null;
    return [h("div.wt-row.wt-time", h("span.wt-lab", {}, "Hours"), h("div.wt-seg", ...TC.H_CHIPS.map(x => chip(String(x), H === x, () => pick({ h: x }))), big || chip("9+", false, () => pick({ h: 9 }), "9 hours or more: then set the number"))),
      h("div.wt-row.wt-time", h("span.wt-lab", {}, "Minutes"), h("div.wt-seg", ...TC.M_CHIPS.map(x => chip(String(x), M === x, () => pick({ m: x }))),
        ...(work ? [] : [chip("No time", none, () => { setWeight(t, { t: "none" }); draw(); }, "A task that doesn't take a set time")]),
        h("span.wt-time-sum", {}, none ? "" : "= " + TC.timeLabel(k))))]; };
  const pop = h("div.wt-pop.topic-menu", { role: "dialog", "aria-label": "Weight of " + t.text });
  const draw = () => { const cw = { ...W0, ...(t.w || {}) }; Object.assign(w, cw); if (anchor.classList.contains("wt-chip")) anchor.textContent = String(t.weight || 0);
    const row = anchor.closest(".todo"); if (row) { row.dataset.w = String(t.weight); row.className = row.className.replace(/\bld-\d\b/, "ld-" + shadeOf(t)).replace(/\bk-(deep|busy|other)\b/, kindClass(t).slice(1)); }
    pop.replaceChildren(...[h("div.wt-head", h("strong", {}, t.text), h("span.wt-total", {}, "Weight " + t.weight)),
      t.src ? null : h("div.wt-row", h("span.wt-lab", {}, "Kind"), h("div.wt-seg", [["deep", "Deep work"], ["busy", "Busy work"], ["", "Other"]].map(([k, name]) => { const cur = isWork(t) ? depthOf(t) : "", guessed = isWork(t) && !t.depth;
        return h("button.small" + (cur === k ? ".on" + (guessed && k ? ".guess" : "") : ""), { title: k === "deep" ? "Work that creates something: writing, research, studying, reading for class. Counts toward your deep hours" + (cur === k && guessed ? " (guessed from its words: click to keep it)" : "")
          : k === "busy" ? "Logistics: email, forms, scheduling, formatting. Its hours are shown; there's no target" + (cur === k && guessed ? " (guessed from its words: click to keep it)" : "") : "Not work: errands, life, reading for fun",
          onclick: () => { setKind(t, k); draw(); } }, name); }))),
      t.src ? null : h("div.wt-row", h("span.wt-lab", {}, "Status"), h("div.wt-seg", [["", "One-off"], ["on", "Ongoing"], ["paused", "Paused"], ["done", "Finished"]].map(([k, name]) => h("button.small" + (((ongOf(t) || {}).status || "") === k ? ".on" : ""),
        { title: k === "on" ? "Worked on over many days: ticking it is done for today, and later days ask whether to add it" : k === "paused" ? "Put aside: it doesn't ask until you make it ongoing again" : k === "done" ? "Finished: it stops asking" : null, onclick: () => { setStatus(t, k); draw(); } }, name)))),
      !t.src && ongOf(t) && ongOf(t).status !== "done" ? h("div.wt-row", h("span.wt-lab", { title: "None picked: every day" }, "Asks on"), h("div.wt-seg", ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((n, i) => { const d = ongOf(t).days || [];
        return h("button.small.wt-day" + (d.includes(i) ? ".on" : ""), { title: n, onclick: () => { const cur = ongOf(t).days || []; setOngDays(t, cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i].sort()); draw(); } }, n.slice(0, 2)); }))) : null,
      ongOf(t) ? h("p.muted.wt-note", {}, `${seriesOf(rootOf(t)).length === 1 ? "On 1 day" : "On " + seriesOf(rootOf(t)).length + " days"} · ${fmtH(hoursIn(rootOf(t)))} put in so far` + ((ongOf(t).days || []).length ? "" : " · asks every day")) : null,
      ...timeRows(), seg("Strain", DIFFS, "d"),
      t.src ? null : (() => { const base = t.of ? data.tasks[t.of] || t : t, cur = (base.rep || {}).every || "";
        return h("div.wt-row", h("span.wt-lab", {}, "Repeats"), h("div.wt-seg", TC.REPEATS.map(([k, name]) => h("button.small" + (cur === k ? ".on" : ""), { onclick: () => { base.rep = k ? { every: k } : null; stamp(base); saveSoon(); if (redraw) redraw(); draw(); } }, name)))); })(),
      h("p.muted.wt-note", {}, t.novel ? "New to you (+2). Once you've done it, it isn't new any more." : "Not new: you've done it before.")].filter(Boolean)); };
  draw();
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  if (side) { const right = r.right + 8 + pop.offsetWidth <= innerWidth - 8; pop.style.left = (right ? r.right + 8 : Math.max(8, r.left - pop.offsetWidth - 8)) + "px"; pop.style.top = Math.max(8, Math.min(r.top, innerHeight - pop.offsetHeight - 8)) + "px"; }
  else { pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left)) + "px";
  pop.style.top = (r.bottom + pop.offsetHeight + 6 > innerHeight ? Math.max(8, r.top - pop.offsetHeight - 6) : r.bottom + 6) + "px"; }
  function away(e) { if (!pop.contains(e.target) && e.target !== anchor) close(); }
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  pop.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  document.addEventListener("keydown", function esc(e) { if (e.key !== "Escape") return; document.removeEventListener("keydown", esc, true); if (pop.isConnected) close(); }, true);
}
let dlist = null;
export function suggestList() {
  if (!dlist) { dlist = h("datalist", { id: "task-suggest" }); document.body.append(dlist); }
  dlist.replaceChildren(...suggestions().map(s => h("option", { value: s })));
  return "task-suggest";
}

/* ---------- the hours box, and the line of ongoing tasks ---------- */
const HOURS_LIST = [0.25, 0.5, 1, 1.5, 2, 3, 4];
export function hoursBox(t, rerender) {
  if (!t || t.src || !t.done) return null;
  return h("button.hrs-box" + (t.hrs ? ".set" : ""), { title: "The hours you put into it that day: click to set them", "aria-label": "Hours put in", onpointerdown: e => e.stopPropagation(),
    onclick: e => { e.stopPropagation(); hoursPop(e.currentTarget, t, rerender); } }, t.hrs ? fmtH(t.hrs) : "– h");
}
function hoursPop(anchor, t, rerender) {
  document.querySelector(".hrs-pop")?.remove();
  const close = () => { pop.remove(); document.removeEventListener("mousedown", away, true); };
  const set = v => { setHours(t, v); close(); rerender && rerender(); };
  const other = h("input.hrs-in", { type: "number", min: 0, max: 24, step: 0.25, placeholder: "h", "aria-label": "Other hours", value: t.hrs && !HOURS_LIST.includes(t.hrs) ? String(t.hrs) : "" });
  other.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") { const v = parseFloat(other.value); if (v >= 0 && v <= 24) set(v); } if (e.key === "Escape") close(); });
  const pop = h("div.hrs-pop.topic-menu", { role: "dialog", "aria-label": "Hours put in" },
    h("strong.hrs-head", {}, "Hours put in"),
    h("div.wt-seg", HOURS_LIST.map(v => h("button.small" + (t.hrs === v ? ".on" : ""), { onclick: () => set(v) }, fmtH(v)))),
    h("div.hrs-other", h("label", {}, "Other ", other, " h"), t.hrs ? h("button.small", { onclick: () => set(0) }, "Clear") : null));
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left)) + "px";
  pop.style.top = (r.bottom + pop.offsetHeight + 6 > innerHeight ? Math.max(8, r.top - pop.offsetHeight - 6) : r.bottom + 6) + "px";
  function away(e) { if (!pop.contains(e.target) && e.target !== anchor) close(); }
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  pop.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
}
let ongOpen = new Set();
export function ongoingLine(date, rerender, label = "today") {
  const asks = ongoingAsks(date), paused = pausedOngoing(), auto = paused.filter(t => t.ong.auto === date);
  if (!asks.length && !auto.length) return null;
  const open = ongOpen.has(date);
  return h("div.ong-line" + (open ? ".open" : ""),
    h("button.ong-head", { "aria-expanded": String(open), onclick: () => { open ? ongOpen.delete(date) : ongOpen.add(date); rerender(); } },
      h("span", {}, "↻ " + (asks.length ? `${asks.length} ongoing · add ${label}` : "Ongoing")), auto.length ? h("span.ong-note", {}, `${auto.map(t => t.text).join(", ")} paused: skipped a week`) : null, h("span.ong-caret", {}, open ? "▴" : "▾")),
    open ? h("div.ong-list",
      asks.map(r => h("div.ong-row", h("span.ong-text", {}, r.text), h("span.muted.ong-hrs", {}, fmtH(hoursIn(r)) + " so far"),
        h("button.small.primary.ong-add", { title: "Add it to " + label, onclick: () => { addOngoing(r, date); rerender(); } }, "Add"),
        h("button.small.ong-skip", { title: "Not " + label + " (it asks again on its next day)", onclick: () => { skipOngoing(r, date); rerender(); } }, "Skip"),
        h("button.small.ong-pause", { title: "Put it aside: it stops asking until you make it ongoing again", onclick: () => { setStatus(r, "paused"); rerender(); } }, "Pause"))),
      paused.length ? h("div.ong-paused", {}, "Paused: ", paused.map((r, i) => [i ? ", " : "", r.text + " ", h("button.linkish", { onclick: () => { setStatus(r, "on"); rerender(); } }, "resume")])) : null) : null);
}
export const ongTag = t => { const o = ongOf(t); return o && o.status !== "done" ? h("span.ong-tag", { title: "Ongoing: ticking it is done for today; it asks again on later days" }, "ongoing · " + fmtH(hoursIn(rootOf(t)))) : null; };