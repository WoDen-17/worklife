import * as G from "./link.js";
import { state, loadAll, onChange, uid, todayYmd, addDays, mondayOf, parseYmd, ymd, MONTHS, DOW, DOW_LONG, CATEGORIES, fmtTime, niceDate, weekday, toMin, fromMin, SLOT, DAY_START_MIN, DAY_END_MIN } from "./js/store.js";
import { h, icon, clear, modal, select, confirmBox, toast } from "./js/ui.js";
import { applyTheme, catVars } from "./js/themes.js";
import { holidaysOn, HOLIDAY_GROUPS } from "./js/holidays.js";
import { birthdaysOn } from "./js/birthdays.js";
import { topicOf, timeIn, boldParts } from "./js/topics.js";
import { spansOn } from "./js/spans.js";
import { activitiesOn, timeOptions } from "./js/calendar.js";
import { todosOn, loadTasks, isWork, isImportant, repeatRoot } from "./js/tasks.js";
import { workoutForDate, renderWorkouts, setWorkoutNavigator, openWorkoutLog, logDraft, markDone, pausedOn, plannedOn, pauseText } from "./js/workouts.js";
import { lockedInOn, goalsFor, status as goalStatus, dayResult, OUTCOME_NAME, resetLockedIn } from "./js/lockedin.js";
import { applyOp } from "./js/phoneops.js";
import { progress, entryText, series } from "./progress.js";

const app = document.getElementById("app");
if (navigator.standalone) document.documentElement.classList.add("standalone"); // (opened from the Home Screen)
const copy = o => JSON.parse(JSON.stringify(o));

