import { state, save, uid, todayYmd, addDays, weekday, niceDate, DOW, DOW_LONG } from "./store.js";
import { h, icon, clear, modal, confirmBox, field, select, toast } from "./ui.js";
import { spans } from "./spans.js";

const KINDS = {
  weight:     { label: "Barbell",    unit: "lb",  loadLabel: "Weight (lb)", stepLabel: "Weight step (lb)" },
  bodyweight: { label: "Bodyweight", unit: "lb",  loadLabel: "Added (lb)",  stepLabel: "Added-weight step (lb)" },
  timed:      { label: "Timed",      unit: "s",   loadLabel: "Seconds",     stepLabel: "Time step (seconds)" },
  cardio:     { label: "Cardio",     unit: "mi",  loadLabel: "Distance (mi)", stepLabel: "Distance step (mi)" },
};
const DUMBBELL = { label: "Dumbbell", unit: "lb", loadLabel: "Each dumbbell (lb)", stepLabel: "Step per dumbbell (lb)" };
const isDb = ex => !!ex && ex.kind === "weight" && ex.equip === "dumbbell";
const kindInfo = (kind, db) => kind === "weight" && db ? DUMBBELL : KINDS[kind];
const exInfo = ex => kindInfo(ex.kind, isDb(ex));
const stepTxt = ex => `${ex.step ? "±" + ex.step : "—"} ${KINDS[ex.kind].unit}${isDb(ex) ? " each" : ""}`;
const TAGS = [
  { id: "hit",    label: "Hit goal", icon: "arrow-up",       hint: "Next time goes up: one more rep, or the weight step once you reach the top of the rep range" },
  { id: "easy",   label: "Too easy", icon: "chevrons-up",    hint: "Next time's rep goal is the reps you did (if that's past the top of the rep range, the weight step goes on instead)" },
  { id: "same",   label: "Same",     icon: "equal",          hint: "Next time stays the same" },
  { id: "hard",   label: "Too hard", icon: "arrow-down",     hint: "Next time goes down: one rep less, or the weight step once you're at the bottom of the rep range" },
  { id: "injury", label: "Injury",   icon: "first-aid-kit",  hint: "Next time stays the same" },
];
const DEFAULT_SETS = 2; // sets for a new exercise, unless you choose otherwise
const COLORS = ["coral", "purple", "teal", "green", "blue", "pink", "amber"];

const W = () => state.data.workouts;
const exById = id => W().exercises.find(e => e.id === id);
const typeById = id => W().types.find(t => t.id === id);
const round = n => Math.round(n * 100) / 100;

export function fmtLoad(kind, v, db) {
  if (v === "" || v == null) return "—";
  if (kind === "bodyweight") return Number(v) ? `BW +${v} lb` : "Bodyweight";
  if (kind === "weight" && db) return `2 × ${v} lb`;
  return `${v} ${KINDS[kind].unit}`;
}

/* ---------- navigation hook (set by app.js) ---------- */
let navigate = () => {};
export const setWorkoutNavigator = fn => navigate = fn;
const ui = { sub: "log", date: todayYmd(), typeId: null, draft: null, schemeType: null, progressEx: null };
let root = null;

export function openWorkoutLog(date) {
  ui.sub = "log"; ui.date = date; ui.typeId = null; ui.draft = null;
  navigate("workouts");
}

/* ---------- pausing (a vacation, an injury, a busy month) ---------- */
const pauseList = () => [...(W().pauses || []).map(p => ({ p, from: p.from, to: p.to, label: "" })), ...spans().filter(s => s.noWorkouts).map(s => ({ s, from: s.from.date, to: s.to.date, label: s.label }))]
  .sort((a, b) => a.from.localeCompare(b.from));
export function pausedOn(date) {
  let best = null;
  for (const x of pauseList()) if (date >= x.from && (!x.to || date <= x.to) && (!best || (best.to && (!x.to || x.to > best.to)))) best = x;
  return best;
}
export const plannedOn = date => typeById(W().schedule[weekday(date)]) || null; // (what the weekly plan says, paused or not)
export const pauseText = x => (x.to ? `until ${niceDate(x.to)}` : "until you resume") + (x.label ? ` (${x.label})` : "");
function endPause(x) {
  const today = todayYmd(), started = x.from < today;
  if (x.s) { delete x.s.noWorkouts; if (started) W().pauses.push({ id: uid(), from: x.from, to: addDays(today, -1) }); }
  else if (started) x.p.to = addDays(today, -1);
  else W().pauses = W().pauses.filter(p => p !== x.p);
  save();
}
function pausePanel(date, changed) {
  const today = todayYmd(), box = h("div.pause-panel.form");
  const draw = () => {
    box.replaceChildren();
    const list = pauseList().filter(x => !x.to || x.to >= today);
    for (const x of list) box.append(h("div.pause-row", {}, icon("player-pause"), h("span", {}, `${niceDate(x.from)} ${x.to ? "to " + niceDate(x.to) : "until you resume"}${x.label ? ` · ${x.label}` : ""}`),
      h("button.small", { onclick: () => { endPause(x); draw(); changed(); } }, x.from < today ? "Resume today" : "Remove")));
    const from = h("input", { type: "date", value: date }), to = h("input", { type: "date", value: addDays(date, 6) }), open = h("input", { type: "checkbox", onchange: () => { to.disabled = open.checked; } }), msg = h("div.field-error");
    box.append(h("div.pause-new", field("First day off", from), field("Last day off", to), h("button", { onclick: () => {
      if (!from.value || (!open.checked && !(to.value >= from.value))) { msg.textContent = "The last day off can't be before the first."; return; }
      W().pauses.push({ id: uid(), from: from.value, to: open.checked ? null : to.value }); save(); draw(); changed(); toast("Workouts paused", "ok");
    } }, icon("player-pause"), " Pause")), h("label.pause-open", {}, open, " No end date yet: until I resume"), msg);
  };
  draw();
  return box;
}
export function openPause(date, changed = () => {}) {
  modal({ title: "Pause workouts", body: h("div.form", h("p.muted", {}, "No workouts are asked for on these days. They count like rest days, and your weekly plan stays as it is."), pausePanel(date, changed)), buttons: [{ label: "Done", primary: true }] });
}

/* ---------- calendar hook ---------- */
export function workoutForDate(date) {
  const log = W().logs.find(l => l.date === date);
  if (log) return { name: log.name, done: true };
  const t = typeById(W().schedule[weekday(date)]);
  if (!t || pausedOn(date)) return null;
  const start = W().startDate || todayYmd();
  return { name: t.name, done: false, missed: date < todayYmd() && date >= start };
}

/* ---------- prefill + progression ---------- */
function lastEntry(exerciseId, typeId, date, excludeLogId) {
  const logs = W().logs.filter(l => l.date < date && l.id !== excludeLogId).sort((a, b) => b.date.localeCompare(a.date));
  for (const pref of [true, false]) {
    for (const l of logs) {
      if (pref && l.typeId !== typeId) continue;
      const e = l.entries.find(x => x.exerciseId === exerciseId);
      if (e) return { log: l, entry: e };
    }
  }
  return null;
}

const hasReps = e => !usesReps(e.kind) || (e.sets || []).some(s => s.reps !== "" && s.reps != null);
function repsFallback(exerciseId, typeId, date, skipLogId) {
  const since = addDays(date, -14);
  const logs = W().logs.filter(l => l.typeId === typeId && l.date < date && l.date >= since && l.id !== skipLogId).sort((a, b) => b.date.localeCompare(a.date));
  for (const l of logs) { const e = l.entries.find(x => x.exerciseId === exerciseId); if (e && hasReps(e)) return { log: l, entry: e }; }
  return null;
}