/* ---------- the copy kept on the phone ---------- */
const idb = () => new Promise((ok, no) => { const r = indexedDB.open("worklife", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (mode, fn) => { const d = await idb(); try { return await new Promise((ok, no) => { const r = fn(d.transaction("kv", mode).objectStore("kv")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } finally { d.close(); } };
let snap = null; // { cal, tasks, tag, sent (when WorkLife sent it), at (when it was last looked for) }
let ops = []; try { ops = JSON.parse(localStorage.getItem("wl-ops")) || []; } catch {}
const keepOps = () => localStorage.setItem("wl-ops", JSON.stringify(ops));

window.api = { platform: "phone", load: async () => ({ data: copy(snap.cal), folder: "" }), save: async () => ({ ok: true }), changedOnDisk: async () => false,
  tasksLoad: async () => ({ data: copy(snap.tasks || {}) }), tasksSave: async () => null, onTasksChanged: () => {}, removeDayPicture: () => {}, pickDayPicture: async () => null };

/* ---------- changes ---------- */
const GRACE = 10 * 60e3; // (a taken to-do change still shows for 10 minutes: the to-do file may sync after the calendar)
const taken = op => ((state.data.phone || {}).done || {})[op.id];
const showing = op => { const t = taken(op); return !t || (op.type.startsWith("todo.") && Date.now() - t < GRACE); };
let known = null, quiet = 0; // known: the logs as last seen, to tell when the workout page saves or deletes one
const snapLogs = () => { const w = state.data.workouts; known = { logs: new Map(w.logs.map(l => [l.id, l.savedAt])), ex: new Set(w.exercises.map(e => e.id)) }; };
async function rebuild() {
  quiet++;
  try {
    await loadAll(); await loadTasks(); resetLockedIn();
    for (const op of ops) if (showing(op)) try { applyOp(op); } catch (e) { console.warn(e); }
    snapLogs(); applyTheme();
  } finally { quiet--; }
}
function record(type, o) {
  const op = { id: uid(), at: Date.now(), type, ...o }; ops.push(op); keepOps();
  quiet++; try { applyOp(op); snapLogs(); } finally { quiet--; }
  sendSoon(); draw();
}
onChange(() => {
  if (quiet || !known) return;
  const w = state.data.workouts, before = ops.length, add = (type, o) => ops.push({ id: uid(), at: Date.now(), type, ...o }); let logged = false;
  for (const e of w.exercises) if (!known.ex.has(e.id)) add("ex.add", { ex: copy(e) });
  for (const l of w.logs) if (known.logs.get(l.id) !== l.savedAt) { add("log.put", { log: copy(l) }); logged = true; }
  if (!logged) for (const id of known.logs.keys()) if (!w.logs.some(l => l.id === id)) { add("log.del", { log: id }); logged = true; }
  if (ops.length === before) return;
  snapLogs(); keepOps(); sendSoon(); resetLockedIn();
  if (logged && view === "log") { localStorage.removeItem("wl-draft"); setTimeout(() => go(back), 0); }
});

/* ---------- syncing ---------- */
const sync = { busy: false, error: "", signin: false }; let sendT = 0, again = false;
const sendSoon = () => { clearTimeout(sendT); sendT = setTimeout(refresh, 900); };
async function refresh() {
  if (!G.paired()) { sync.signin = true; drawStatus(); return; }
  if (sync.busy) { again = true; return; }
  sync.busy = true; drawStatus();
  try {
    const [m, there] = await Promise.all([G.readMac(snap && snap.tag), G.readChanges()]), changed = !m.same || !snap;
    snap = m.same ? { ...snap, at: Date.now() } : { cal: m.data.calendar, tasks: m.data.tasks || {}, sent: m.data.at, tag: m.tag, at: Date.now() };
    await kv("readwrite", s => s.put(snap, "snap"));
    const done = (snap.cal.phone || {}).done || {}, old = o => done[o.id] && Date.now() - done[o.id] > GRACE;
    const have = new Set(ops.map(o => o.id));
    ops = [...there.filter(o => !have.has(o.id)), ...ops].filter(o => !old(o)).sort((a, b) => a.at - b.at); keepOps();
    if (changed) { await rebuild(); if (!busyHere()) draw(); }
    const mine = [...ops], ids = mine.map(o => o.id).join();
    if (ids !== there.map(o => o.id).join()) await G.writeChanges(mine);
    localStorage.setItem("wl-sent", ids);
    sync.error = ""; sync.signin = false;
  } catch (e) {
    sync.signin = e instanceof G.Unpaired;
    sync.error = sync.signin ? "" : e.message;
  } finally { sync.busy = false; drawStatus(); if (again) { again = false; sendSoon(); } }
}
const waiting = () => { const s = new Set((localStorage.getItem("wl-sent") || "").split(",")); return ops.filter(o => !s.has(o.id)).length; };
const busyHere = () => view === "log" || !!document.querySelector(".modal-back") || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");

/* ---------- pages ---------- */
let back = "day", work = { tab: "log", ex: null, show: 30 }; // (back: where the workout log was opened from)
let view = "start", date = todayYmd(), month = null, openedOn = todayYmd();
function go(v, d) { view = v; if (d) date = d; if (v === "month") month = date.slice(0, 7) + "-01"; draw(); }
setWorkoutNavigator(() => go("log"));
function draw() {
  if (!state.data) { startPage(); return; }
  if (view === "start") view = "day";
  const key = view + (view === "month" ? month : view === "work" ? work.tab + work.ex : date), old = app.querySelector(".p-main"), top = old && old.dataset.k === key ? old.scrollTop : 0;
  const main = h("main.p-main", { "data-k": key });
  clear(app).append(view === "day" ? dayHead() : view === "month" ? monthHead() : view === "work" ? workHead() : logHead(), main);
  if (view === "day") dayPage(main); else if (view === "month") monthPage(main); else if (view === "work") workPage(main); else renderWorkouts(main);
  if (view !== "log") app.append(h("nav.p-bar", {},
    h("button" + (view === "day" ? ".on" : ""), { onclick: () => go("day", todayYmd()) }, icon("calendar"), h("span", {}, "Today")),
    h("button" + (view === "month" ? ".on" : ""), { onclick: () => go("month") }, icon("calendar-month"), h("span", {}, "Month")),
    h("button" + (view === "work" ? ".on" : ""), { onclick: () => { work = { tab: "log", ex: null, show: 30 }; go("work"); } }, icon("barbell"), h("span", {}, "Workouts")),
    h("button.p-add", { "aria-label": "Add an event or to-do", onclick: addSheet }, icon("plus"))));
  main.scrollTop = top; drawStatus();
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(app).backgroundColor;
}
function codeForm(done) {
  const inp = h("input.p-code", { autocapitalize: "characters", autocomplete: "off", autocorrect: "off", spellcheck: "false", maxlength: "24", placeholder: "XXXX-XXXX-XXXX-XXXX", "aria-label": "Pairing code" }), err = h("p.p-err", { role: "alert" });
  const go_ = async () => {
    const code = inp.value; err.textContent = "Checking…";
    try { await G.pair(code); } catch (e) { err.textContent = e.message; return false; }
    sync.signin = false; sync.error = ""; if (done) done(); refresh(); return true;
  };
  inp.addEventListener("keydown", e => { if (e.key === "Enter") go_(); });
  return { inp, err, go: go_ };
}
const HOW = "On your Mac, open WorkLife, then Settings > iPhone, and click Pair a phone. Type the code it shows.";
function pairSheet() {
  const f = codeForm(() => m.close()), m = modal({ title: "Pair again", body: h("div.form", {}, h("p", {}, HOW), f.inp, f.err, h("button.primary", { onclick: f.go }, "Pair")), buttons: [{ label: "Cancel" }] });
}
function startPage() {
  view = "start"; if (!G.paired() && app.querySelector(".p-code")) return; // (don't wipe a code being typed)
  const f = codeForm();
  clear(app).append(h("div.p-start", h("img", { src: "icon-180.png", alt: "" }), h("h1", {}, "WorkLife"),
    sync.busy ? h("p", {}, "Getting your calendar…")
      : G.paired() && !sync.signin ? [h("button.primary", { onclick: refresh }, icon("refresh"), " Try again"), sync.error ? h("p.p-err", { role: "alert" }, sync.error) : null]
      : [navigator.standalone === false ? h("p", {}, "First tap Share, then Add to Home Screen, and open WorkLife from there.") : null, h("p", {}, HOW), f.inp, h("button.primary", { onclick: f.go }, "Pair"), f.err]));
}

/* ---------- the status line ---------- */
function drawStatus() {
  if (!state.data) { if (view === "start") startPage(); return; }
  const b = app.querySelector(".p-sync"); if (!b) return;
  const n = waiting(), t = sync.signin ? "Pair again" : sync.busy ? "Syncing" : n ? `${n} waiting` : sync.error ? "Offline" : "Synced";
  clear(b).append(icon(sync.signin ? "link" : sync.busy ? "refresh" : sync.error ? "cloud-off" : "cloud-check"), h("span", {}, " " + t)); b.classList.toggle("warn", sync.signin || !!sync.error);
}
const syncBtn = () => h("button.p-sync", { onclick: () => sync.signin ? pairSheet() : syncSheet() });
function syncSheet() {
  const n = waiting(), w = ops.filter(o => !taken(o)).length - n;
  modal({ title: "Sync", body: h("div.form", {}, h("p", {}, (sync.error ? sync.error + (/[.?]$/.test(sync.error) ? " " : ". ") : "") + (snap ? `Last synced ${new Date(snap.at).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}.` : "") + (snap && snap.sent ? ` This is your calendar as WorkLife sent it ${new Date(snap.sent).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}.` : "")),
    n ? h("p", {}, `${n} change${n === 1 ? " isn't" : "s aren't"} sent yet. They go as soon as there's a connection.`) : null,
    w > 0 ? h("p", {}, `${w} change${w === 1 ? "" : "s"} sent, waiting for WorkLife to open on a computer.`) : null),
    buttons: [{ label: "Unpair", left: true, onClick: () => { setTimeout(leave, 0); } }, { label: "Sync now", primary: true, onClick: () => { refresh(); } }] });
}
async function leave() {
  const n = waiting();
  if (!(await confirmBox("Unpair this phone", (n ? `${n} change${n === 1 ? " hasn't" : "s haven't"} been sent yet and will be lost. ` : "") + "Your calendar is removed from this phone. It stays on your computers.", "Unpair"))) return;
  G.forget(); await kv("readwrite", s => s.clear()).catch(() => {}); location.reload();
}

/* ---------- the day ---------- */
const long = d => { const x = parseYmd(d); return `${MONTHS[x.getMonth()]} ${x.getDate()}`; };
const relative = d => ({ [todayYmd()]: "Today", [addDays(todayYmd(), 1)]: "Tomorrow", [addDays(todayYmd(), -1)]: "Yesterday" })[d];
const eventsOf = d => ((state.data.days[d] || {}).events || []);
const typeOf = a => CATEGORIES[a.category] ? a.category : "other";
function dayHead() {
  const mon = mondayOf(date), today = todayYmd();
  return h("header.p-head", h("div.p-title", h("div.p-grow", h("h1", {}, DOW_LONG[parseYmd(date).getDay()]), h("div.p-sub", {}, [relative(date), long(date)].filter(Boolean).join(" · "))), syncBtn()),
    h("div.p-week", [0, 1, 2, 3, 4, 5, 6].map(i => { const d = addDays(mon, i);
      return h("button" + (d === date ? ".sel" : "") + (d === today ? ".today" : ""), { "aria-label": niceDate(d), "aria-current": d === date ? "date" : null, onclick: () => go("day", d) },
        h("span", {}, "MTWTFSS"[i]), h("b", {}, parseYmd(d).getDate()), h("i.dot" + (eventsOf(d).length || activitiesOn(d).length ? ".has" : ""))); })));
}
const check = (on, label, fn) => h("button.p-check" + (on ? ".on" : ""), { role: "checkbox", "aria-checked": String(!!on), "aria-label": label, onclick: fn }, icon(on ? "square-check" : "square"));
const sec = (t, x) => h("h2.p-sec", {}, t, x ? h("span", {}, x) : null);
function itinerary() {
  const now = date === todayYmd() ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
  const list = [
    ...activitiesOn(date).map(({ a, s, e }) => ({ min: s, end: e, row: h("button.p-ev", { style: catVars(typeOf(a)), onclick: () => actSheet(a) },
      h("span.p-time", {}, fmtTime(s), h("small", {}, fmtTime(e))), h("span.p-what", {}, a.title, a.repeat ? h("span.p-rep", { title: "Repeats" }, icon("repeat")) : null, h("small", {}, [CATEGORIES[typeOf(a)].label, a.notes].filter(Boolean).join(" · ")))) })),
    ...eventsOf(date).map(ev => { const t = timeIn(ev.text), topic = topicOf(ev);
      return { min: t ? t.min : 9999, end: t ? t.min + 60 : 9999, row: h("button.p-ev.c-" + topic.color, { onclick: () => editSheet("event", ev) },
        h("span.p-time", {}, t ? t.label : icon(topic.icon)), h("span.p-what", {}, boldParts(t ? t.rest : ev.text).map(p => p.bold ? h("strong", {}, p.text) : p.text))) }; }),
  ].sort((a, b) => a.min - b.min);
  if (now >= 0) { for (const x of list) if (x.end <= now) x.row.classList.add("past"); const nx = list.find(x => x.end > now && x.min < 9999); if (nx) nx.row.classList.add("next"); }
  return list.map(x => x.row);
}
function dayPage(el) {
  for (const { s } of spansOn(date)) el.append(h("div.p-span", {}, icon("arrows-horizontal"), ` ${s.label}`, h("span", {}, `until ${niceDate(s.to.date)}`)));
  const chips = [...holidaysOn(date, state.data.settings.hiddenHolidays || []).map(x => h("span.p-chip", {}, icon(x.icon || HOLIDAY_GROUPS[x.group].icon), " " + x.name)),
    ...birthdaysOn(date).map(x => h("span.p-chip", {}, icon("cake"), " " + x.text))];
  if (chips.length) el.append(h("div.p-chips", chips));
  const plan = itinerary(); el.append(sec("Itinerary"), ...(plan.length ? plan : [h("p.p-none", {}, "Nothing planned.")]));

  const todos = todosOn(date), left = todos.filter(t => !t.done).length;
  el.append(sec("To-dos", todos.length ? (left ? `${left} left` : "All done") : ""));
  for (const t of [...todos].sort((a, b) => !!a.done - !!b.done || isImportant(b) - isImportant(a)))
    el.append(h("div.p-row" + (t.done ? ".done" : "") + (isWork(t) ? ".work" : ""), check(t.done, t.text, () => record("todo.done", { todo: t.id, date, on: !t.done })),
      h("button.p-text", { onclick: () => editSheet("todo", t) }, isImportant(t) ? h("b.p-imp", {}, "! ") : null, t.text, repeatRoot(t).rep ? h("span.p-rep", { title: "Repeats" }, icon("repeat")) : null)));
  if (!todos.length) el.append(h("p.p-none", {}, "No to-dos."));

  const w = workoutForDate(date), off = !w && plannedOn(date) && pausedOn(date);
  if (w) el.append(sec("Workout", w.done ? "Logged" : w.missed ? "Missed" : ""), h("div.p-row" + (w.done ? ".done" : ""), check(w.done, w.name, () => tickWorkout(w)),
    h("button.p-text", { onclick: openLog }, w.name, h("small", {}, w.done ? "Open the log" : "Log sets and weights")), icon("chevron-right")));
  else el.append(sec("Workout"), h("div.p-row", h("button.p-text.p-none", { onclick: openLog }, off ? `Paused ${pauseText(off)}. Log one anyway?` : "Rest day. Log one anyway?"), icon("chevron-right")));

  const li = state.data.settings.lockedIn, gs = lockedInOn() && date >= (li.since || todayYmd()) ? goalsFor(date).filter(g => g.kind !== "workout") : [];
  if (gs.length) {
    const r = dayResult(date);
    el.append(sec("Locked In", `${r.met} of ${r.total}` + (r.outcome && r.outcome !== "slipped" ? ` · ${OUTCOME_NAME[r.outcome]}` : "")), ...gs.map(g => { const s = goalStatus(g, date);
      return h("div.p-row.goal" + (s.met ? ".met" : ""), check(s.met, g.name, () => record("goal", { date, goal: g.id, on: !s.met })), h("span.p-text", {}, g.name, s.note ? h("small", {}, s.note) : null)); }));
  }
  const note = ((state.data.days[date] || {}).note || "").trim(); if (note) el.append(sec("Note"), h("p.p-note", {}, note));
  swipe(el, n => go("day", addDays(date, n)));
}
function swipe(el, fn) {
  let x = 0, y = 0, on = false;
  el.addEventListener("touchstart", e => { on = e.touches.length === 1 && e.touches[0].clientX > 24; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true }); // (the left edge is iOS's own "back")
  el.addEventListener("touchend", e => { if (!on) return; const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) fn(dx < 0 ? 1 : -1); }, { passive: true });
}

/* ---------- workouts ---------- */
async function tickWorkout(w) {
  if (!w.done) { if (markDone(date)) { localStorage.removeItem("wl-draft"); draw(); toast(`${w.name} marked done`, "ok"); } return; }
  const l = state.data.workouts.logs.find(x => x.date === date);
  if (l && await confirmBox("Not done after all?", `This deletes the ${l.name} log for ${niceDate(date)}, with any sets and weights in it.`)) record("log.del", { log: l.id });
}
function openLog() {
  back = view === "work" ? "work" : "day";
  let d = null; try { d = JSON.parse(localStorage.getItem("wl-draft")); } catch {}
  openWorkoutLog(date);
  if (d && d.date === date && !d.id) { logDraft.set(d); draw(); }
}
const keepDraft = () => { const d = view === "log" && logDraft.get(); if (d && !d.id) localStorage.setItem("wl-draft", JSON.stringify(d)); };
const logHead = () => h("header.p-head", h("div.p-title", h("button.icon-btn", { "aria-label": "Back", onclick: () => { keepDraft(); go(back); } }, icon("chevron-left")),
  h("div.p-grow", h("h1", {}, "Workout"), h("div.p-sub", {}, long(date))), syncBtn()));
app.addEventListener("input", () => setTimeout(keepDraft, 0));
app.addEventListener("click", () => setTimeout(keepDraft, 0));
app.addEventListener("change", e => { if (view === "log" && e.target.type === "date" && e.target.value) { date = e.target.value; app.querySelector(".p-sub").textContent = long(date); } });

/* ---------- every workout, and how each exercise is going ---------- */
const badge = d => d.up ? h("span.p-up", {}, icon(d.record ? "trophy" : "trending-up"), " " + d.up) : null;
const shortDate = d => { const x = parseYmd(d); return `${MONTHS[x.getMonth()].slice(0, 3)} ${x.getDate()}` + (d.slice(0, 4) === todayYmd().slice(0, 4) ? "" : `, ${x.getFullYear()}`); };
const workHead = () => { const x = work.ex && progress(state.data.workouts.logs).get(work.ex);
  return h("header.p-head", h("div.p-title", x ? h("button.icon-btn", { "aria-label": "Back to the exercises", onclick: () => { work.ex = null; draw(); } }, icon("chevron-left")) : null,
    h("div.p-grow", h("h1", {}, x ? x.name : "Workouts"), x ? h("div.p-sub", {}, `${x.days.length} time${x.days.length === 1 ? "" : "s"}`) : null), syncBtn())); };
function chart(x, big) {
  const { points, unit, label } = series(x); if (points.length < 2) return null;
  const NS = "http://www.w3.org/2000/svg", el = (t, a, text) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
  const W = big ? 340 : 76, H = big ? 170 : 30, L = big ? 34 : 4, R = big ? 14 : 4, T = big ? 22 : 5, B = big ? 24 : 5, vs = points.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), days = d => parseYmd(d).getTime();
  const x0 = days(points[0].date), x1 = days(points[points.length - 1].date), px = p => L + (W - L - R) * (x1 > x0 ? (days(p.date) - x0) / (x1 - x0) : 0), py = v => hi === lo ? (T + H - B) / 2 : T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const first = points[0], last = points[points.length - 1], svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: big ? "p-chart" : "p-spark", role: "img", "aria-label": `${label}: ${first.v} ${unit} on ${shortDate(first.date)}, ${last.v} ${unit} on ${shortDate(last.date)}` });
  if (big) for (const v of hi === lo ? [hi] : [lo, hi]) svg.append(el("line", { x1: L, x2: W - R, y1: py(v), y2: py(v), class: "grid" }), el("text", { x: L - 6, y: py(v) + 4, "text-anchor": "end" }, v));
  svg.append(el("polyline", { points: points.map(p => `${px(p).toFixed(1)},${py(p.v).toFixed(1)}`).join(" ") }));
  if (big && points.length <= 40) for (const p of points) svg.append(el("circle", { cx: px(p), cy: py(p.v), r: 3 }));
  svg.append(el("circle", { cx: px(last), cy: py(last.v), r: big ? 5 : 3 }));
  if (big) svg.append(el("text", { x: L, y: H - 6 }, shortDate(first.date)), el("text", { x: W - R, y: H - 6, "text-anchor": "end" }, shortDate(last.date)), el("text", { x: W - R, y: py(last.v) - 9, "text-anchor": "end", class: "now" }, `${last.v} ${unit}`));
  return svg;
}
function workPage(el) {
  const logs = state.data.workouts.logs, all = progress(logs), today = todayYmd();
  if (work.ex && all.get(work.ex)) {
    const x = all.get(work.ex), c = chart(x, true), se = series(x);
    if (c) el.append(sec(se.label + ` (${se.unit}${x.days.some(d => d.sum.db) ? ", both dumbbells together" : ""})`), c);
    el.append(sec("Every time"), ...[...x.days].reverse().map(d => h("button.p-aday", { onclick: () => { date = d.log.date; openLog(); } }, h("span.p-when", {}, shortDate(d.log.date)), h("span.p-alines", {}, h("span.p-did", {}, h("span", {}, entryText(d.entry)), badge(d)), d.entry.notes ? h("small", {}, d.entry.notes) : null))));
    return;
  }
  const w = workoutForDate(today); if (w && !w.done) el.append(h("div.p-row", h("button.p-text", { onclick: () => { date = today; openLog(); } }, `Today: ${w.name}`, h("small", {}, "Log it")), icon("chevron-right")));
  if (!logs.length) { el.append(h("p.p-none", {}, "Nothing logged yet. Workouts you save show up here.")); return; }
  const ups = new Map(); let steps = 0; const since = addDays(today, -29); // log id -> its exercises
  for (const x of all.values()) for (const d of x.days) { if (!ups.has(d.log.id)) ups.set(d.log.id, new Map()); ups.get(d.log.id).set(d.entry, d); if (d.up && d.log.date >= since) steps++; }
  const recent = logs.filter(l => l.date >= since && l.date <= today).length;
  el.append(h("p.p-sum", {}, h("b", {}, recent), ` workout${recent === 1 ? "" : "s"} in the last 30 days, `, h("b", {}, steps), ` step${steps === 1 ? "" : "s"} up`));
  const tabs = seg([["log", "All workouts"], ["ex", "By exercise"]], v => { work.tab = v; draw(); }); tabs.set(work.tab); el.append(tabs);
  if (work.tab === "ex") {
    for (const x of [...all.values()].sort((a, b) => b.days[b.days.length - 1].log.date.localeCompare(a.days[a.days.length - 1].log.date) || a.name.localeCompare(b.name))) {
      const p = series(x).points, u = series(x).unit, diff = p.length > 1 ? Math.round((p[p.length - 1].v - p[0].v) * 100) / 100 : 0;
      el.append(h("button.p-aday.ex", { onclick: () => { work.ex = x.id; draw(); } }, h("span.p-alines", {}, h("span.p-exname", {}, x.name), h("small", {}, `${entryText(x.days[x.days.length - 1].entry)}` + (diff > 0 ? ` · up ${diff} ${u} since ${shortDate(p[0].date)}` : ""))), chart(x), icon("chevron-right")));
    }
    return;
  }
  const list = [...logs].sort((a, b) => b.date.localeCompare(a.date)); let mon = "";
  for (const l of list.slice(0, work.show)) {
    const m = l.date.slice(0, 7); if (m !== mon) { mon = m; el.append(sec(`${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`)); }
    el.append(h("button.p-wcard", { onclick: () => { date = l.date; openLog(); } }, h("span.p-wtop", {}, h("b", {}, l.name), h("small", {}, `${DOW_LONG[parseYmd(l.date).getDay()].slice(0, 3)} ${shortDate(l.date)}`)),
      (l.entries || []).map(e => h("span.p-wline", {}, h("span", {}, e.name, h("small", {}, entryText(e))), badge(ups.get(l.id).get(e) || {}))), l.note ? h("small.p-wnote", {}, l.note) : null));
  }
  if (list.length > work.show) el.append(h("button.p-moreb", { onclick: () => { work.show += 30; draw(); } }, "Show earlier workouts"));
}

/* ---------- the month ---------- */
const stepMonth = n => { const d = parseYmd(month); month = ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)); draw(); };
const monthHead = () => { const d = parseYmd(month); return h("header.p-head", h("div.p-title", h("div.p-grow", h("h1", {}, MONTHS[d.getMonth()]), h("div.p-sub", {}, d.getFullYear())), syncBtn(),
  h("button.icon-btn", { "aria-label": "Previous month", onclick: () => stepMonth(-1) }, icon("chevron-left")), h("button.icon-btn", { "aria-label": "Next month", onclick: () => stepMonth(1) }, icon("chevron-right")))); };
function dayItems(d) {
  return [...activitiesOn(d).map(({ a, s }) => ({ min: s, time: fmtTime(s), text: a.title || CATEGORIES[typeOf(a)].label, cls: "", style: catVars(typeOf(a)) })),
    ...eventsOf(d).map(ev => { const t = timeIn(ev.text); return { min: t ? t.min : -1, time: t ? t.label : "", text: t ? t.rest : ev.text, cls: ".c-" + topicOf(ev).color }; })].sort((x, y) => x.min - y.min);
}
const spanColor = s => { const ev = eventsOf(s.from.date).find(e => e.id === s.from.id); return ev ? topicOf(ev).color : "coral"; };
const holidays = (d, groups) => holidaysOn(d, state.data.settings.hiddenHolidays || []).filter(x => !groups || groups.includes(x.group));
const FIT = 3; // names that fit in a square; the rest are counted
function monthPage(el) {
  const start = mondayOf(month), today = todayYmd(), in_ = d => d.slice(0, 7) === month.slice(0, 7), grid = h("div.p-month", [..."MTWTFSS"].map(x => h("span.p-dow", {}, x)));
  for (let i = 0; i < 42 && (i % 7 || !i || in_(addDays(start, i))); i++) {
    const d = addDays(start, i), left = d >= today ? todosOn(d).filter(t => !t.done).length : 0, items = dayItems(d);
    const bars = spansOn(d).filter(x => d > x.s.from.date).map(({ s }) => { const named = d === addDays(s.from.date, 1) || !(i % 7); return h("span.p-bar-on.c-" + spanColor(s), {}, named ? s.label : "\u00a0"); });
    const names = [...holidays(d, ["federal"]).map(x => h("span.p-name.hol", {}, x.name)), ...items.map(x => h("span.p-name" + x.cls, { style: x.style || {} }, x.text))];
    const room = Math.max(1, FIT - bars.length), more = names.length > room ? names.length - room : 0;
    grid.append(h("button.p-cell" + (in_(d) ? "" : ".other") + (d === today ? ".today" : "") + (d < today ? ".gone" : ""), { "aria-label": [niceDate(d), ...items.map(x => `${x.time} ${x.text}`.trim()), left ? `${left} to-dos left` : ""].filter(Boolean).join(", "), onclick: () => go("day", d) },
      h("b", {}, parseYmd(d).getDate()), bars, names.slice(0, room), more ? h("small", {}, `+${more} more`) : null, left ? h("small", {}, `${left} to-do${left === 1 ? "" : "s"}`) : null));
  }
  el.append(grid);
  const now = in_(today), first = now ? today : month, end = ymd(new Date(parseYmd(month).getFullYear(), parseYmd(month).getMonth() + 1, 0)), last = now && end < addDays(today, 13) ? addDays(today, 13) : end, rows = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const left = d >= today ? todosOn(d).filter(t => !t.done) : [], lines = [
      ...spansOn(d).filter(x => d > x.s.from.date && (d === first || d === x.s.to.date)).map(({ s }) => h("div.p-line.c-" + spanColor(s), {}, h("i"), h("span", {}, d === s.to.date ? `${s.label}: last day` : `${s.label}, until ${niceDate(s.to.date)}`))),
      ...holidays(d, ["federal", "observance"]).map(x => h("div.p-line.hol", {}, h("i"), h("span", {}, x.name))), ...birthdaysOn(d).map(x => h("div.p-line.hol", {}, h("i"), h("span", {}, x.text))),
      ...dayItems(d).map(x => h("div.p-line" + x.cls, { style: x.style || {} }, h("i"), h("span", {}, x.text), x.time ? h("small", {}, x.time) : null)),
      left.length ? h("div.p-line.todo", {}, icon("square"), h("span", {}, left.slice(0, 3).map(t => t.text).join(", ") + (left.length > 3 ? ` and ${left.length - 3} more` : ""))) : null].filter(Boolean);
    if (lines.length) rows.push(h("button.p-aday" + (d === today ? ".today" : ""), { onclick: () => go("day", d) }, h("span.p-adate", {}, h("b", {}, parseYmd(d).getDate()), DOW_LONG[parseYmd(d).getDay()].slice(0, 3)), h("span.p-alines", {}, lines)));
  }
  el.append(sec(now ? "Coming up" : MONTHS[parseYmd(month).getMonth()]), ...(rows.length ? rows : [h("p.p-none", {}, "Nothing planned.")])); swipe(el, stepMonth);
}