const usesReps = kind => kind === "weight" || kind === "bodyweight";
function repRange(item) {
  const min = Math.max(1, Number(item && item.reps) || 8);
  const max = Math.max(min, Number(item && item.repsMax) || min + 4);
  return { min, max };
}
function schemeItemFor(exerciseId, typeId) {
  const own = typeById(typeId);
  return (own && own.items.find(i => i.exerciseId === exerciseId)) || W().types.flatMap(t => t.items).find(i => i.exerciseId === exerciseId) || null;
}

function nextLoad(ex, last, range) {
  let base = Number(last.entry.load) || 0;
  if (ex.kind === "weight" && !!last.entry.dumbbell !== isDb(ex)) base = round(isDb(ex) ? base / 2 : base * 2);
  const tag = last.entry.tag;
  if (range && usesReps(ex.kind)) {
    const prev = Math.min(range.max, Math.max(range.min, Number(last.entry.goal) || range.min));
    if (tag === "easy") {
      const did = Math.max(0, ...(last.entry.sets || []).map(s => Number(s.reps) || 0));
      if (did > range.max) return { load: round(base + ex.step), change: +ex.step, goal: range.min, repChange: range.min - prev };
      if (did > prev) return { load: base, change: 0, goal: did, repChange: did - prev };
    }
    if (tag === "hit" || tag === "easy") return prev < range.max ? { load: base, change: 0, goal: prev + 1, repChange: +1 } : { load: round(base + ex.step), change: +ex.step, goal: range.min, repChange: range.min - prev };
    if (tag === "hard") return prev > range.min ? { load: base, change: 0, goal: prev - 1, repChange: -1 } : { load: Math.max(0, round(base - ex.step)), change: -ex.step, goal: range.min, repChange: 0 };
    return { load: base, change: 0, goal: prev, repChange: 0 };
  }
  if (tag === "hit" || tag === "easy") return { load: round(base + ex.step), change: +ex.step };
  if (tag === "hard") return { load: Math.max(0, round(base - ex.step)), change: -ex.step };
  return { load: base, change: 0 };
}

function makeEntry(item, ex, typeId, date, forceStart, rangeItem) {
  const last = forceStart ? null : lastEntry(ex.id, typeId, date);
  const range = usesReps(ex.kind) ? repRange(rangeItem || item) : null;
  let load = item.start ?? 0, change = null, goal = range ? range.min : 0, repChange = 0;
  if (last) { const nx = nextLoad(ex, last, range); load = nx.load; change = nx.change; if (range) { goal = nx.goal; repChange = nx.repChange; } }
  const n = ex.kind === "cardio" ? 1 : Math.max(1, item.sets || DEFAULT_SETS);
  const fb = last && !hasReps(last.entry) ? repsFallback(ex.id, typeId, date, last.log.id) : null;
  return {
    exerciseId: ex.id, name: ex.name, kind: ex.kind, dumbbell: isDb(ex), load, goal, range, minutes: item.minutes || 0,
    sets: [...Array(n)].map(() => ({ load, reps: "", mins: "" })),
    tag: null, notes: "", change, repChange, fromStart: !last,
    last: last ? { date: last.log.date, tag: last.entry.tag, notes: last.entry.notes, load: last.entry.load, sets: fb ? fb.entry.sets : last.entry.sets, dumbbell: !!(fb ? fb.entry : last.entry).dumbbell,
      repsFrom: fb ? fb.log.date : null } : null,
  };
}

/* ---------- phases: each workout's exercises in two parts, in the order you choose ---------- */
function ensurePhases(t) {
  if (!t || !t.items.length) return;
  let changed = false;
  if (!t.items.some(it => it.phase === 1 || it.phase === 2)) {
    const half = Math.ceil(t.items.length / 2);
    t.items.forEach((it, i) => { it.phase = i < half ? 1 : 2; }); changed = true;
  } else for (const it of t.items) if (it.phase !== 1 && it.phase !== 2) { it.phase = 2; changed = true; }
  const sorted = [...t.items].sort((a, b) => a.phase - b.phase); // stable: keeps your order within each phase
  if (sorted.some((it, i) => it !== t.items[i])) { t.items.splice(0, t.items.length, ...sorted); changed = true; }
  if (changed) save();
}
function saveOrderToScheme(d) {
  const t = typeById(d.typeId);
  if (!t) return;
  const used = new Set(), out = [];
  for (const e of d.entries) {
    if (e.oneOff) continue;
    const it = t.items.find(x => x.exerciseId === e.exerciseId && !used.has(x));
    if (it) { used.add(it); it.phase = e.phase; out.push(it); }
  }
  for (const it of t.items) if (!used.has(it)) out.push(it); // anything not in today's log keeps its phase, at the end
  t.items.splice(0, t.items.length, ...out);
  ensurePhases(t); save();
}