/* ---------- adding and changing ---------- */
function seg(opts, fn) {
  const box = h("div.p-seg", { role: "radiogroup" });
  box.set = v => { for (const b of box.children) { b.classList.toggle("on", b.dataset.v === v); b.setAttribute("aria-checked", String(b.dataset.v === v)); } };
  for (const [v, l] of opts) box.append(h("button", { type: "button", role: "radio", "data-v": v, onclick: () => { box.set(v); fn(v); } }, l));
  return box;
}
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const repNames = d => [["", "Doesn't repeat"], ["day", "Every day"], ["weekdays", "Every weekday"], ["week", "Every " + DOW_LONG[weekday(d)]], ["month", `Every month on the ${nth(parseYmd(d).getDate())}`]];
const field = (label, ...el) => h("label.field", {}, h("span.field-label", {}, label), ...el);
const options = (sel, list, v) => sel.replaceChildren(...list.map(([k, l]) => h("option", { value: k, selected: k === v }, l)));
const TOPIC_KIND = { work: "work", school: "meeting", health: "appointment", gaming: "gaming", social: "social", fun: "social", family: "social" };
function actForm(v) {
  const cat = select(Object.entries(CATEGORIES).map(([k, c]) => [k, c.label]), v.category || "other", { "aria-label": "Type" });
  const start = select([["", "Pick a time"], ...timeOptions(DAY_START_MIN, DAY_END_MIN - SLOT)], v.start || "", { "aria-label": "Starts" });
  const end = select([["", "Pick a time"], ...timeOptions(DAY_START_MIN + SLOT, DAY_END_MIN)], v.end || "", { "aria-label": "Ends" });
  const days = new Set(v.days || []), until = h("input", { type: "date", value: v.until || "", "aria-label": "Until" });
  const picks = h("div.p-days", [1, 2, 3, 4, 5, 6, 0].map(d => h("button" + (days.has(d) ? ".on" : ""), { type: "button", "data-d": d, "aria-label": DOW_LONG[d], "aria-pressed": String(days.has(d)),
    onclick: e => { days.has(d) ? days.delete(d) : days.add(d); e.currentTarget.classList.toggle("on", days.has(d)); e.currentTarget.setAttribute("aria-pressed", String(days.has(d))); } }, DOW[d].slice(0, 2))));
  const daysBox = h("div.field", {}, h("span.field-label", {}, "On these days"), picks), untilBox = field("Until (leave empty to keep going)", until);
  start.addEventListener("change", () => { if (start.value && (!end.value || end.value <= start.value)) end.value = fromMin(Math.min(toMin(start.value) + 60, DAY_END_MIN)); });
  return { cat, start, end, days, el: h("div.p-act", {}, h("div.row2", {}, field("Starts", start), field("Ends", end)), field("Type", cat), daysBox, untilBox),
    how: k => { daysBox.style.display = k === "week" ? "" : "none"; untilBox.style.display = k ? "" : "none"; },
    wrong: (k, from) => !start.value || !end.value ? "Pick when it starts and ends." : end.value <= start.value ? "It has to end after it starts." : k === "week" && !days.size ? "Pick at least one day." : k && until.value && until.value < from ? "The last day is before the first one." : "",
    read: (title, k) => ({ title, category: cat.value, start: start.value, end: end.value, repeat: k === "week" ? { days: [...days].sort(), until: until.value || null } : k === "month" ? { every: "month", until: until.value || null } : null }) };
}
const EV_REPS = d => [["", "Doesn't repeat"], ["week", "Every week"], ["month", `Every month on the ${nth(parseYmd(d).getDate())}`]];

function addSheet() {
  let kind = "todo", chosen = false; // (an event if there's a time in it, until you choose)
  const inp = h("input", { placeholder: "Dinner 7pm, or Buy milk", enterkeyhint: "done", maxlength: "200", "aria-label": "What to add" });
  const when = h("input", { type: "date", value: date, "aria-label": "Day" }), hint = h("p.p-hint", { "aria-live": "polite" });
  const rep = h("select", { "aria-label": "Repeats" }), act = actForm({ days: [weekday(date)] }); let timed = false, typed = false, dayed = false;
  const kinds = seg([["event", "Event"], ["todo", "To-do"]], v => { kind = v; chosen = true; say(); });
  const day_ = () => when.value || date;
  const say = () => {
    const text = inp.value.trim(), t = timeIn(text); if (!chosen) { kind = t ? "event" : "todo"; kinds.set(kind); }
    const list = kind === "todo" ? repNames(day_()) : EV_REPS(day_()), was = rep.value; options(rep, list, list.some(x => x[0] === was) ? was : was ? "week" : "");
    const full = kind === "event" && !!rep.value; act.el.style.display = full ? "" : "none"; act.how(rep.value);
    if (full && !timed && t) { // (the times typed: "9am-5pm", or an hour from "7pm")
      const e = timeIn((t.label.split("–")[1] || "").trim()), near = m => Math.round(m / SLOT) * SLOT, a = near(t.min), b = e && e.min > t.min ? near(e.min) : a + 60;
      if (a >= DAY_START_MIN && a < DAY_END_MIN) { act.start.value = fromMin(a); act.end.value = fromMin(Math.min(b, DAY_END_MIN)); }
    }
    if (full && !typed) act.cat.value = TOPIC_KIND[topicOf({ text }).id] || "other";
    hint.textContent = !text ? "" : kind === "todo" ? (rep.value ? "Each day it falls on gets its own box to tick." : "Goes on your to-do list.") : full ? (t && t.rest !== text ? `Called "${t.rest}".` : "") : t ? `${t.label}: ${t.rest}` : "No time yet. Add one, like 7pm, to put it in order.";
  };
  act.start.addEventListener("change", () => { timed = true; }); act.end.addEventListener("change", () => { timed = true; }); act.cat.addEventListener("change", () => { typed = true; });
  act.el.querySelector(".p-days").addEventListener("click", () => { dayed = true; });
  when.addEventListener("change", () => { const touched = dayed; if (!dayed) for (const b of act.el.querySelectorAll(".p-days button")) if (b.classList.contains("on") !== (+b.dataset.d === weekday(day_()))) b.click(); if (!touched) dayed = false; say(); });
  rep.addEventListener("change", say); kinds.set(kind); inp.addEventListener("input", say); say();
  modal({ title: "Add", body: h("div.form", {}, inp, kinds, when, field("Repeats", rep), act.el, hint), buttons: [{ label: "Cancel" }, { label: "Add", primary: true, onClick: () => {
    const text = inp.value.trim(), k = rep.value; let d = day_(); if (!text) { hint.textContent = "Type something to add first."; inp.focus(); return false; }
    const full = kind === "event" && k, bad = full ? act.wrong(k, d) : ""; if (bad) { hint.textContent = bad; return false; }
    const on = full && k === "week" ? act.days : kind === "todo" && k === "weekdays" ? new Set([1, 2, 3, 4, 5]) : null; while (on && !on.has(weekday(d))) d = addDays(d, 1);
    if (view === "day") date = d; else toast(`Added to ${niceDate(d)}`, "ok");
    if (full) { const t = timeIn(text); record("act.add", { date: d, actId: uid(), act: act.read(t ? t.rest : text, k) }); }
    else if (kind === "event") record("event.add", { date: d, ev: uid(), text }); else record("todo.add", { date: d, todo: uid(), text, ...(k ? { rep: k } : {}) });
  } }] });
}
const askWhich = (title, words, one, all, danger) => new Promise(res => modal({ title, body: h("p", {}, words), onClose: () => res(null), buttons: [
  { label: "Cancel" }, { label: all, danger, onClick: () => res("all") }, { label: one, primary: true, onClick: () => res("one") }] }));