/* ---------- warm-up and cool-down: each workout's own tick-off checklists ---------- */
const WC = { warmup: { label: "Warm-up", icon: "flame", hint: "Bike, easy", amt: "5 min" }, cooldown: { label: "Cool-down", icon: "snowflake", hint: "Chest stretch", amt: "2 × 30 s" } };
const wcCopy = list => (list || []).filter(x => x && String(x.name || "").trim()).map(x => ({ id: x.id || uid(), name: x.name, amount: x.amount || "", done: false }));
function wcLogSection(d, key) {
  const list = d[key];
  if (!list || !list.length) {
    if (d.id) return null; // a log saved without one
    const t = typeById(d.typeId);
    return t ? h("div.wc-log.empty", h("span.wc-ic", {}, icon(WC[key].icon)), h("span.muted", {}, `No ${WC[key].label.toLowerCase()} for ${t.name} yet. `),
      h("button.link-btn", { onclick: () => { ui.sub = "scheme"; ui.schemeType = t.id; renderWorkouts(root); setTimeout(() => root.querySelector(`.wc-scheme[data-key="${key}"] input`)?.focus(), 0); } }, `Add ${WC[key].label.toLowerCase()} items`)) : null;
  }
  const done = list.filter(x => x.done).length;
  return h("div.wc-log.wc-" + key,
    h("div.phase-head", h("span.wc-ic", {}, icon(WC[key].icon)), h("strong", {}, WC[key].label), h("span.muted", {}, `${done} of ${list.length} done`)),
    list.map(it => {
      const cb = h("input", { type: "checkbox", checked: !!it.done, "aria-label": it.name });
      cb.addEventListener("change", () => { it.done = cb.checked; renderWorkouts(root); });
      return h("label.wc-item" + (it.done ? ".done" : ""), {}, cb, h("span.wc-name", {}, it.name), h("span.muted.wc-amt", {}, it.amount || ""));
    }));
}
function wcKnown(key) {
  const by = new Map();
  const add = (x, n, fromScheme) => { const name = String((x && x.name) || "").trim(); if (!name) return;
    const k = name.toLowerCase(), e = by.get(k) || { name, amount: "", n: 0, scheme: false };
    e.n += n; if (x.amount && (fromScheme || !e.scheme)) { e.amount = x.amount; e.scheme = e.scheme || fromScheme; } by.set(k, e); };
  for (const l of [...W().logs].sort((a, b) => a.date.localeCompare(b.date))) for (const x of l[key] || []) add(x, 1, false);
  for (const t of W().types) for (const x of t[key] || []) add(x, 3, true);
  return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
function wcSchemeSection(t, key) {
  const list = (t[key] ||= []);
  const known = wcKnown(key), here = new Set(list.map(x => String(x.name || "").trim().toLowerCase()));
  const row = (it, i) => {
    const name = h("input.wc-in", { value: it.name, placeholder: WC[key].hint, "aria-label": `${WC[key].label} item` });
    const amt = h("input.wc-in.wc-amt-in", { value: it.amount || "", placeholder: WC[key].amt, "aria-label": "Time or reps" });
    name.addEventListener("change", () => { it.name = name.value.trim() || it.name; save(); });
    amt.addEventListener("change", () => { it.amount = amt.value.trim(); save(); });
    const move = dir => { const j = i + dir; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; save(); renderWorkouts(root); };
    return h("div.wc-row", h("span.wc-ic", {}, icon(WC[key].icon)), name, amt,
      h("span.ex-actions",
        h("button.icon-btn", { title: "Move up", "aria-label": "Move up", disabled: i === 0, onclick: () => move(-1) }, icon("arrow-up")),
        h("button.icon-btn", { title: "Move down", "aria-label": "Move down", disabled: i === list.length - 1, onclick: () => move(1) }, icon("arrow-down")),
        h("button.icon-btn", { title: "Remove", "aria-label": "Remove", onclick: () => { list.splice(i, 1); save(); renderWorkouts(root); } }, icon("trash"))));
  };
  const dl = h("datalist", { id: "wc-known-" + key }, known.map(k => h("option", { value: k.name }, k.amount)));
  const nIn = h("input.wc-in", { placeholder: `Add: ${WC[key].hint}`, "aria-label": `New ${WC[key].label.toLowerCase()} item`, list: "wc-known-" + key });
  const aIn = h("input.wc-in.wc-amt-in", { placeholder: WC[key].amt, "aria-label": "Time or reps" });
  nIn.addEventListener("input", () => { const k = known.find(x => x.name.toLowerCase() === nIn.value.trim().toLowerCase()); if (k && k.amount && !aIn.value) aIn.value = k.amount; });
  const addItem = (name, amount) => { list.push({ id: uid(), name, amount }); save(); renderWorkouts(root);
    setTimeout(() => root.querySelector(`.wc-scheme[data-key="${key}"] .wc-add input`)?.focus(), 0); };
  const add = () => { if (!nIn.value.trim()) { nIn.focus(); return; } addItem(nIn.value.trim(), aIn.value.trim()); };
  for (const inp of [nIn, aIn]) inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  const others = known.filter(k => !here.has(k.name.toLowerCase())).slice(0, 14);
  return h("div.wc-scheme", { "data-key": key },
    h("div.ex-phase-head", h("span.wc-ic", {}, icon(WC[key].icon)), WC[key].label, h("span.muted", {}, list.length ? ` · ${list.length} item${list.length === 1 ? "" : "s"} · a checklist you tick off, no weights` : " · a checklist you tick off, no weights")),
    list.map(row),
    h("div.wc-row.wc-add", h("span.wc-ic", {}, icon("plus")), nIn, aIn, h("button.small", { onclick: add }, "Add")), dl,
    others.length ? h("div.wc-used", h("span.muted", {}, "Used before:"),
      others.map(k => h("button.wc-chip", { title: `Add ${k.name}${k.amount ? ` (${k.amount})` : ""} to ${t.name}`, onclick: () => addItem(k.name, k.amount) }, icon("plus"), k.name, k.amount ? h("span.muted", {}, ` · ${k.amount}`) : null))) : null);
}

function buildDraft(date, typeId) {
  const t = typeById(typeId);
  ensurePhases(t);
  return {
    id: null, date, typeId, name: t ? t.name : "Workout", note: "",
    warmup: wcCopy(t && t.warmup), cooldown: wcCopy(t && t.cooldown),
    entries: t ? t.items.map(it => { const ex = exById(it.exerciseId); if (!ex) return null; const e = makeEntry(it, ex, typeId, date, it.useStartOnce); e.phase = it.phase; return e; }).filter(Boolean) : [],
  };
}
function phaseEntries(d) {
  const t = typeById(d.typeId); ensurePhases(t);
  for (const e of d.entries) if (e.phase !== 1 && e.phase !== 2) e.phase = (t && (t.items.find(x => x.exerciseId === e.exerciseId) || {}).phase) || 2;
  const sorted = [...d.entries].sort((a, b) => a.phase - b.phase);
  d.entries.splice(0, d.entries.length, ...sorted);
}

/* ---------- render ---------- */
export function renderWorkouts(el) {
  root = el;
  clear(el);
  const tabs = h("div.subtabs",
    [["log", "Log", "notebook"], ["history", "History", "history"], ["scheme", "Scheme", "adjustments"]].map(([id, label, ic]) =>
      h("button" + (ui.sub === id ? ".on" : ""), { onclick: () => { ui.sub = id; renderWorkouts(root); } }, icon(ic), " " + label)));
  el.append(h("div.toolbar.wk-bar", h("h1.cal-title", {}, icon("barbell"), " Workouts"), h("div.spacer"), tabs));
  if (ui.sub === "log") el.append(logView());
  else if (ui.sub === "history") el.append(historyView());
  else el.append(schemeView());
}

/* ---------- log ---------- */
function logView() {
  const existing = W().logs.find(l => l.date === ui.date);
  if (!ui.draft || ui.draft.date !== ui.date) {
    if (existing) ui.draft = structuredClone(existing);
    else {
      const sched = pausedOn(ui.date) ? null : W().schedule[weekday(ui.date)];
      ui.typeId = ui.typeId || sched || null;
      ui.draft = ui.typeId ? buildDraft(ui.date, ui.typeId) : null;
    }
  }
  const d = ui.draft;
  const dateIn = h("input", { type: "date", value: ui.date, onchange: e => { ui.date = e.target.value || todayYmd(); ui.typeId = null; ui.draft = null; renderWorkouts(root); } });
  const sched = typeById(W().schedule[weekday(ui.date)]), paused = pausedOn(ui.date);
  const typeSel = select([["", "— pick a workout —"], ...W().types.map(t => [t.id, t.name])], d ? d.typeId : "", {
    disabled: !!(d && d.id),
    onchange: e => { ui.typeId = e.target.value || null; ui.draft = ui.typeId ? buildDraft(ui.date, ui.typeId) : null; renderWorkouts(root); },
  });
  const head = h("div.log-head",
    field("Date", dateIn), field("Workout", typeSel),
    h("div.log-sched", {}, paused ? `Workouts are paused ${pauseText(paused)}.` : sched ? `Scheme says ${DOW_LONG[weekday(ui.date)]} is ${sched.name}.` : `${DOW_LONG[weekday(ui.date)]} is a rest day in your scheme.`,
      d && d.id ? h("span.badge.green", {}, icon("check"), " Logged") : null),
    d && typeById(d.typeId) ? h("button.small.log-edit-scheme", { title: `Change ${typeById(d.typeId).name}'s exercises, warm-up and cool-down. This log stays as it is until you come back.`,
      onclick: () => { ui.sub = "scheme"; ui.schemeType = d.typeId; renderWorkouts(root); root.scrollTop = 0; } }, icon("adjustments"), ` Edit ${typeById(d.typeId).name}`) : null,
    h("button.small.log-pause", { title: "For a vacation or any time off: no workouts asked for on those days", onclick: () => openPause(ui.date, () => { if (ui.draft && !ui.draft.id && pausedOn(ui.date)) { ui.draft = null; ui.typeId = null; } renderWorkouts(root); }) }, icon("player-pause"), paused ? " Paused…" : " Pause workouts…"));
  if (!d) return h("div.log", head, h("div.empty", {}, icon("zzz"), h("p", {}, (paused ? "Workouts are paused." : "Rest day.") + " Pick a workout above if you trained anyway.")));

  phaseEntries(d);
  const list = h("div.entries", [1, 2].map(ph => {
    const cards = d.entries.map((en, i) => en.phase === ph ? entryCard(d, en, i) : null).filter(Boolean);
    return h("div.phase", { "data-phase": ph },
      h("div.phase-head", h("span.phase-num", {}, ph), h("strong", {}, `Phase ${ph}`), h("span.muted", {}, cards.length ? `${cards.length} exercise${cards.length === 1 ? "" : "s"} · drag the grip to reorder` : "Drag an exercise here")),
      cards.length ? cards : h("div.phase-empty", {}, "No exercises in this phase"));
  }));
  const note = h("textarea", { rows: 2, placeholder: "How the whole session went (optional)" }); note.value = d.note || "";
  note.addEventListener("input", () => d.note = note.value);
  const foot = h("div.log-foot",
    h("button", { onclick: () => pickExercise({ title: "Add an exercise to this workout only", askStart: "ifNew", date: d.date }, (ex, start) => {
      const e = makeEntry({ sets: DEFAULT_SETS, start }, ex, d.typeId, d.date, false, schemeItemFor(ex.id, d.typeId)); e.oneOff = true; d.entries.push(e); renderWorkouts(root);
    }) }, icon("plus"), " Add exercise (today only)"),
    field("Session notes", note),
    h("div.log-actions",
      d.id ? h("button.danger", { onclick: async () => {
        if (!(await confirmBox("Delete workout log", `Delete the ${d.name} log for ${niceDate(d.date)}? The calendar will show it as not done.`))) return;
        W().logs = W().logs.filter(l => l.id !== d.id); ui.draft = null; save(); renderWorkouts(root);
      } }, "Delete log") : null,
      h("div.spacer"),
      h("button.primary.big", { onclick: () => saveLog(d) }, icon("check"), d.id ? " Save changes" : " Save workout")));
  return h("div.log", head, wcLogSection(d, "warmup"), list, wcLogSection(d, "cooldown"), foot);
}

function entryCard(d, en, idx) {
  const ex = exById(en.exerciseId) || { step: 0, kind: en.kind, name: en.name };
  const k = kindInfo(en.kind, en.dumbbell);
  const each = en.dumbbell ? " each" : "";
  let pill = null;
  if (!d.id && en.last) {
    const reps = n => `${n} rep${Math.abs(n) === 1 ? "" : "s"}`;
    const easy = en.last.tag === "easy";
    if (en.change > 0) pill = h("span.badge.green", {}, icon(easy ? "chevrons-up" : "arrow-up"), ` +${en.change} ${k.unit}${each}${en.range ? `, back to ${reps(en.goal)} (${easy ? "too easy, past the top of the range" : "top of range"} last time)` : easy ? " (too easy last time)" : " (hit goal last time)"}`);
    else if (en.repChange > 0) pill = h("span.badge.green", {}, icon(easy ? "chevrons-up" : "arrow-up"), easy ? (Math.max(0, ...(en.last.sets || []).map(s => Number(s.reps) || 0)) === en.goal ? ` Goal ${en.goal} reps (too easy last time: you did ${en.goal})` : ` +${en.repChange} rep${en.repChange === 1 ? "" : "s"} (too easy last time)`) : ` +1 rep (hit goal last time)`);
    else if (en.change < 0) pill = h("span.badge.amber", {}, icon("arrow-down"), ` ${en.change} ${k.unit}${each} (too hard last time)`);
    else if (en.repChange < 0) pill = h("span.badge.amber", {}, icon("arrow-down"), ` −1 rep (too hard last time)`);
    else if (en.last.tag === "injury") pill = h("span.badge.red", {}, icon("first-aid-kit"), " Held (injury noted)");
    else pill = h("span.badge.blue", {}, icon("equal"), " Same as last time");
  } else if (!d.id && en.fromStart && en.kind !== "bodyweight") pill = h("span.badge.gray", {}, "Starting weight");
  if (en.oneOff) pill = h("span", {}, pill, " ", h("span.badge.purple", {}, "Today only"));

  const goalTxt = en.kind === "cardio" ? (en.minutes ? `goal ${en.minutes} min` : "") : en.kind === "timed" ? "" : `goal ${en.goal}` + (en.range ? ` · range ${en.range.min}–${en.range.max}` : "");
  const num = (obj, key, ph) => { const i = h("input.num", { type: "number", min: 0, step: "any", value: obj[key], placeholder: ph ?? "" }); i.addEventListener("input", () => obj[key] = i.value === "" ? "" : Number(i.value)); return i; };

  const repBox = inp => {
    const wrap = h("span.rep-box", inp, h("span.rep-check", { "aria-hidden": "true" }, icon("check")));
    const sync = () => wrap.classList.toggle("filled", inp.value !== "");
    inp.addEventListener("input", sync); sync();
    return wrap;
  };
  let table;
  if (en.kind === "cardio") {
    const s = en.sets[0];
    table = h("div.sets.cardio", h("span.sh", {}, k.loadLabel), h("span.sh", {}, "Time (min)" + (en.minutes ? ` · goal ${en.minutes}` : "")),
      num(s, "load"), num(s, "mins", en.minutes || ""));
  } else {
    table = h("div.sets" + (en.kind === "timed" ? ".timed" : ""),
      h("span.sh", {}, "Set"), h("span.sh", {}, k.loadLabel), en.kind === "timed" ? null : h("span.sh", {}, `Reps (${goalTxt})`),
      en.sets.map((s, i) => [h("span.setn", {}, i + 1), num(s, "load"), en.kind === "timed" ? null : repBox(num(s, "reps", en.goal || ""))]));
  }
  const setBtns = en.kind === "cardio" ? null : h("div.set-btns",
    h("button.small", { onclick: () => { const l = en.sets[en.sets.length - 1]; en.sets.push({ load: l ? l.load : en.load, reps: "", mins: "" }); renderWorkouts(root); } }, icon("plus"), " Set"),
    en.sets.length > 1 ? h("button.small", { onclick: () => { en.sets.pop(); renderWorkouts(root); } }, icon("minus"), " Set") : null);

  const tags = h("div.tags", h("span.muted", {}, "How did it go?"), TAGS.map(t =>
    h("button.tag.t-" + t.id + (en.tag === t.id ? ".on" : ""), { title: t.hint, onclick: () => { en.tag = en.tag === t.id ? null : t.id; renderWorkouts(root); } }, icon(t.icon), " " + t.label)));
  const notes = h("textarea", { rows: 1, placeholder: "Notes for this exercise" }); notes.value = en.notes || "";
  notes.addEventListener("input", () => en.notes = notes.value);

  const last = en.last ? h("div.lastline", icon("history"), ` Last time (${niceDate(en.last.date)}): `,
    en.kind === "cardio" ? `${fmtLoad(en.kind, en.last.sets[0] && en.last.sets[0].load)} in ${(en.last.sets[0] && en.last.sets[0].mins) || "?"} min`
      : en.last.sets.map(s => en.kind === "timed" ? `${s.load || "?"}s` : `${s.reps || "?"}×${en.kind === "bodyweight" ? (Number(s.load) ? "+" + s.load : "BW") : en.last.dumbbell ? `(2×${s.load})` : s.load}`).join(", "),
    en.last.repsFrom ? h("span.muted", { title: `No reps were written down on ${niceDate(en.last.date)}, so these are from your ${niceDate(en.last.repsFrom)} workout of the same type.` }, ` (reps from ${niceDate(en.last.repsFrom)})`) : "",
    en.last.tag ? ` · ${TAGS.find(t => t.id === en.last.tag).label}` : "",
    en.last.notes ? h("em", {}, ` — "${en.last.notes}"`) : null) : null;

  return h("div.entry-card", { "data-idx": idx },
    h("div.entry-head", h("span.drag-grip", { title: "Drag to reorder (or into the other phase)", "aria-label": "Drag to reorder", onpointerdown: e => dragEntry(e, d, idx) }, icon("grip-vertical")),
      h("span.entry-name", {}, en.name), h("span.badge.gray", {}, k.label), pill, h("div.spacer"),
      h("button.icon-btn", { title: "Swap for another exercise, today only", "aria-label": "Swap exercise", onclick: () => pickExercise({ title: `Swap ${en.name} for today`, askStart: "ifNew", date: d.date }, (nex, start) => {
        const e = makeEntry({ sets: en.sets.length, start, minutes: en.minutes }, nex, d.typeId, d.date, false, schemeItemFor(nex.id, d.typeId) || (en.range && { reps: en.range.min, repsMax: en.range.max })); e.oneOff = true; d.entries[idx] = e; renderWorkouts(root);
      }) }, icon("replace")),
      h("button.icon-btn", { title: "Remove from today's workout", "aria-label": "Remove exercise", onclick: () => { d.entries.splice(idx, 1); renderWorkouts(root); } }, icon("trash"))),
    last, table, setBtns, tags, notes);
}

function dragEntry(e, d, idx) {
  if (e.button !== 0) return;
  e.preventDefault();
  const card = e.currentTarget.closest(".entry-card"), x0 = e.clientX, y0 = e.clientY;
  let ghost = null, drop = null;
  const line = h("div.drop-line");
  const where = y => {
    for (const ph of root.querySelectorAll(".phase")) {
      const r = ph.getBoundingClientRect();
      if (y < r.top - 8 || y > r.bottom + 8) continue;
      const phase = Number(ph.dataset.phase), cards = [...ph.querySelectorAll(".entry-card")].filter(c => c !== card);
      for (const c of cards) { const cr = c.getBoundingClientRect(); if (y < cr.top + cr.height / 2) return { phase, before: Number(c.dataset.idx), el: c, pos: "before" }; }
      return { phase, before: null, el: cards[cards.length - 1] || ph.querySelector(".phase-empty") || ph.querySelector(".phase-head"), pos: "after" };
    }
    return null;
  };
  const move = m => {
    if (!ghost) {
      if (Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) < 6) return;
      ghost = h("div.entry-ghost", {}, icon("grip-vertical"), " ", d.entries[idx].name);
      document.body.append(ghost); card.classList.add("dragging"); document.body.classList.add("dragging-todo");
    }
    ghost.style.left = m.clientX + 10 + "px"; ghost.style.top = m.clientY + 6 + "px";
    drop = where(m.clientY);
    if (drop && drop.el) drop.pos === "before" ? drop.el.before(line) : drop.el.after(line); else line.remove();
  };
  const up = () => {
    document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
    if (!ghost) return;
    ghost.remove(); line.remove(); card.classList.remove("dragging"); document.body.classList.remove("dragging-todo");
    if (!drop) return;
    const en = d.entries[idx], target = drop.before == null ? null : d.entries[drop.before];
    d.entries.splice(idx, 1);
    en.phase = drop.phase;
    let at = target ? d.entries.indexOf(target) : -1;
    if (at < 0) { // end of that phase
      at = d.entries.length; for (let i = d.entries.length - 1; i >= 0; i--) if (d.entries[i].phase <= drop.phase) { at = i + 1; break; } if (!d.entries.some(x => x.phase <= drop.phase)) at = 0;
    }
    d.entries.splice(at, 0, en);
    saveOrderToScheme(d);
    renderWorkouts(root);
    toast(`Order saved: ${d.name} will start this way next time.`, "ok");
  };
  document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
}