function editSheet(kind, x) {
  const from = date, was = x.text, inp = h("textarea", { rows: 2, maxlength: "200", "aria-label": "Words" }), when = h("input", { type: "date", value: from }); inp.value = was;
  const quick = h("div.p-quick", [["Tomorrow", addDays(todayYmd(), 1)], ["A week later", addDays(from, 7)]].filter(q => q[1] !== from).map(([l, d]) => h("button.small", { type: "button", onclick: () => { when.value = d; } }, l)));
  const ref = kind === "event" ? { date: from, ev: x.id || null, was } : { date: from, todo: x.id };
  const root = kind === "todo" ? repeatRoot(x) : null, repWas = root && root.rep ? root.rep.every : "", rep = root && h("select", { "aria-label": "Repeats" }); if (rep) options(rep, repNames(root.date), repWas);
  modal({ title: kind === "event" ? "Event" : "To-do", body: h("div.form", {}, inp, field("Day", when), quick, rep ? field("Repeats", rep) : null), buttons: [
    { label: "Delete", danger: true, left: true, onClick: async () => {
      if (repWas && root === x) { if (!(await confirmBox("This to-do repeats", "This is the first one, so deleting it also ends the repeats after it."))) return false; record("todo.rep", { ...ref, every: "" }); }
      else if (repWas) { const c = await askWhich("This to-do repeats", "Delete just this day's, or this one and all the later ones?", "Just this day", "All later ones too", true); if (!c) return false; if (c === "all") record("todo.rep", { ...ref, every: "" }); }
      record(kind + ".del", ref);
    } }, { label: "Cancel" },
    { label: "Save", primary: true, onClick: () => {
      const text = inp.value.trim().replace(/\s*\n\s*/g, " "), to = when.value || from; if (!text) { inp.focus(); return false; }
      if (rep && rep.value !== repWas) record("todo.rep", { ...ref, every: rep.value });
      if (text === was && to === from) return;
      record(kind + ".edit", { ...ref, text, to }); if (to !== from) toast(`Moved to ${niceDate(to)}`, "ok");
    } }] });
}
function actSheet(a) {
  const from = date, r = a.repeat, kWas = r ? (r.every === "month" ? "month" : "week") : "", ref = { actId: a.id, date: from };
  const inp = h("input", { value: a.title, maxlength: "200", "aria-label": "Title" }), when = h("input", { type: "date", value: from, "aria-label": "Day" }), hint = h("p.p-hint", { role: "alert" });
  const act = actForm({ category: typeOf(a), start: a.start, end: a.end, days: r && r.days ? r.days : [weekday(from)], until: r && r.until }), rep = h("select", { "aria-label": "Repeats" }); options(rep, EV_REPS(r ? a.date : from), kWas);
  rep.addEventListener("change", () => act.how(rep.value)); act.how(kWas);
  modal({ title: "Event", body: h("div.form", {}, inp, r ? null : field("Day", when), field("Repeats", rep), act.el, hint), buttons: [
    { label: "Delete", danger: true, left: true, onClick: async () => {
      if (r) { const c = await askWhich("This event repeats", "Delete just this day's, or every one, past ones too?", "Just this day", "Every one", true); if (!c) return false; record("act.del", { ...ref, one: c === "one" }); }
      else record("act.del", ref);
    } }, { label: "Cancel" },
    { label: "Save", primary: true, onClick: async () => {
      const title = inp.value.trim(), to = when.value || from, bad = !title ? "Give it a name." : act.wrong(rep.value, r ? a.date : to); if (bad) { hint.textContent = bad; return false; }
      const f = act.read(title, rep.value), sameRep = JSON.stringify(f.repeat) === JSON.stringify(kWas === "week" ? { days: [...(r.days || [])].sort(), until: r.until || null } : kWas ? { every: "month", until: r.until || null } : null);
      if (r && sameRep) {
        if (title === a.title && f.category === a.category && f.start === a.start && f.end === a.end) return;
        const c = await askWhich("This event repeats", "Change just this day's, or every one?", "Just this day", "Every one"); if (!c) return false;
        record("act.edit", { ...ref, act: f, ...(c === "one" ? { copyId: uid() } : {}) }); return;
      }
      record("act.edit", { ...ref, act: f, ...(r ? {} : { to }) }); if (!r && to !== from) toast(`Moved to ${niceDate(to)}`, "ok");
    } }] });
}

/* ---------- start ---------- */
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
try { snap = (await kv("readonly", s => s.get("snap"))) || null; if (snap) { await rebuild(); go("day"); } } catch (e) { console.warn(e); snap = null; }
if (G.paired()) refresh(); else { sync.signin = true; state.data ? drawStatus() : startPage(); }
function wake() {
  if (document.visibilityState !== "visible") { keepDraft(); return; }
  const t = todayYmd(); if (t !== openedOn) { openedOn = t; if (view === "day" && state.data) go("day", t); } // (opened again on a later day: on that day)
  if (G.paired()) refresh();
}
document.addEventListener("visibilitychange", wake); window.addEventListener("online", wake);
setInterval(() => { if (document.visibilityState === "visible" && G.paired()) refresh(); }, 60e3);