export const logDraft = { get: () => ui.draft, set: d => { ui.draft = d; if (d) { ui.date = d.date; ui.typeId = d.typeId; } } };
export function markDone(date) { const id = W().schedule[weekday(date)]; if (!id || W().logs.some(l => l.date === date)) return null; return storeLog(buildDraft(date, id)); }
function saveLog(d) {
  const clean = storeLog(d); renderWorkouts(root);
  const untagged = clean.entries.filter(e => !e.tag).length;
  toast(untagged ? `Workout saved. ${untagged} exercise${untagged > 1 ? "s have" : " has"} no tag, so the weight stays the same next time.` : "Workout saved", "ok");
}
function storeLog(d) {
  for (const en of d.entries) {
    if (en.tag === "hit" && en.goal && usesReps(en.kind)) for (const s of en.sets) if (s.reps === "") s.reps = en.goal;
    const typed = en.sets.filter(s => s.load !== "").map(s => Number(s.load));
    en.load = typed.length ? Math.max(...typed) : en.load;
  }
  const clean = { id: d.id || uid(), date: d.date, typeId: d.typeId, name: d.name, note: d.note || "", savedAt: new Date().toISOString(),
    entries: d.entries.map(e => ({ exerciseId: e.exerciseId, name: e.name, kind: e.kind, ...(e.dumbbell ? { dumbbell: true } : {}), load: e.load, goal: e.goal, minutes: e.minutes, sets: e.sets, tag: e.tag, notes: e.notes, oneOff: !!e.oneOff, phase: e.phase })),
    ...(d.warmup && d.warmup.length ? { warmup: d.warmup } : {}), ...(d.cooldown && d.cooldown.length ? { cooldown: d.cooldown } : {}) };
  W().logs = W().logs.filter(l => l.id !== clean.id && l.date !== clean.date);
  W().logs.push(clean);
  const t = typeById(d.typeId);
  if (t) for (const it of t.items) if (clean.entries.some(e => e.exerciseId === it.exerciseId)) delete it.useStartOnce;
  ui.draft = null; save(); return clean;
}

/* ---------- history ---------- */
function historyView() {
  const logs = [...W().logs].sort((a, b) => b.date.localeCompare(a.date));
  const exSel = select([["", "— pick an exercise —"], ...W().exercises.map(e => [e.id, e.name])], ui.progressEx || "", {
    onchange: e => { ui.progressEx = e.target.value || null; renderWorkouts(root); } });
  let progress = null;
  if (ui.progressEx) {
    const ex = exById(ui.progressEx);
    const rows = logs.flatMap(l => l.entries.filter(e => e.exerciseId === ui.progressEx).map(e => ({ l, e })));
    progress = rows.length ? h("table.ptable", h("tr", h("th", {}, "Date"), h("th", {}, "Workout"), h("th", {}, ex.kind === "cardio" ? "Distance" : "Top load"), h("th", {}, "Sets"), h("th", {}, "Tag"), h("th", {}, "Notes")),
      rows.map(({ l, e }) => h("tr", h("td", {}, niceDate(l.date)), h("td", {}, l.name), h("td", {}, fmtLoad(e.kind, e.load, e.dumbbell)),
        h("td", {}, e.kind === "cardio" ? `${(e.sets[0] && e.sets[0].mins) || "?"} min` : e.sets.map(s => e.kind === "timed" ? `${s.load || "?"}s` : s.reps || "?").join(" / ")),
        h("td", {}, e.tag ? TAGS.find(t => t.id === e.tag).label : ""), h("td.muted", {}, e.notes || ""))))
      : h("p.muted", {}, "No logs for this exercise yet.");
  }
  return h("div.history",
    h("div.card", h("h2", {}, "Exercise progress"), field("Exercise", exSel), progress),
    h("div.card", h("h2", {}, "All workouts"),
      logs.length ? h("div.hist-list", logs.map(l => h("button.hist-row", { onclick: () => { ui.sub = "log"; ui.date = l.date; ui.draft = null; renderWorkouts(root); } },
        h("span.hist-date", {}, niceDate(l.date)), h("span.hist-name", {}, l.name),
        h("span.hist-sum", {}, l.entries.map(e => `${e.name} ${fmtLoad(e.kind, e.load, e.dumbbell)}${e.tag === "hit" ? " ↑" : e.tag === "easy" ? " ⇈" : e.tag === "hard" ? " ↓" : ""}`).join(" · ")))))
        : h("p.muted", {}, "Nothing logged yet. Workouts you save show up here.")));
}

/* ---------- scheme editor ---------- */
function schemeView() {
  const plan = h("div.card",
    h("div.card-head", h("h2", {}, "Weekly plan"), h("span.muted", {}, "Missed workouts stay on their day, unchecked in red.")),
    h("div.week-plan", [1, 2, 3, 4, 5, 6, 0].map(d => h("div.plan-day", h("span.muted", {}, DOW[d]),
      select([["", "Rest"], ...W().types.map(t => [t.id, t.name]), ["__new", "+ New workout…"]], W().schedule[d] || "", { onchange: e => {
        if (e.target.value === "__new") { editType(null, n => { W().schedule[d] = n.id; }); renderWorkouts(root); return; }
        W().schedule[d] = e.target.value || null; save(); renderWorkouts(root); } })))),
    h("div.card-head.pause-head", h("h3", {}, "Pause workouts"), h("span.muted", {}, "For a vacation or any time off. Your plan stays as it is.")), pausePanel(todayYmd(), () => {}));

  if (!ui.schemeType || !typeById(ui.schemeType)) ui.schemeType = W().types[0] && W().types[0].id;
  const t = typeById(ui.schemeType);
  const typeChips = h("div.type-chips",
    W().types.map(x => h("button.type-chip.c-" + x.color + (x.id === ui.schemeType ? ".on" : ""), { onclick: () => { ui.schemeType = x.id; renderWorkouts(root); } }, x.name)),
    h("button.type-chip.add", { title: "Make a new workout day with your own name", onclick: () => editType(null) }, icon("plus"), " New workout"));

  let table = null;
  if (t) {
    ensurePhases(t);
    const target = (it, ex) => ex.kind === "cardio" ? `${it.start ?? "?"} mi${it.minutes ? ` · ${it.minutes} min` : ""}` : ex.kind === "timed" ? `${it.sets} × ${it.start ?? "?"}s` : `${it.sets} × ${repRange(it).min}–${repRange(it).max}`;
    const row = (it, i) => {
        const ex = exById(it.exerciseId); if (!ex) return null;
        const up = () => { const p = t.items[i - 1]; if (p.phase !== it.phase) it.phase = p.phase; else [t.items[i - 1], t.items[i]] = [t.items[i], t.items[i - 1]]; save(); renderWorkouts(root); };
        const down = () => { const n = t.items[i + 1]; if (n.phase !== it.phase) it.phase = n.phase; else [t.items[i + 1], t.items[i]] = [t.items[i], t.items[i + 1]]; save(); renderWorkouts(root); };
        return h("div.ex-row", { "data-i": i },
          h("span.ex-name", {}, h("span.drag-grip", { title: "Drag up or down to reorder (or into the other phase). Drag onto the exercise library to take it out.", "aria-label": "Drag to reorder",
            onpointerdown: e => schemeDrag(e, ex.name, true, drop => dropRow(t, it, ex, drop)) }, icon("grip-vertical")), ex.name, startBadge(it, ex)),
          h("span", {}, target(it, ex)), h("span", {}, stepTxt(ex)), h("span.badge.gray", {}, exInfo(ex).label),
          h("span.ex-actions",
            h("button.icon-btn", { title: "Move up", "aria-label": "Move up", disabled: i === 0 && it.phase === 1, onclick: () => { if (i === 0) { it.phase = 1; save(); renderWorkouts(root); } else up(); } }, icon("arrow-up")),
            h("button.icon-btn", { title: "Move down", "aria-label": "Move down", disabled: i === t.items.length - 1 && it.phase === 2, onclick: () => { if (i === t.items.length - 1) { it.phase = 2; save(); renderWorkouts(root); } else down(); } }, icon("arrow-down")),
            h("button.icon-btn.phase-btn", { title: `Move to Phase ${3 - it.phase}`, "aria-label": `Move to Phase ${3 - it.phase}`, onclick: () => { it.phase = 3 - it.phase; ensurePhases(t); save(); renderWorkouts(root); } }, `P${3 - it.phase}`),
            h("button.icon-btn", { title: "Edit sets, reps and step", "aria-label": "Edit", onclick: () => editItem(t, it, ex) }, icon("pencil")),
            h("button.icon-btn", { title: "Replace with another exercise", "aria-label": "Replace", onclick: () => pickExercise({ title: `Replace ${ex.name}`, askStart: "always", item: it }, (nex, start, vals) => {
              t.items[i] = { exerciseId: nex.id, ...vals, start, useStartOnce: true, phase: it.phase }; save(); renderWorkouts(root); toast(`${ex.name} replaced with ${nex.name}`, "ok");
            }) }, icon("replace")),
            h("button.icon-btn", { title: "Remove from this workout", "aria-label": "Remove", onclick: async () => {
              if (!(await confirmBox("Remove exercise", `Remove ${ex.name} from ${t.name}? Your past logs keep it.`, "Remove"))) return;
              t.items.splice(i, 1); save(); renderWorkouts(root);
            } }, icon("trash"))));
    };
    table = h("div.ex-table",
      wcSchemeSection(t, "warmup"),
      h("div.ex-row.head", h("span", {}, "Exercise"), h("span", {}, "Target"), h("span", {}, "Step"), h("span", {}, "Type"), h("span")),
      [1, 2].map(ph => { const rows = t.items.map((it, i) => it.phase === ph ? row(it, i) : null).filter(Boolean);
        return h("div.ex-phase", { "data-phase": ph }, h("div.ex-phase-head", h("span.phase-num", {}, ph), `Phase ${ph}`),
          rows.length ? rows : h("div.ex-phase-empty", {}, "Drag an exercise here")); }),
      wcSchemeSection(t, "cooldown"),
      h("div.ex-foot",
        h("button", { onclick: () => pickExercise({ title: `Add an exercise to ${t.name}`, askStart: "always" }, (ex, start, vals) => {
          t.items.push({ exerciseId: ex.id, ...vals, start, useStartOnce: true }); save(); renderWorkouts(root);
        }) }, icon("plus"), " Add exercise"),
        h("div.spacer"),
        h("button", { onclick: () => editType(t) }, icon("pencil"), " Rename / color"),
        h("button.danger", { onclick: async () => {
          if (!(await confirmBox("Delete workout", `Delete the ${t.name} workout? Days that use it become rest days. Past logs are kept.`))) return;
          W().types = W().types.filter(x => x !== t);
          for (const k of Object.keys(W().schedule)) if (W().schedule[k] === t.id) W().schedule[k] = null;
          ui.schemeType = null; save(); renderWorkouts(root);
        } }, icon("trash"), " Delete workout")));
  }
  const lib = h("div.card.lib-card", h("div.card-head", h("h2", {}, "Exercise library"), h("span.muted", {}, t ? `Drag an exercise into ${t.name} above, or drag one out of it onto here. Step sizes belong to the exercise and apply in every workout.` : "Step sizes belong to the exercise and apply in every workout.")),
    h("div.lib", W().exercises.map(ex => { const b = h("button.lib-item", { title: t ? `Click to edit · drag into ${t.name}` : "Click to edit",
      onclick: () => { if (b._dragged) return; editExercise(ex); },
      onpointerdown: e => { if (t) schemeDrag(e, ex.name, false, drop => dropFromLibrary(t, ex, drop)); } }, h("span", {}, ex.name), h("span.muted", {}, `${exInfo(ex).label} · ${stepTxt(ex)}`)); return b; })));
  return h("div.scheme", plan, h("div.card", h("div.card-head", h("h2", {}, "Workouts")), typeChips, table), lib);
}

/* ---------- dragging in the scheme editor ---------- */
function schemeDrag(e, label, fromRow, onDrop) {
  if (e.button !== 0) return;
  const src = e.currentTarget, rowEl = fromRow ? src.closest(".ex-row") : null, x0 = e.clientX, y0 = e.clientY;
  if (fromRow) e.preventDefault();
  let ghost = null, drop = null;
  const line = h("div.drop-line"), libEl = root.querySelector(".lib-card");
  const inside = (el, x, y, pad = 0) => { const r = el.getBoundingClientRect(); return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad; };
  const where = (x, y) => {
    if (fromRow && libEl && inside(libEl, x, y)) return { out: true };
    for (const ph of root.querySelectorAll(".ex-phase")) {
      if (!inside(ph, x, y, 8)) continue;
      const phase = Number(ph.dataset.phase), rows = [...ph.querySelectorAll(".ex-row[data-i]")].filter(c => c !== rowEl);
      for (const c of rows) { const cr = c.getBoundingClientRect(); if (y < cr.top + cr.height / 2) return { phase, before: Number(c.dataset.i), el: c, pos: "before" }; }
      return { phase, before: null, el: rows[rows.length - 1] || ph.querySelector(".ex-phase-empty") || ph.querySelector(".ex-phase-head"), pos: "after" };
    }
    return null;
  };
  const move = m => {
    if (!ghost) {
      if (Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) < 6) return;
      ghost = h("div.entry-ghost", {}, icon("grip-vertical"), " ", label);
      document.body.append(ghost); rowEl && rowEl.classList.add("dragging"); document.body.classList.add("dragging-todo"); src._dragged = true;
      window.getSelection()?.removeAllRanges();
    }
    ghost.style.left = m.clientX + 10 + "px"; ghost.style.top = m.clientY + 6 + "px";
    drop = where(m.clientX, m.clientY);
    libEl && libEl.classList.toggle("drop-out", !!(drop && drop.out));
    ghost.classList.toggle("out", !!(drop && drop.out));
    if (drop && drop.el) drop.pos === "before" ? drop.el.before(line) : drop.el.after(line); else line.remove();
  };
  const up = () => {
    document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
    if (!ghost) return;
    ghost.remove(); line.remove(); rowEl && rowEl.classList.remove("dragging"); document.body.classList.remove("dragging-todo");
    libEl && libEl.classList.remove("drop-out");
    setTimeout(() => { src._dragged = false; }, 0); // the click that ends a drag doesn't open anything
    if (!drop) return;
    const t = typeById(ui.schemeType);
    if (t && drop.before != null) drop.target = t.items[drop.before];
    onDrop(drop);
  };
  document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
}
function placeItem(t, it, drop) {
  const was = t.items.indexOf(it);
  if (was >= 0) t.items.splice(was, 1);
  it.phase = drop.phase;
  let at = drop.target && drop.target !== it ? t.items.indexOf(drop.target) : -1;
  if (at < 0) { at = 0; t.items.forEach((x, i) => { if (x.phase <= drop.phase) at = i + 1; }); }
  t.items.splice(at, 0, it);
  ensurePhases(t);
}
function dropRow(t, it, ex, drop) {
  if (drop.out) {
    const at = t.items.indexOf(it);
    t.items.splice(at, 1); save(); renderWorkouts(root);
    undoToast(`${ex.name} taken out of ${t.name}. Past logs keep it.`, () => { t.items.splice(Math.min(at, t.items.length), 0, it); save(); renderWorkouts(root); });
    return;
  }
  placeItem(t, it, drop); save(); renderWorkouts(root);
}
function dropFromLibrary(t, ex, drop) {
  if (drop.out) return;
  if (t.items.some(it => it.exerciseId === ex.id)) { toast(`${ex.name} is already in ${t.name}. Drag it by its grip to move it.`); return; }
  pickExercise({ title: `Add ${ex.name} to ${t.name}`, askStart: "always", preset: ex.id }, (nex, start, vals) => {
    placeItem(t, { exerciseId: nex.id, ...vals, start, useStartOnce: true }, drop); save(); renderWorkouts(root);
    toast(`${nex.name} added to ${t.name}`, "ok");
  });
}
function undoToast(text, undo) {
  document.querySelector(".toast.undo")?.remove();
  const el = h("div.toast.ok.undo", {}, text, " ", h("button.small", { onclick: () => { el.remove(); undo(); } }, "Undo"));
  document.body.append(el);
  setTimeout(() => el.classList.add("out"), 7000);
  setTimeout(() => el.remove(), 7400);
}

function editType(t, onCreate) {
  const name = h("input", { value: t ? t.name : "", placeholder: "Upper body, Full body, Sprints…" });
  let color = t ? t.color : COLORS[W().types.length % COLORS.length];
  const sw = h("div.swatches", COLORS.map(c => { const b = h("button.swatch.c-" + c + (c === color ? ".on" : ""), { type: "button", "aria-label": c, onclick: () => { color = c; sw.querySelectorAll(".swatch").forEach(x => x.classList.remove("on")); b.classList.add("on"); } }); return b; }));
  const msg = h("div.field-error");
  modal({ title: t ? "Edit workout" : "New workout day", body: h("div.form", field("Name", name, t ? null : "Type any name. Then add its exercises: drag them in from the Exercise library, or click Add exercise."), field("Color", sw), msg), buttons: [
    { label: "Cancel" },
    { label: t ? "Save" : "Create", primary: true, onClick: () => {
      if (!name.value.trim()) { msg.textContent = "Give the workout a name."; return false; }
      const same = W().types.find(x => x !== t && x.name.toLowerCase() === name.value.trim().toLowerCase());
      if (same) { msg.textContent = `You already have a workout called ${same.name}.`; return false; }
      if (t) Object.assign(t, { name: name.value.trim(), color });
      else { const n = { id: uid(), name: name.value.trim(), color, items: [] }; W().types.push(n); ui.schemeType = n.id; onCreate && onCreate(n); }
      save(); renderWorkouts(root);
    } }] });
}

const hasHistory = ex => W().logs.some(l => l.entries.some(e => e.exerciseId === ex.id));
function startBadge(it, ex) {
  if (ex.kind !== "weight") return null;
  if (it.start == null || it.start === "") return h("span.badge.red", { title: "Click the pencil to set one" }, " no starting weight");
  if (!it.useStartOnce && hasHistory(ex)) return null;
  return h("span.badge.gray", { title: "What the next workout starts from" }, ` start ${fmtLoad(ex.kind, it.start, isDb(ex))}`);
}

function editItem(t, it, ex) {
  const sets = h("input", { type: "number", min: 1, value: it.sets || DEFAULT_SETS });
  const reps = h("input", { type: "number", min: 1, value: repRange(it).min });
  const repsMax = h("input", { type: "number", min: 1, value: repRange(it).max });
  const secs = h("input", { type: "number", min: 1, value: it.start || 30 });
  const mins = h("input", { type: "number", min: 0, value: it.minutes || "" });
  const step = h("input", { type: "number", min: 0, step: "any", value: ex.step });
  const startW = h("input", { type: "number", min: 0, step: "any", value: it.start ?? "", placeholder: "135" });
  const startF = ex.kind === "weight" ? field(isDb(ex) ? "Starting weight of each dumbbell (lb)" : "Starting weight (lb)", startW,
    hasHistory(ex) ? "Change it and your next workout starts from this weight; progression carries on from there." : "Your first workout starts from this weight.") : null;
  const msg = h("div.field-error");
  const rows = ex.kind === "cardio" ? [field("Goal time (min)", mins)]
    : ex.kind === "timed" ? [h("div.row2", field("Sets", sets), field("Seconds per hold (goal)", secs))]
    : [field("Sets", sets), h("div.row2", field("Fewest reps", reps), field("Most reps", repsMax)),
       h("p.field-hint", {}, "Hit goal adds a rep each time until the most reps, then adds the weight step and starts again from the fewest."), startF];
  modal({ title: `${ex.name} in ${t.name}`, body: h("div.form", rows, field(exInfo(ex).stepLabel, step, "Used in every workout that has this exercise."), msg), buttons: [
    { label: "Cancel" },
    { label: "Save", primary: true, onClick: () => {
      if (Number(step.value) < 0 || step.value === "") { msg.textContent = "Enter a step of 0 or more."; return false; }
      if (usesReps(ex.kind) && Number(repsMax.value) < Number(reps.value)) { msg.textContent = "Most reps can't be fewer than fewest reps."; return false; }
      if (startF && (startW.value === "" || Number(startW.value) < 0)) { msg.textContent = "Enter a starting weight."; startW.focus(); return false; }
      if (startF && Number(startW.value) !== it.start) { it.start = Number(startW.value); it.useStartOnce = true; }
      it.sets = Number(sets.value) || 1; it.reps = Number(reps.value) || 1; if (usesReps(ex.kind)) it.repsMax = Number(repsMax.value) || it.reps; it.minutes = Number(mins.value) || 0;
      if (ex.kind === "timed") it.start = Number(secs.value) || it.start;
      ex.step = Number(step.value);
      save(); renderWorkouts(root);
    } }] });
}

function editExercise(ex) {
  const name = h("input", { value: ex.name });
  const step = h("input", { type: "number", min: 0, step: "any", value: ex.step });
  const equip = ex.kind === "weight" ? select([["barbell", "Barbell (one weight)"], ["dumbbell", "Dumbbells (weight of each, shown as 2 ×)"]], isDb(ex) ? "dumbbell" : "barbell") : null;
  const stepField = field(exInfo(ex).stepLabel, step);
  if (equip) equip.addEventListener("change", () => stepField.querySelector(".field-label").textContent = kindInfo("weight", equip.value === "dumbbell").stepLabel);
  const msg = h("div.field-error");
  modal({ title: "Edit exercise", body: h("div.form", field("Name", name),
    equip ? field("Equipment", equip, "Switching converts the weights: 130 lb on a barbell becomes 2 × 65 lb dumbbells, and back.") : null, stepField, msg), buttons: [
    { label: "Cancel" },
    { label: "Save", primary: true, onClick: () => {
      if (!name.value.trim()) { msg.textContent = "Give the exercise a name."; return false; }
      ex.name = name.value.trim(); ex.step = Number(step.value) || 0;
      if (equip && (equip.value === "dumbbell") !== isDb(ex)) {
        const toDb = equip.value === "dumbbell";
        if (toDb) ex.equip = "dumbbell"; else delete ex.equip;
        for (const t of W().types) for (const it of t.items) if (it.exerciseId === ex.id && it.start != null) it.start = round(toDb ? it.start / 2 : it.start * 2);
      }
      save(); renderWorkouts(root);
    } }] });
}

function pickExercise({ title, askStart, item, date, preset }, done) {
  const lib = select([["new", "+ New exercise…"], ...W().exercises.map(e => [e.id, `${e.name} (${exInfo(e).label})`])], preset || "new");
  const name = h("input", { placeholder: "Incline dumbbell press" });
  const kind = select([["weight", "Barbell"], ["dumbbell", "Dumbbell"], ...Object.entries(KINDS).filter(([k]) => k !== "weight").map(([k, v]) => [k, v.label])], "weight");
  const step = h("input", { type: "number", min: 0, step: "any", value: 5 });
  const sets = h("input", { type: "number", min: 1, value: (item && item.sets) || DEFAULT_SETS });
  const reps = h("input", { type: "number", min: 1, value: repRange(item).min });
  const repsMax = h("input", { type: "number", min: 1, value: repRange(item).max });
  const mins = h("input", { type: "number", min: 0, value: (item && item.minutes) || "" });
  const start = h("input", { type: "number", min: 0, step: "any", placeholder: "135" });
  const startLabel = h("span.field-label");
  const startField = h("label.field", {}, startLabel, start, h("span.field-hint", {}, ""));
  const newBox = h("div", h("div.row2", field("Name", name), field("Type", kind)), field("Step", step));
  const repsF = h("div.row2", field("Fewest reps", reps), field("Most reps", repsMax)), setsF = field("Sets", sets), minsF = field("Goal time (min)", mins);
  const msg = h("div.field-error");
  const pickedKind = () => lib.value === "new" ? kind.value : isDb(exById(lib.value)) ? "dumbbell" : exById(lib.value).kind;
  const curKind = () => pickedKind() === "dumbbell" ? "weight" : pickedKind();
  const sync = () => {
    newBox.style.display = lib.value === "new" ? "" : "none";
    const k = curKind();
    startLabel.textContent = pickedKind() === "dumbbell" ? "Starting weight of each dumbbell (lb)" : k === "bodyweight" ? "Starting added weight (lb, 0 for none)" : k === "timed" ? "Starting seconds per hold" : k === "cardio" ? "Starting distance (mi)" : "Starting weight (lb)";
    repsF.style.display = usesReps(k) ? "" : "none";
    setsF.style.display = k === "cardio" ? "none" : "";
    minsF.style.display = k === "cardio" ? "" : "none";
    const hist = lib.value !== "new" && date && lastEntry(lib.value, null, date + "~");
    startField.style.display = k !== "bodyweight" && (askStart === "always" || !hist) ? "" : "none";
  };
  lib.addEventListener("change", sync); kind.addEventListener("change", sync); sync();
  modal({ title, body: h("div.form", field("Exercise", lib), newBox, setsF, repsF, minsF, startField, msg), buttons: [
    { label: "Cancel" },
    { label: "Use this exercise", primary: true, onClick: () => {
      msg.textContent = "";
      let ex;
      if (lib.value === "new") {
        if (!name.value.trim()) { msg.textContent = "Give the exercise a name."; return false; }
        const dupe = W().exercises.find(e => e.name.toLowerCase() === name.value.trim().toLowerCase());
        if (dupe) { msg.textContent = `${dupe.name} is already in your library. Pick it from the list.`; return false; }
      }
      const needStart = startField.style.display !== "none";
      if (needStart && start.value === "") { msg.textContent = "Enter a starting amount."; start.focus(); return false; }
      if (usesReps(curKind()) && Number(repsMax.value) < Number(reps.value)) { msg.textContent = "Most reps can't be fewer than fewest reps."; return false; }
      if (lib.value === "new") { ex = { id: uid(), name: name.value.trim(), kind: curKind(), step: Number(step.value) || 0, ...(kind.value === "dumbbell" ? { equip: "dumbbell" } : {}) }; W().exercises.push(ex); }
      else ex = exById(lib.value);
      const k = ex.kind;
      const vals = { sets: k === "cardio" ? 1 : Number(sets.value) || DEFAULT_SETS, reps: usesReps(k) ? Number(reps.value) || 8 : 0, ...(usesReps(k) ? { repsMax: Math.max(Number(reps.value) || 8, Number(repsMax.value) || 0) } : {}), minutes: k === "cardio" ? Number(mins.value) || 0 : 0 };
      done(ex, needStart ? Number(start.value) : ex.kind === "bodyweight" && askStart === "always" ? 0 : undefined, vals);
      save();
    } }] });
}
