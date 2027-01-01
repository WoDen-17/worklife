import { state, save, day, uid, CATEGORIES, DAY_START_MIN, DAY_END_MIN, SLOT, todayYmd, addDays, mondayOf, parseYmd, ymd, weekday,
  DOW, DOW_LONG, MONTHS, MON_SHORT, toMin, fromMin, fmtTime, niceDate } from "./store.js";
import { h, icon, clear, modal, confirmBox, field, select, err, toast } from "./ui.js";
import { workoutForDate, openWorkoutLog, pausedOn, plannedOn, pauseText, openPause } from "./workouts.js";
import { todosOn, addTodo, setDone, renameTodo, removeTodo, moveTodo, weightChip, suggestList, dayPicture, workoutTask, onWeightChanged, isWork, hoursOf, fmtH, WORK_MAX, ongoingLine, hoursBox, ongTag, setCat, picDrawing, preparePics, dayState, setActs, actWeight, clockRange, shadeOf, openWeight, subArrow, subList, kindClass, depthHours, deepTarget } from "./tasks.js";
import { catVars } from "./themes.js";
import { holidaysOn, HOLIDAY_GROUPS } from "./holidays.js";
import { birthdaysOn, openBirthdays } from "./birthdays.js";
import { lockedInButton, lockPill, lockMini, frameClass, resetLockedIn, goalLines } from "./lockedin.js";
import { openReview } from "./review.js";
import { topics, topicOf, detectTopic, timeIn, boldParts } from "./topics.js";
import { spans, spansOn, spanLanes, spanFrom, spanTo, eventOf, ensureId, cleanSpans, suggestLabel, addSpan, removeSpan, daysIn } from "./spans.js";

const HOUR_PX = [64, 48, 36, 28, 22];
let ROW = 16, PX_PER_MIN = ROW / SLOT, GRID_H = 0;      // ROW: px per 15 minutes
function applyZoom() {
  const z = Math.min(HOUR_PX.length - 1, Math.max(0, (state.data && state.data.settings && state.data.settings.hourZoom) | 0));
  ROW = HOUR_PX[z] / 4; PX_PER_MIN = ROW / SLOT; GRID_H = (DAY_END_MIN - DAY_START_MIN) * PX_PER_MIN;
  return z;
}
applyZoom();
function zoomHours(dir) {
  const z = applyZoom(), nz = Math.min(HOUR_PX.length - 1, Math.max(0, z + dir));
  if (nz === z) return;
  const sc = root && root.querySelector(".grid-scroll"), topMin = sc ? sc.scrollTop / PX_PER_MIN : null;
  state.data.settings.hourZoom = nz; save(); applyZoom();
  cal.scrollMin = topMin;
  renderCalendar(root);
}

const cal = { view: "week", anchor: todayYmd(), scrollTop: null };
const weekDays = () => { const n = +((state.data && state.data.settings) || {}).weekDays; return n === 3 || n === 5 ? n : 7; };
const weekStart = () => weekDays() === 7 ? mondayOf(cal.anchor) : cal.anchor;
let root = null;
onWeightChanged(() => { if (root && root.isConnected) renderCalendar(root); });

export function gotoDate(date) { cal.anchor = date; cal.view = "week"; }

/* ---------- activities (repeating every week on some days, or every month on the same date) ---------- */
function occursOn(a, date) {
  if (a.date === date) return !(a.skip || []).includes(date);
  if (!a.repeat || date < a.date) return false;
  if (a.repeat.until && date > a.repeat.until) return false;
  if ((a.skip || []).includes(date)) return false;
  if (a.repeat.every === "month") return window.TaskCore.repFalls({ every: "month" }, a.date, date);
  return (a.repeat.days || []).includes(weekday(date));
}
export const activitiesOn = date => state.data.activities.filter(a => occursOn(a, date))
  .map(a => ({ a, s: toMin(a.start), e: toMin(a.end) })).sort((x, y) => x.s - y.s || y.e - x.e);

export function syncActs() {
  const t0 = todayYmd(), acts = {};
  for (let d = addDays(t0, -10), end = addDays(t0, 90); d <= end; d = addDays(d, 1)) {
    const l = activitiesOn(d).filter(o => (CATEGORIES[o.a.category] || {}).counts && o.e > o.s)
      .map(o => ({ id: o.a.id, title: o.a.title, cat: o.a.category, start: o.a.start, end: o.a.end, d: o.a.effort || "medium" }));
    if (l.length) acts[d] = l;
  }
  return setActs(acts);
}
export const effortOf = title => { const k = String(title || "").trim().toLowerCase(), m = k && state.data.activities.filter(x => x && x.effort && String(x.title || "").trim().toLowerCase() === k).pop(); return m ? m.effort : "medium"; };
const EFFORTS = [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]];

function layout(list) {
  let cluster = [], clusterEnd = -1;
  const flush = () => { const n = Math.max(...cluster.map(o => o.lane)) + 1; cluster.forEach(o => o.lanes = n); cluster = []; };
  for (const o of list) {
    if (o.s >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter(c => c.e > o.s).map(c => c.lane));
    let lane = 0; while (used.has(lane)) lane++;
    o.lane = lane; cluster.push(o); clusterEnd = Math.max(clusterEnd, o.e);
  }
  if (cluster.length) flush();
  return list;
}

/* ---------- render ---------- */
export function renderCalendar(el) {
  root = el; picDrawing();
  if (cal.view !== "week" || cal.headsWeek !== weekStart() || !el.querySelector(".week")) justDone.clear();
  syncActs();
  applyZoom();
  const old = el.querySelector(".grid-scroll");
  if (cal.scrollMin != null) { cal.scrollTop = cal.scrollMin * PX_PER_MIN; cal.scrollMin = null; }
  else if (old) cal.scrollTop = old.scrollTop;
  const oldHeads = el.querySelector(".week-heads"), headsTop = oldHeads && cal.view === "week" && cal.headsWeek === weekStart() ? oldHeads.scrollTop : 0;
  clear(el);
  cleanSpans();
  resetLockedIn();
  el.classList.toggle("connecting", !!cal.connect);
  el.append(toolbar());
  if (cal.connect) el.append(h("div.connect-bar", icon("link"), h("span", {}, `Click the event "${cal.connect.text}" connects to, on a later day (in any view). `),
    h("button.small", { onclick: () => { cal.connect = null; renderCalendar(root); } }, "Cancel")));
  if (cal.view === "week") el.append(weekView());
  else if (cal.view === "quarter") el.append(quarterView());
  else el.append(monthView());
  { const sc = el.querySelector(".grid-scroll"); if (sc && cal.scrollTop != null) sc.scrollTop = cal.scrollTop; }
  cal.headsWeek = cal.view === "week" ? weekStart() : null;
  if (headsTop) { const hs = el.querySelector(".week-heads"); if (hs) hs.scrollTop = headsTop; }
}

function toolbar() {
  const step = cal.view === "week" ? weekDays() : 0;
  const move = dir => {
    if (cal.view === "week") cal.anchor = addDays(cal.anchor, dir * step);
    else { const d = parseYmd(cal.anchor); d.setDate(1); d.setMonth(d.getMonth() + dir * (cal.view === "quarter" ? 3 : 1)); cal.anchor = ymd(d); }
    renderCalendar(root);
  };
  let title;
  if (cal.view === "week") {
    const s = weekStart(), e = addDays(s, weekDays() - 1), sd = parseYmd(s), ed = parseYmd(e);
    title = sd.getMonth() === ed.getMonth() ? `${MONTHS[sd.getMonth()]} ${sd.getDate()} – ${ed.getDate()}, ${ed.getFullYear()}`
      : `${MON_SHORT[sd.getMonth()]} ${sd.getDate()} – ${MON_SHORT[ed.getMonth()]} ${ed.getDate()}, ${ed.getFullYear()}`;
  } else if (cal.view === "quarter") { const q = quarterStart(cal.anchor); title = `Q${q.getMonth() / 3 + 1} ${q.getFullYear()} · ${MONTHS[q.getMonth()]} – ${MONTHS[q.getMonth() + 2]}`; }
  else { const d = parseYmd(cal.anchor); title = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }
  return h("div.toolbar",
    h("button.icon-btn", { "aria-label": "Previous", title: "Previous", onclick: () => move(-1) }, icon("chevron-left")),
    h("button.icon-btn", { "aria-label": "Next", title: "Next", onclick: () => move(1) }, icon("chevron-right")),
    h("button", { onclick: () => { cal.anchor = todayYmd(); cal.scrollTop = null; renderCalendar(root); } }, "Today"),
    h("h1.cal-title", {}, title),
    h("div.spacer"),
    h("div.legend", Object.entries(CATEGORIES).map(([k, c]) =>
      h("span.legend-item" + (c.required ? "" : ".flex"), { style: catVars(k) }, c.label))),
    lockedInButton(() => renderCalendar(root)),
    h("button.icon-btn", { title: "Review your day: tick off today and plan tomorrow", "aria-label": "Review your day", onclick: () => openReview(null, () => renderCalendar(root)) }, icon("checklist")),
    h("button", { title: "Add or edit birthdays", onclick: () => openBirthdays(() => renderCalendar(root)) }, icon("cake"), " Birthdays"),
    cal.view === "week" ? h("div.seg.days-seg", [3, 5, 7].map(n => h("button" + (weekDays() === n ? ".on" : ""), { title: `Show ${n} days at once`, onclick: () => {
      if (weekDays() === n) return; const s = weekStart(), t0 = todayYmd(), shown = t0 >= s && t0 <= addDays(s, weekDays() - 1);
      state.data.settings.weekDays = n; if (n !== 7) cal.anchor = shown ? t0 : s; save(); renderCalendar(root); } }, n + " days"))) : null,
    cal.view === "week" ? h("div.seg.zoom-seg",
      h("button", { "aria-label": "Zoom out", title: "Zoom out: see more hours at once", disabled: applyZoom() >= HOUR_PX.length - 1, onclick: () => zoomHours(1) }, icon("zoom-out")),
      h("button", { "aria-label": "Zoom in", title: "Zoom in: taller hours", disabled: applyZoom() <= 0, onclick: () => zoomHours(-1) }, icon("zoom-in"))) : null,
    h("div.seg",
      h("button" + (cal.view === "week" ? ".on" : ""), { onclick: () => { cal.view = "week"; renderCalendar(root); } }, "Week"),
      h("button" + (cal.view === "month" ? ".on" : ""), { onclick: () => { cal.view = "month"; renderCalendar(root); } }, "Month"),
      h("button" + (cal.view === "quarter" ? ".on" : ""), { onclick: () => { cal.view = "quarter"; renderCalendar(root); } }, "Quarter")),
    h("button.primary", { onclick: () => editActivity(null, { date: cal.view === "week" ? clampToWeek(todayYmd()) : todayYmd(), start: "09:00", end: "10:00" }) }, icon("plus"), " Activity"));
}
const clampToWeek = d => { const s = weekStart(); return d >= s && d <= addDays(s, weekDays() - 1) ? d : s; };

function topicMenu(anchor, ev) {
  document.querySelector(".topic-menu")?.remove();
  const pick = id => { if (id) ev.topic = id; else delete ev.topic; save(); menu.remove(); renderCalendar(root); };
  const auto = detectTopic(ev.text);
  const menu = h("div.topic-menu", { role: "menu" },
    topics().map(t => h("button.c-" + t.color + (ev.topic === t.id ? ".on" : ""), { role: "menuitem", onclick: () => pick(t.id) }, icon(t.icon || "star"), h("span", {}, t.label))),
    h("button.auto" + (!ev.topic ? ".on" : ""), { role: "menuitem", onclick: () => pick(null) }, icon("wand"), h("span", {}, `Automatic (${auto.label})`)));
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.left = Math.min(window.innerWidth - menu.offsetWidth - 8, r.left) + "px";
  menu.style.top = (r.bottom + menu.offsetHeight + 4 > window.innerHeight ? Math.max(8, r.top - menu.offsetHeight - 4) : r.bottom + 4) + "px";
  const away = e => { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener("mousedown", away, true); } };
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  menu.addEventListener("keydown", e => { if (e.key === "Escape") menu.remove(); });
  menu.querySelector("button")?.focus();
}

/* ---------- multi-day events ---------- */
const spanColor = s => { const ev = eventOf(s.from.date, s.from.id); return ev ? topicOf(ev).color || "coral" : "coral"; };
function spanBands(date) {
  const on = spansOn(date);
  if (!on.length) return null;
  const monday = parseYmd(date).getDay() === 1, lanes = spanLanes();
  const rows = []; for (const x of on) rows[lanes.get(x.s.id)] = x;
  return h("div.span-row", [...rows].map(x => x ? band(x) : h("div.span-gap")));
  function band({ s, role }) {
    const first = role !== "start" && (date === addDays(s.from.date, 1) || monday);
    const fromEv = eventOf(s.from.date, s.from.id), toEv = s.to.id ? eventOf(s.to.date, s.to.id) : null;
    const title = `${s.label}: ${fromEv ? fromEv.text : ""} (${niceDate(s.from.date)}) → ${toEv ? `${toEv.text} (${niceDate(s.to.date)})` : `until ${niceDate(s.to.date)}`} · ${daysIn(s)} days\nClick to change`;
    return h("button.span-band.r-" + role + ".c-" + spanColor(s), { title, "aria-label": title, onclick: e => { e.stopPropagation(); editSpan(s); } },
      h("i.span-line"), first ? h("span.span-label", {}, s.label) : null);
  }
}

function spanMenu(anchor, date, ev) {
  document.querySelector(".topic-menu")?.remove();
  const own = ev.id && spanFrom(date, ev.id), into = ev.id && spanTo(date, ev.id);
  const close = () => menu.remove();
  const item = (ic, text, fn) => h("button.auto", { role: "menuitem", onclick: () => { close(); fn(); } }, icon(ic), h("span", {}, text));
  const menu = h("div.topic-menu.span-menu", { role: "menu" },
    item("link", own ? "Connect to a different event…" : "Connect to a later event…", () => { ensureId(ev); cal.connect = { date, id: ev.id, text: ev.text }; renderCalendar(root); toast("Now click the event it connects to.", "ok"); }),
    item("calendar-event", own && !own.to.id ? "Change the end date…" : "Make it last until a date…", () => lastUntil(date, ev)),
    own ? item("pencil", `Change "${own.label}"…`, () => editSpan(own)) : null,
    into ? item("pencil", `Change "${into.label}"…`, () => editSpan(into)) : null,
    own || into ? item("unlink", "Disconnect", () => { removeSpan(own || into); renderCalendar(root); }) : null);
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth)) + "px";
  menu.style.top = (r.bottom + menu.offsetHeight + 4 > window.innerHeight ? Math.max(8, r.top - menu.offsetHeight - 4) : r.bottom + 4) + "px";
  const away = e => { if (!menu.contains(e.target)) { close(); document.removeEventListener("mousedown", away, true); } };
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  menu.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  menu.querySelector("button")?.focus();
}

const noWorkouts = on => { const box = h("input", { type: "checkbox" }); box.checked = !!on; return { box, row: h("label.pause-open", {}, box, " No workouts on these days (the first and last included)") }; };
function askLabel(from, to, fromEv, done) {
  const inp = h("input", { value: suggestLabel(fromEv, topicOf(fromEv)), "aria-label": "Label for the days in between" });
  const toEv = to.id ? eventOf(to.date, to.id) : null, nw = noWorkouts((spanFrom(from.date, from.id) || {}).noWorkouts);
  modal({ title: "Multi-day event", body: h("div.form",
    h("p", {}, `${fromEv.text} (${niceDate(from.date)}) → ${toEv ? `${toEv.text} (${niceDate(to.date)})` : `until ${niceDate(to.date)}`}`),
    field("Label for the days in between", inp, "Like Traveling or Vacation. It's shown on the line across those days."), nw.row),
    buttons: [{ label: "Cancel" }, { label: "Save", primary: true, onClick: () => { const s = addSpan(from, to, inp.value, nw.box.checked); done && done(s); renderCalendar(root); } }] });
  setTimeout(() => { inp.focus(); inp.select(); }, 0);
}
function lastUntil(date, ev) {
  ensureId(ev);
  const own = spanFrom(date, ev.id);
  const inp = h("input", { type: "date", min: addDays(date, 1), value: own && !own.to.id ? own.to.date : addDays(date, 6) });
  const lab = h("input", { value: own ? own.label : suggestLabel(ev, topicOf(ev)) }), nw = noWorkouts(own && own.noWorkouts);
  const msg = h("div.field-error");
  modal({ title: "Make it last until a date", body: h("div.form", h("p", {}, `${ev.text}, from ${niceDate(date)}`),
    field("Until (the last day)", inp), field("Label for the days after the first", lab, "Like Vacation or Traveling."), nw.row, msg),
    buttons: [{ label: "Cancel" }, { label: "Save", primary: true, onClick: () => {
      if (!(inp.value > date)) { msg.textContent = "Pick a day after " + niceDate(date) + "."; return false; }
      addSpan({ date, id: ev.id }, { date: inp.value, id: null }, lab.value, nw.box.checked); renderCalendar(root);
    } }] });
}
function editSpan(s) {
  const fromEv = eventOf(s.from.date, s.from.id), toEv = s.to.id ? eventOf(s.to.date, s.to.id) : null;
  const lab = h("input", { value: s.label }), nw = noWorkouts(s.noWorkouts);
  const end = s.to.id ? null : h("input", { type: "date", min: addDays(s.from.date, 1), value: s.to.date });
  const msg = h("div.field-error");
  modal({ title: "Multi-day event", body: h("div.form",
    h("p", {}, `${fromEv ? fromEv.text : "?"} (${niceDate(s.from.date)}) → ${toEv ? `${toEv.text} (${niceDate(s.to.date)})` : `until ${niceDate(s.to.date)}`} · ${daysIn(s)} days`),
    field("Label for the days in between", lab), end ? field("Until (the last day)", end) : null, nw.row, msg),
    buttons: [{ label: "Disconnect", danger: true, left: true, onClick: () => { removeSpan(s); renderCalendar(root); } }, { label: "Cancel" },
      { label: "Save", primary: true, onClick: () => {
        if (end && !(end.value > s.from.date)) { msg.textContent = "Pick a day after " + niceDate(s.from.date) + "."; return false; }
        s.label = lab.value.trim() || s.label; if (end) s.to.date = end.value; if (nw.box.checked) s.noWorkouts = true; else delete s.noWorkouts; save(); renderCalendar(root);
      } }] });
  setTimeout(() => { lab.focus(); lab.select(); }, 0);
}
document.addEventListener("click", e => {
  if (!cal.connect) return;
  const chip = e.target.closest("[data-ev][data-date]");
  if (!chip || !root || !root.contains(chip)) return;
  e.preventDefault(); e.stopPropagation();
  const a = { date: cal.connect.date, id: cal.connect.id }, b = { date: chip.dataset.date, id: chip.dataset.ev };
  if (b.date === a.date) return toast("Pick an event on a different day.", "bad");
  const [from, to] = b.date > a.date ? [a, b] : [b, a];
  const fromEv = eventOf(from.date, from.id), toEv = eventOf(to.date, to.id);
  if (!fromEv || !toEv) return;
  ensureId(toEv); to.id = toEv.id;
  cal.connect = null;
  askLabel(from, to, fromEv);
}, true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && cal.connect) { cal.connect = null; root && renderCalendar(root); } });
const EDGE_WAIT = 650, EDGE_AGAIN = 1000;
function edgeTurn(e0, turned) {
  if (cal.view !== "week" || !root.querySelector(".week")) return { move() {}, stop() {} };
  const strip = (dir, name) => h("div.edge-turn." + name, { "aria-hidden": "true" }, icon(dir < 0 ? "chevron-left" : "chevron-right"));
  const L = strip(-1, "left"), R = strip(1, "right"); let side = 0, t = 0, last = e0, free = false;
  const place = () => { const w = root.querySelector(".week"), c = [...root.querySelectorAll(".day-col")]; if (!w || !c.length) return null;
    const r = w.getBoundingClientRect(), a = c[0].getBoundingClientRect().left, b = c[c.length - 1].getBoundingClientRect().right;
    for (const s of [L, R]) Object.assign(s.style, { top: r.top + "px", height: r.height + "px" }); L.style.left = a - 40 + "px"; R.style.left = b - 26 + "px"; return { a: a - 14, b: b - 26 }; };
  const at = e => { const z = place(); return !z ? 0 : e.clientX < z.a ? -1 : e.clientX > z.b ? 1 : 0; };
  const show = () => { L.classList.toggle("on", side < 0); R.classList.toggle("on", side > 0); };
  const go = () => { cal.anchor = addDays(cal.anchor, side * weekDays()); renderCalendar(root); place(); turned(last); t = setTimeout(go, EDGE_AGAIN); };
  document.body.append(L, R); place();
  return {
    move(e) {
      last = e; let s = at(e);
      if (!s || Math.abs(e.clientX - e0.clientX) > 12) free = true; if (!free) s = 0;
      if (s === side) return; side = s; clearTimeout(t); show(); if (side) t = setTimeout(go, EDGE_WAIT);
    },
    stop() { clearTimeout(t); L.remove(); R.remove(); },
  };
}
function startStretch(e, date, ev) {
  e.preventDefault(); e.stopPropagation();
  ensureId(ev);
  let target = null;
  const mark = () => { for (const c of root.querySelectorAll("[data-date].stretch-on")) c.classList.remove("stretch-on");
    if (target) for (const c of root.querySelectorAll(".day-head[data-date], .mcell[data-date], .q-cell[data-date]")) if (c.dataset.date >= date && c.dataset.date <= target) c.classList.add("stretch-on"); };
  const move = m => { const el = document.elementFromPoint(m.clientX, m.clientY)?.closest(".day-head[data-date], .day-col[data-date], .mcell[data-date], .q-cell[data-date]");
    const t = el && el.dataset.date > date ? el.dataset.date : null; if (t !== target) { target = t; mark(); } edge.move(m); };
  const edge = edgeTurn(e, m => { target = null; move(m); });
  const up = () => { edge.stop(); document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); const t = target; target = null; mark();
    if (t) { const own = spanFrom(date, ev.id); if (own && !own.to.id) { own.to.date = t; save(); renderCalendar(root); } else askLabel({ date, id: ev.id }, { date: t, id: null }, ev); } };
  document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
}

/* ---------- day events (top of each day) ---------- */
function dayEvents(date, compact = false) {
  const box = h("div.events");
  for (const hd of holidaysOn(date, state.data.settings.hiddenHolidays || []))
    box.append(h("div.ev-chip.holiday.hg-" + hd.group, { title: hd.name + (hd.note ? "\n" + hd.note : "") }, icon(hd.icon || HOLIDAY_GROUPS[hd.group].icon), h("span", {}, hd.name)));
  for (const { text } of birthdaysOn(date))
    box.append(h("button.ev-chip.birthday", { title: "Birthdays — click to add or edit", onclick: () => openBirthdays(() => renderCalendar(root)) }, icon("cake"), h("span", {}, text)));
  const tray = [];
  const w = workoutForDate(date);
  if (w) {
    const cls = w.done ? ".done" : w.missed ? ".missed" : "";
    const line = h("button.tray-line.workout" + cls, { title: w.done ? "Done — click to see the log" : w.missed ? "Missed — click to log it" : "Click to log this workout", onclick: () => openWorkoutLog(date) },
      icon(w.done ? "square-check" : "square"), h("span.tray-name", {}, w.name));
    const wtask = compact ? null : workoutTask(date);
    if (wtask) line.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); openWeight(line, wtask); });
    tray.push(line);
  }
  const paused = !compact && !w && plannedOn(date) ? pausedOn(date) : null;
  if (paused) tray.push(h("button.tray-line.workout.paused", { title: `Workouts are paused ${pauseText(paused)}. Click to change it`, onclick: () => openPause(date, () => renderCalendar(root)) }, icon("player-pause"), h("span.tray-name", {}, "Workouts paused")));
  if (!compact) tray.push(...goalLines(date, () => redrawFrom(date)));
  if (!compact && tray.length) {
    const folded = !!state.data.settings.trayFolded, goals = tray.filter(x => x.querySelector && x.querySelector(".li-check")), met = goals.filter(x => x.querySelector(".li-check").checked).length;
    const flip = () => { state.data.settings.trayFolded = !folded; save(); redrawFrom(weekStart()); };
    const sum = (goals.length ? `Locked In · ${met} of ${goals.length}` : "Locked In") + (w ? ` · ${w.done ? "✓ " : ""}${w.name}` : paused ? " · Workouts paused" : "");
    const lines = tray.splice(0);
    tray.push(h("button.tray-line.li-fold" + (folded ? "" : ".open"), { type: "button", "aria-expanded": String(!folded), title: folded ? "Show the workout and the Locked In goals" : "Fold the workout and the Locked In goals to one line", onclick: e => { e.stopPropagation(); flip(); } },
      h("span.li-car", {}, folded ? "▸" : "▾"), h("span.tray-name", {}, folded ? sum : "Locked In")));
    if (!folded) tray.push(...lines);
  }
  const d = state.data.days[date];
  const bands = spanBands(date);
  if (bands) box.prepend(bands);
  const evs = ((d && d.events) || []).map((ev, i) => ({ ev, i, t: timeIn(ev.text) }))
    .sort((a, b) => (a.t ? 0 : 1) - (b.t ? 0 : 1) || (a.t && b.t ? a.t.min - b.t.min : 0) || a.i - b.i);
  for (const { ev, t } of evs) {
    const into = !ev.topic && ev.id ? spanTo(date, ev.id) : null, startEv = into && eventOf(into.from.date, into.from.id);
    const topic = startEv ? topicOf(startEv) : topicOf(ev);
    const label = h("span", { title: (compact ? ev.text : ev.text + "\nClick to edit") + `\nTopic: ${topic.label}` },
      t ? h("strong.ev-time", {}, t.label) : null, t ? " " : null,
      ...boldParts(t ? t.rest : ev.text).map(p => p.bold ? h("strong", {}, p.text) : p.text));
    if (!compact) label.onclick = () => {
      const inp = h("textarea.ev-edit", { rows: 1, "aria-label": "Edit event" }); inp.value = ev.text;
      const fit = () => { inp.style.height = "auto"; inp.style.height = inp.scrollHeight + "px"; };
      inp.addEventListener("input", fit);
      let done = false;
      const finish = keep => {
        if (done) return; done = true;
        const text = inp.value.trim();
        if (keep && text !== ev.text) { if (text) ev.text = text; else d.events = d.events.filter(x => x !== ev); save(); }
        renderCalendar(root);
      };
      inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") finish(false); });
      inp.addEventListener("blur", () => finish(true));
      label.replaceWith(inp); fit(); inp.focus(); inp.select();
    };
    const ic = compact ? icon(topic.icon || "star") : h("button.ev-topic", { title: `${topic.label}${ev.topic ? "" : " (picked from its words)"}: click to change`, "aria-label": `Topic: ${topic.label}. Change`,
      onclick: e => { e.stopPropagation(); topicMenu(e.currentTarget, ev); } }, icon(topic.icon || "star"));
    const linked = ev.id && (spanFrom(date, ev.id) || spanTo(date, ev.id));
    box.append(h("div.ev-chip.user.c-" + (topic.color || "coral") + (compact ? "" : ".editable") + (linked ? ".linked" : ""), { "data-ev": ev.id || "", "data-date": date },
      ic, label,
      h("button.ev-link", { "aria-label": "Make it multi-day", title: linked ? "Multi-day: click to change" : "Make it multi-day: connect it to a later event, or make it last until a date",
        onclick: e => { e.stopPropagation(); spanMenu(e.currentTarget, date, ev); } }, icon(linked ? "link" : "arrows-right")),
      compact ? null : h("button.x", { "aria-label": "Remove event", title: "Remove", onclick: () => { d.events = d.events.filter(x => x !== ev); save(); renderCalendar(root); } }, icon("x")),
      h("span.span-handle", { title: "Drag onto a later day to make it last until then", onpointerdown: e => startStretch(e, date, ev) })));
  }
  if (tray.length) box.append(h("div.ev-tray", { "aria-label": "Workout and goals" }, tray));
  return box;
}

function addEventInput(date) {
  const inp = h("input.add-ev", { placeholder: "+ Add event or occasion", "aria-label": "Add event" });
  inp.addEventListener("keydown", e => {
    if (e.key === "Enter" && inp.value.trim()) {
      day(date).events.push({ id: uid(), text: inp.value.trim() });
      save(); renderCalendar(root);
      setTimeout(() => { const again = root.querySelector(`[data-date="${date}"] .add-ev`); again && again.focus(); }, 0);
    }
  });
  return inp;
}

/* ---------- to-dos (each day's own list, with check boxes) ---------- */
function editTodoText(label, td) {
  const inp = h("textarea.ev-edit.todo-edit", { rows: 1, "aria-label": "Edit to-do" }); inp.value = td.text;
  const fit = () => { inp.style.height = "auto"; inp.style.height = inp.scrollHeight + "px"; };
  let done = false;
  const finish = keep => {
    if (done) return; done = true;
    const text = inp.value.trim();
    if (keep && text !== td.text) { if (text) renameTodo(td, text); else removeTodo(td); }
    renderCalendar(root);
  };
  inp.addEventListener("input", fit);
  inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") finish(false); });
  inp.addEventListener("blur", () => finish(true));
  label.replaceWith(inp); fit(); inp.focus({ preventScroll: true }); inp.select();
}
let todoClip = null;
const short = t => t.length > 40 ? t.slice(0, 40) + "…" : t;
function copyTodos(texts) {
  todoClip = texts.filter(Boolean);
  try { navigator.clipboard.writeText(todoClip.join("\n")); } catch {}
  renderCalendar(root);
  toast(todoClip.length === 1 ? `Copied "${short(todoClip[0])}". Click Paste on another day.` : `Copied ${todoClip.length} to-dos. Click Paste on another day.`, "ok");
}
function addTodos(date, texts) {
  for (const text of texts) addTodo(date, text);
  renderCalendar(root);
}
function weightNew(date, t) {
  if (!t || !root) return;
  const row = root.querySelector(`[data-date="${date}"] .todo[data-id="${t.id}"]`); if (row) openWeight(row, t, true);
}
function todoMenu(e, date, td) {
  e.preventDefault(); e.stopPropagation();
  const rowEl = e.currentTarget;
  document.querySelector(".topic-menu")?.remove();
  const list = todosOn(date);
  const close = () => menu.remove();
  const item = (label, ic, fn) => h("button.auto", { role: "menuitem", onclick: () => { close(); fn(); } }, icon(ic), h("span", {}, label));
  const menu = h("div.topic-menu.todo-menu", { role: "menu" },
    item("Weight…", "scale", () => openWeight(rowEl, td)),
    item("Copy", "copy", () => copyTodos([td.text])),
    list.length > 1 ? item(`Copy all ${list.length} to-dos on this day`, "copy", () => copyTodos(list.map(t => t.text))) : null,
    todoClip ? item(todoClip.length === 1 ? `Paste "${short(todoClip[0])}" here` : `Paste ${todoClip.length} to-dos here`, "clipboard", () => addTodos(date, todoClip)) : null);
  document.body.append(menu);
  menu.style.left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, e.clientX)) + "px";
  menu.style.top = Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, e.clientY)) + "px";
  const away = ev => { if (!menu.contains(ev.target)) { close(); document.removeEventListener("mousedown", away, true); } };
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  menu.addEventListener("keydown", ev => { if (ev.key === "Escape") close(); });
  menu.querySelector("button")?.focus();
}
function moveTo(td, to) {
  moveTodo(td, to);
  renderCalendar(root);
  toast(`Moved "${td.text.length > 40 ? td.text.slice(0, 40) + "…" : td.text}" to ${niceDate(to)}.`, "ok");
}
function pushMenu(anchor, date, td) {
  document.querySelector(".topic-menu")?.remove();
  const close = () => menu.remove();
  const go = to => { close(); moveTo(td, to); };
  const dow = parseYmd(date).getDay(), toMon = ((8 - dow) % 7) || 7; // days to the next Monday
  const opt = (label, n) => h("button.auto", { role: "menuitem", onclick: () => go(addDays(date, n)) }, h("span", {}, label), h("span.muted", {}, niceDate(addDays(date, n)).replace(/, \d{4}$/, "")));
  const pick = h("input", { type: "date", min: addDays(date, 1), value: addDays(date, 1), "aria-label": "Move to this date" });
  pick.addEventListener("keydown", e => { if (e.key === "Enter" && pick.value > date) go(pick.value); });
  const menu = h("div.topic-menu.push-menu", { role: "menu" },
    opt("Tomorrow", 1), opt("In 2 days", 2), opt("In 3 days", 3), toMon > 3 && toMon < 7 ? opt("Next Monday", toMon) : null, opt("In a week", 7),
    h("div.push-pick", pick, h("button.small", { onclick: () => { if (pick.value > date) go(pick.value); } }, "Move")));
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth)) + "px";
  menu.style.top = (r.bottom + menu.offsetHeight + 4 > window.innerHeight ? Math.max(8, r.top - menu.offsetHeight - 4) : r.bottom + 4) + "px";
  const away = e => { if (!menu.contains(e.target)) { close(); document.removeEventListener("mousedown", away, true); } };
  setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  menu.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  menu.querySelector("button")?.focus();
}
function dragTodo(e, row, date, td) {
  if (e.button !== 0 || e.target.closest("input, button, textarea")) return;
  e.preventDefault(); // no text selection while dragging (a click still edits the text)
  const x0 = e.clientX, y0 = e.clientY;
  let ghost = null, target = null, zone = null, copy = e.altKey, ph = null, edge = null;
  const dayAt = (x, y) => { const el = document.elementFromPoint(x, y)?.closest(".day-head[data-date], .day-col[data-date]"); return el ? el.dataset.date : null; };
  const zoneAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest(".todo-work, .todo-work-ph") ? "work" : el && el.closest(".todos") ? "other" : null; };
  const mine = isWork(td) ? "work" : "other";
  const mark = () => { for (const c of root.querySelectorAll(".todo-drop")) c.classList.remove("todo-drop");
    if (!target) return;
    const list = root.querySelector(`.day-head[data-date="${target}"] .todos`); if (!list) return;
    if (zone === "work" && (target !== date || mine !== "work")) list.querySelector(".todo-work, .todo-work-ph")?.classList.add("todo-drop");
    else if (target !== date || (zone === "other" && mine === "work")) list.classList.add("todo-drop"); };
  const move = m => {
    copy = m.altKey; if (ghost) ghost.classList.toggle("todo-copying", copy);
    if (!ghost) {
      if (Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) < 6) return;
      ghost = row.cloneNode(true); ghost.className = "todo todo-ghost"; ghost.style.width = row.offsetWidth + "px";
      document.body.append(ghost); row.classList.add("todo-dragging"); row._dragged = true;
      document.body.classList.add("dragging-todo"); window.getSelection()?.removeAllRanges();
      edge = edgeTurn(e, m => { target = zone = null; root.querySelector(`.todo[data-id="${CSS.escape(td.id)}"]`)?.classList.add("todo-dragging"); move(m); });
      const list = row.closest(".todos"); if (list && !list.querySelector(".todo-work") && mine !== "work") { ph = h("div.todo-work-ph", {}, h("div.todo-grp", {}, h("span", {}, "Work")), h("div.todo-ph-hint", {}, "Drop here to make it Work")); list.prepend(ph); }
    }
    ghost.style.left = m.clientX + 8 + "px"; ghost.style.top = m.clientY + 6 + "px";
    const t = dayAt(m.clientX, m.clientY), z = zoneAt(m.clientX, m.clientY); if (t !== target || z !== zone) { target = t; zone = z; mark(); }
    edge.move(m);
  };
  const up = () => {
    if (edge) edge.stop();
    document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
    if (!ghost) return;
    ghost.remove(); for (const r of [row, ...root.querySelectorAll(".todo-dragging")]) r.classList.remove("todo-dragging"); document.body.classList.remove("dragging-todo"); if (ph) ph.remove();
    const t = target, z = zone; target = null; zone = null; mark();
    setTimeout(() => { row._dragged = false; }, 0); // the click that ends a drag doesn't open the editor
    const cat = z === "work" ? "work" : z === "other" ? "" : null, catChanged = cat !== null && (cat === "work") !== isWork(td);
    if (t && t !== date) {
      if (copy) { addTodo(t, td.text, z === "work" || isWork(td) ? "work" : null); toast(`Copied "${short(td.text)}" to ${niceDate(t)}.`, "ok"); renderCalendar(root); return; }
      if (z === "work" && !isWork(td)) setCat(td, "work");
      moveTo(td, t); return;
    }
    if (t === date && catChanged) { setCat(td, cat); renderCalendar(root); toast(cat ? `"${short(td.text)}" is Work now.` : `"${short(td.text)}" is with your other to-dos now.`, "ok"); }
  };
  document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
}
const doneFolded = () => !!(state.data.settings && state.data.settings.doneFolded);
const justDone = new Set();
function dayTodos(date) {
  const list = todosOn(date);
  const box = h("div.todos");
  const work = list.filter(isWork), other = list.filter(t => !isWork(t)), hrs = hoursOf(work), over = hrs > WORK_MAX, put = work.reduce((s, t) => s + (+t.hrs || 0), 0);
  const head = (text, extra) => h("div.todo-grp", {}, h("span", {}, text), extra || null);
  const st = dayState(date);
  if (st.ev.length) box.append(h("div.todo-cal", { "aria-label": "On the calendar" }, head("On the calendar", h("span.work-hours", { title: "Meetings, appointments and social plans: they count in the day's Load Rating" }, fmtH(st.evHrs))),
    st.ev.map(e => h("div.cal-act.ld-" + shadeOf(e) + (e.done ? ".done" : ""), { "data-act": e.id, "data-w": actWeight(e), title: `${e.text}: ${e.w.d} effort (weight ${actWeight(e)}). Click to change it.`,
      onclick: () => { const id = e.id.slice(4, e.id.lastIndexOf("@")), a = state.data.activities.find(x => x.id === id); if (a) editActivity(a, null, null, date); } },
      h("span.cal-act-t", {}, clockRange(e.start, e.end)), h("span.todo-text", {}, e.text), subArrow(e, () => renderCalendar(root)))).flatMap(n => { const id = n.dataset.act, e = st.ev.find(x => x.id === id), sl = e ? subList(e, () => renderCalendar(root)) : null; return sl ? [n, sl] : [n]; })));
  const workBox = work.length ? h("div.todo-work" + (over ? ".over" : "")) : null;
  if (work.length) box.append(workBox), workBox.append(head("Work", h("span.work-hours" + (over ? ".over" : ""), { title: over ? `More than ${WORK_MAX} hours of work: this day may not fit` : "This day's work, in hours" }, fmtH(hrs) + (over ? ` · past ${WORK_MAX}` : "") + (put ? ` · ${fmtH(put)} done` : ""))));
  if (work.length) {
    const goal = deepTarget(), dPlan = depthHours(work, "deep"), dDone = depthHours(work, "deep", true), bPlan = depthHours(work, "busy");
    const mark = dDone >= goal ? ".met" : dPlan >= goal ? ".planned" : "";
    workBox.append(h("div.depth-line", {},
      h("span.deep-h" + mark, { title: `Deep work: ${fmtH(dPlan)} planned, ${fmtH(dDone)} done. Your target is ${fmtH(goal)} a day` + (dDone >= goal ? ": reached." : dPlan >= goal ? ": planned; tick them off to reach it." : ".") },
        dDone >= goal ? "✓ " : "", "Deep " + fmtH(dPlan).replace(" h", "") + "/" + fmtH(goal)),
      bPlan ? h("span.busy-h", { title: "Busy work: email, forms, scheduling, formatting. No target." }, "Busy " + fmtH(bPlan)) : null));
  }
  const folds = t => t.done && !justDone.has(t.id);
  const openOther = other.filter(t => !folds(t)), doneWork = work.filter(folds), doneOther = other.filter(folds);
  const othersBox = openOther.length ? h("div.todo-others", {}, work.length ? head("Other") : null) : null;
  const right = othersBox || doneOther.length ? h("div.todo-right") : null;
  if (right) box.append(right);
  if (othersBox) right.append(othersBox);
  const doneOpen = !doneFolded();
  const doneSec = n => n ? h("div.todo-done" + (doneOpen ? ".open" : ""), {}, h("button.todo-done-line", { type: "button", "aria-expanded": String(doneOpen), title: doneOpen ? "Fold the to-dos you've done" : "Show the to-dos you've done",
    onclick: () => { state.data.settings.doneFolded = doneOpen; save(); redrawFrom(weekStart()); } }, h("span.li-car", {}, doneOpen ? "▾" : "▸"), " Done · " + n)) : null;
  const doneBox = doneSec(doneOther.length), workDone = doneSec(doneWork.length);
  const holder = td => folds(td) ? (doneOpen ? (isWork(td) ? workDone : doneBox) : null) : isWork(td) ? workBox : othersBox;
  for (const td of [...work.filter(t => !folds(t)), ...openOther, ...doneWork, ...doneOther]) {
    if (!holder(td)) continue;
    const cb = h("input.todo-check", { type: "checkbox", "aria-label": (td.done ? "Not done: " : "Done: ") + td.text });
    cb.checked = !!td.done;
    cb.addEventListener("change", () => { if (cb.checked) justDone.add(td.id); else justDone.delete(td.id); setDone(td, cb.checked); redrawFrom(date); });
    const label = h("span.todo-text", { title: td.text + "\nClick to edit · drag to another day (hold ⌥ to copy), or into or out of Work · right-click for its weight, or to copy" }, td.text);
    label.onclick = () => { if (row && row._dragged) return; editTodoText(label, td); };
    let row = null;
    const redraw = () => redrawFrom(date);
    holder(td).append(row = h("div.todo.ld-" + shadeOf(td) + kindClass(td) + (td.done ? ".done" : "") + (isWork(td) ? ".work" + (over ? ".over" : "") : ""), { "data-id": td.id, "data-w": td.weight, onpointerdown: e => dragTodo(e, row, date, td), oncontextmenu: e => todoMenu(e, date, td) }, cb, label, ongTag(td), hoursBox(td, redraw),
      h("span.todo-end", {}, h("span.todo-tools", {},
      h("button.x", { "aria-label": "Remove to-do", title: "Remove", onclick: () => { removeTodo(td); redrawFrom(date); } }, icon("x")))), subArrow(td, redraw)));
    { const sl = subList(td, redraw); if (sl) holder(td).append(sl); }
  }
  if (workDone) workBox.append(workDone);
  if (doneBox) right.append(doneBox);
  const inp = h("input.add-ev.add-todo", { placeholder: "+ Add to-do", "aria-label": "Add to-do", list: suggestList(), autocomplete: "off" });
  inp.addEventListener("keydown", e => {
    if (e.key === "Enter" && inp.value.trim()) {
      const t = addTodo(date, inp.value.trim());
      renderCalendar(root);
      setTimeout(() => { const again = root.querySelector(`[data-date="${date}"] .add-todo`); again && again.focus(); weightNew(date, t); }, 0);
    }
  });
  inp.addEventListener("paste", e => {
    const lines = (e.clipboardData?.getData("text") || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (lines.length > 1) { e.preventDefault(); addTodos(date, lines); }
  });
  const winp = h("input.add-ev.add-todo.add-work", { placeholder: "+ Add work", "aria-label": "Add work", list: suggestList(), autocomplete: "off", title: `Studying, school, your job, writing: its hours are added up for the day (red past ${WORK_MAX})` });
  winp.addEventListener("keydown", e => {
    if (e.key === "Enter" && winp.value.trim()) {
      const t = addTodo(date, winp.value.trim(), "work");
      renderCalendar(root);
      setTimeout(() => { const again = root.querySelector(`[data-date="${date}"] .add-work`); again && again.focus(); weightNew(date, t); }, 0);
    }
  });
  box.append(inp, winp);
  if (todoClip) box.append(h("div.todo-paste",
    h("button.small", { title: todoClip.join("\n"), onclick: () => addTodos(date, todoClip) }, icon("clipboard"), todoClip.length === 1 ? ` Paste "${short(todoClip[0])}"` : ` Paste ${todoClip.length} to-dos`),
    h("button.x", { "aria-label": "Stop pasting", title: "Done pasting", onclick: () => { todoClip = null; renderCalendar(root); } }, icon("x"))));
  return box;
}
const hasNote = date => !!String((state.data.days[date] && state.data.days[date].note) || "").trim();
function noteBox(date) {
  const ta = h("textarea.day-note", { placeholder: "Notes", rows: 2, "aria-label": "Notes for " + date });
  ta.value = (state.data.days[date] && state.data.days[date].note) || "";
  ta.addEventListener("input", () => { day(date).note = ta.value; save(); });
  return ta;
}

/* ---------- week view ---------- */
const picsHidden = () => !!(state.data.settings && state.data.settings.weekPicsHidden);
function weekPicture(date) {
  const pic = dayPicture(date, () => renderCalendar(root));
  if (pic.classList.contains("dp-blank")) return pic;
  const label = () => picsHidden() ? "Show the pictures" : "Hide the pictures";
  const btn = h("button.dp-fold", { type: "button", title: label(), "aria-label": label(), "aria-expanded": String(!picsHidden()),
    onpointerdown: e => e.stopPropagation(),
    onclick: e => {
      e.stopPropagation();
      state.data.settings.weekPicsHidden = !picsHidden(); save();
      const heads = e.currentTarget.closest(".week-heads");
      if (heads) heads.classList.toggle("pics-off", picsHidden());
      document.querySelectorAll(".dp-fold").forEach(b => { b.title = label(); b.setAttribute("aria-label", label()); b.setAttribute("aria-expanded", String(!picsHidden())); });
    } }, icon("chevron-down"));
  pic.append(btn);
  return pic;
}

const headsFolded = () => !!(state.data.settings && state.data.settings.weekHeadsFolded);
function headsFold() {
  const label = () => headsFolded() ? "Show the to-dos, events and goals above the hours" : "Show only the day's activities";
  const btn = h("button.heads-fold", { type: "button", title: label(), "aria-label": label(), "aria-expanded": String(!headsFolded()),
    onclick: () => {
      state.data.settings.weekHeadsFolded = !headsFolded(); save();
      btn.closest(".week-heads").classList.toggle("heads-off", headsFolded());
      btn.title = label(); btn.setAttribute("aria-label", label()); btn.setAttribute("aria-expanded", String(!headsFolded()));
    } }, icon("chevron-up"));
  return btn;
}

function weekView() {
  const n = weekDays(), start = weekStart(), today = todayYmd();
  const dates = [...Array(n)].map((_, i) => addDays(start, i));
  if (!picsHidden()) preparePics([...[...Array(n)].map((_, i) => addDays(start, n + i)), ...[...Array(n)].map((_, i) => addDays(start, -n + i))]);
  const heads = h("div.week-heads" + (picsHidden() ? ".pics-off" : "") + (headsFolded() ? ".heads-off" : ""), h("div.gutter-head", {}, headsFold()),
    dates.map(dayHeadEl));

  const gutter = h("div.gutter", { style: { height: GRID_H + "px" } });
  for (let m = DAY_START_MIN; m <= DAY_END_MIN; m += 60)
    gutter.append(h("span.hour", { style: { top: (m - DAY_START_MIN) * PX_PER_MIN + "px" } }, m === DAY_END_MIN ? "12am" : fmtTime(m)));

  const cols = dates.map(date => dayColumn(date, date === today));
  const scroll = h("div.grid-scroll" + (ROW < 9 ? ".compact" : ""), { style: { "--row": ROW + "px" } }, h("div.week-grid", gutter, cols));
  let pinch = 0;
  scroll.addEventListener("wheel", e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); pinch += e.deltaY;
    if (Math.abs(pinch) >= 40) { const dir = pinch > 0 ? 1 : -1; pinch = 0; zoomHours(dir); }
  }, { passive: false });
  setTimeout(() => {
    if (cal.scrollTop != null) scroll.scrollTop = cal.scrollTop;
    else { const n = new Date(), mins = n.getHours() * 60 + n.getMinutes(); scroll.scrollTop = Math.max(0, (Math.min(mins, 20 * 60) - DAY_START_MIN - 90) * PX_PER_MIN); }
  }, 0);
  return h("div.week.days-" + n, { style: { "--days": n } }, heads, scroll);
}

function dayHeadEl(date) {
  const today = todayYmd(), d = parseYmd(date);
  return h("div.day-head" + (date === today ? ".today" : "") + frameClass(date), { "data-date": date },
    h("div.dh-top", date === today ? h("span.today-tag", {}, "Today") : null, h("span.dow", {}, DOW_LONG[d.getDay()]), h("span.dnum", {}, d.getDate()), lockPill(date)),
    weekPicture(date), dayEvents(date), addEventInput(date), dayTodos(date), hasNote(date) ? noteBox(date) : null);
}
export function redrawFrom(date) {
  const wh = root && cal.view === "week" ? root.querySelector(".week-heads") : null;
  if (!wh) { renderCalendar(root); return; }
  picDrawing(); resetLockedIn();
  const st = wh.scrollTop, a = document.activeElement;
  for (const old of [...wh.querySelectorAll(":scope > .day-head")]) if (old.dataset.date >= date) old.replaceWith(dayHeadEl(old.dataset.date));
  wh.scrollTop = st;
}
function dayColumn(date, isToday) {
  const col = h("div.day-col" + (isToday ? ".today" : ""), { "data-date": date, style: { height: GRID_H + "px" } });
  for (const o of layout(activitiesOn(date))) col.append(block(o, date));
  if (isToday) {
    const n = new Date(), m = n.getHours() * 60 + n.getMinutes();
    if (m >= DAY_START_MIN && m <= DAY_END_MIN) col.append(h("div.now-line", { style: { top: (m - DAY_START_MIN) * PX_PER_MIN + "px" } }));
  }
  col.addEventListener("mousedown", e => { if (e.button === 0 && e.target === col) dragCreate(e, col, date); });
  return col;
}

function block(o, date) {
  const { a } = o, cat = CATEGORIES[a.category] || CATEGORIES.other;
  const required = a.required ?? cat.required;
  const top = (Math.max(o.s, DAY_START_MIN) - DAY_START_MIN) * PX_PER_MIN;
  const height = Math.max(ROW, (Math.min(o.e, DAY_END_MIN) - Math.max(o.s, DAY_START_MIN)) * PX_PER_MIN);
  const L = (o.lane / o.lanes) * 100, W = 100 / o.lanes, pad = required ? 2 : 12;
  const el = h("div.act" + (required ? ".full" : ".flex"), { "data-act": a.id,
    style: { ...catVars(CATEGORIES[a.category] ? a.category : "other"), top: top + (required ? 0 : 2) + "px", height: height - (required ? 1 : 4) + "px", left: `calc(${L}% + ${pad}px)`, width: `calc(${W}% - ${pad * 2}px)` },
    title: `${a.title}\n${fmtTime(o.s)} – ${fmtTime(o.e)}${a.notes ? "\n" + a.notes : ""}`,
  },
    h("div.act-title", {}, a.repeat ? icon("repeat") : null, a.title),
    height >= 30 ? h("div.act-time", {}, `${fmtTime(o.s)} – ${fmtTime(o.e)}`) : null,
    height >= 60 && a.notes ? h("div.act-notes", {}, a.notes) : null,
    h("div.resize", { title: "Drag to change the end time" }));
  el.addEventListener("mousedown", e => { if (e.button === 0) dragActivity(e, el, a, date, o); });
  return el;
}

const yToMin = (col, clientY) => {
  const r = col.getBoundingClientRect();
  const m = DAY_START_MIN + Math.floor((clientY - r.top) / ROW) * SLOT;
  return Math.min(DAY_END_MIN - SLOT, Math.max(DAY_START_MIN, m));
};

function dragCreate(e, col, date) {
  e.preventDefault();
  const s0 = yToMin(col, e.clientY);
  const ghost = h("div.ghost");
  col.append(ghost);
  let s = s0, en = s0 + SLOT;
  const draw = () => { Object.assign(ghost.style, { top: (s - DAY_START_MIN) * PX_PER_MIN + "px", height: (en - s) * PX_PER_MIN + "px" }); ghost.textContent = `${fmtTime(s)} – ${fmtTime(en)}`; };
  draw();
  const mv = ev => { const m = yToMin(col, ev.clientY); s = Math.min(s0, m); en = Math.max(s0, m) + SLOT; draw(); };
  const up = () => {
    window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up);
    if (en - s === SLOT) en = Math.min(DAY_END_MIN, s + 60); // a plain click makes a 1-hour activity
    editActivity(null, { date, start: fromMin(s), end: fromMin(en) }, () => ghost.remove());
  };
  window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
}

function dragActivity(e, el, a, date, o) {
  e.preventDefault(); e.stopPropagation();
  const resize = e.target.classList.contains("resize");
  const gridTop = () => el.parentElement.getBoundingClientRect().top, y0 = e.clientY - gridTop(), len = o.e - o.s;
  let moved = false, ns = o.s, ne = o.e, nd = date, edge = null;
  const colAt = x => { const c = [...root.querySelectorAll(".day-col")]; return c.find(k => x < k.getBoundingClientRect().right) || c[c.length - 1]; };
  const turned = ev => {
    for (const x of root.querySelectorAll(`.day-col[data-date="${date}"] .act`)) if (x !== el && x.dataset.act === a.id) x.remove(); // (back in its own week: it's in your hand)
    const c = colAt(ev.clientX); nd = c.dataset.date; c.append(el); mv(ev);
  };
  const mv = ev => {
    const dm = Math.round((ev.clientY - gridTop() - y0) / ROW) * SLOT;
    if (!moved && Math.abs(ev.clientY - e.clientY) < 4 && Math.abs(ev.clientX - e.clientX) < 4) return;
    if (!moved && !resize) edge = edgeTurn(e, turned);
    moved = true; el.classList.add("dragging");
    if (resize) { ne = Math.min(DAY_END_MIN, Math.max(o.s + SLOT, o.e + dm)); el.style.height = (ne - ns) * PX_PER_MIN + "px"; }
    else {
      ns = Math.min(DAY_END_MIN - len, Math.max(DAY_START_MIN, o.s + dm)); ne = ns + len;
      el.style.top = (ns - DAY_START_MIN) * PX_PER_MIN + "px";
      const under = colAt(ev.clientX);
      if (under && under.dataset.date !== nd) { nd = under.dataset.date; under.append(el); }
      edge.move(ev);
    }
    el.querySelector(".act-time") && (el.querySelector(".act-time").textContent = `${fmtTime(ns)} – ${fmtTime(ne)}`);
  };
  const up = async () => {
    window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); if (edge) edge.stop();
    if (!moved) return editActivity(a, null, null, date);
    if (ns === o.s && ne === o.e && nd === date) return renderCalendar(root);
    if (a.repeat) {
      const choice = await repeatChoice(nd !== date);
      if (choice === "one") { splitOff(a, date, { date: nd, start: fromMin(ns), end: fromMin(ne) }); }
      else if (choice === "all") { a.start = fromMin(ns); a.end = fromMin(ne); }
    } else { a.date = nd; a.start = fromMin(ns); a.end = fromMin(ne); }
    save(); renderCalendar(root);
  };
  window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
}

function repeatChoice(dayChanged) {
  return new Promise(res => {
    const buttons = [{ label: "Cancel", onClick: () => res(null) }];
    if (!dayChanged) buttons.push({ label: "Every repeat", onClick: () => res("all") });
    buttons.push({ label: "Just this day", primary: true, onClick: () => res("one") });
    modal({ title: "This activity repeats", body: h("p", {}, dayChanged ? "Moving it to another day changes just this one time." : "Change just this day, or every time it repeats?"), buttons, onClose: () => res(null) });
  });
}
export function splitOff(a, date, changes) {
  (a.skip ||= []).push(date);
  const copy = { ...a, id: uid(), repeat: null, skip: [], date, ...changes };
  state.data.activities.push(copy);
  return copy;
}

/* ---------- activity dialog ---------- */
export function timeOptions(fromM, toM) { const out = []; for (let m = fromM; m <= toM; m += SLOT) out.push([fromMin(m), m === DAY_END_MIN ? "12am (midnight)" : fmtTime(m)]); return out; }

export function editActivity(a, preset, onCancel, occDate) {
  const isNew = !a;
  const v = a ? { ...a, date: occDate || a.date } : { title: "", category: "work", required: null, notes: "", repeat: null, ...preset };
  const title = h("input", { value: v.title, placeholder: "Work shift, Evidence class, Dentist, Dinner with Sam…" });
  const cat = select(Object.entries(CATEGORIES).map(([k, c]) => [k, c.label]), v.category);
  const req = h("input", { type: "checkbox", checked: v.required ?? CATEGORIES[v.category].required });
  cat.addEventListener("change", () => { req.checked = CATEGORIES[cat.value].required; });
  const date = h("input", { type: "date", value: v.date });
  const start = select(timeOptions(DAY_START_MIN, DAY_END_MIN - SLOT), v.start);
  const end = select(timeOptions(DAY_START_MIN + SLOT, DAY_END_MIN), v.end);
  const rep = h("input", { type: "checkbox", checked: !!v.repeat });
  const repDays = new Set(v.repeat && v.repeat.days ? v.repeat.days : [weekday(v.date)]);
  const how = select([["week", "Every week, on these days"], ["month", "Every month, on the same date"]], v.repeat && v.repeat.every === "month" ? "month" : "week");
  const dayBtns = h("div.day-picks", [1, 2, 3, 4, 5, 6, 0].map(d => {
    const b = h("button.pick" + (repDays.has(d) ? ".on" : ""), { type: "button", onclick: () => { repDays.has(d) ? repDays.delete(d) : repDays.add(d); b.classList.toggle("on"); } }, DOW[d]);
    return b;
  }));
  const until = h("input", { type: "date", value: (v.repeat && v.repeat.until) || "" });
  const daysBox = field("On these days", dayBtns);
  const repBox = h("div.repeat-box", field("How often", how), daysBox, field("Until (leave empty to keep going)", until));
  const syncRep = () => { repBox.style.display = rep.checked ? "" : "none"; daysBox.style.display = how.value === "month" ? "none" : ""; }; syncRep();
  rep.addEventListener("change", syncRep); how.addEventListener("change", syncRep);
  let eff = v.effort || effortOf(v.title), effSet = !!v.effort;
  const effBtns = EFFORTS.map(([k, n]) => h("button.pick" + (eff === k ? ".on" : ""), { type: "button", "data-effort": k, onclick: () => { eff = k; effSet = true; syncEff(); } }, n));
  const syncEff = () => effBtns.forEach(b => b.classList.toggle("on", b.dataset.effort === eff));
  const effBox = h("div.effort-box", field("Effort (it counts in the day's Load Rating)", h("div.day-picks.effort-picks", effBtns)));
  const syncEffBox = () => effBox.style.display = (CATEGORIES[cat.value] || {}).counts ? "" : "none"; syncEffBox();
  cat.addEventListener("change", syncEffBox);
  title.addEventListener("input", () => { if (!effSet) { eff = effortOf(title.value); syncEff(); } });
  const notes = h("textarea", { rows: 2, placeholder: "Room, address, what to bring…" }); notes.value = v.notes || "";
  const msg = h("div.field-error");
  const body = h("div.form",
    field("Title", title),
    h("div.row2", field("Type", cat), field("Date", date)),
    h("div.row2", field("Starts", start), field("Ends", end)),
    effBox,
    h("label.check", {}, req, h("span", {}, "Required — fills the whole width of the day (work, meetings, appointments)")),
    h("label.check", {}, rep, h("span", {}, "Repeats")), repBox,
    field("Notes", notes), msg);

  const collect = () => {
    msg.textContent = "";
    if (!title.value.trim()) { msg.textContent = "Give the activity a title."; title.focus(); return null; }
    if (toMin(end.value) <= toMin(start.value)) { msg.textContent = "The end time has to be after the start time."; return null; }
    if (!date.value) { msg.textContent = "Pick a date."; return null; }
    if (rep.checked && how.value !== "month" && !repDays.size) { msg.textContent = "Pick at least one day for it to repeat on."; return null; }
    return { title: title.value.trim(), category: cat.value, required: req.checked, date: date.value, start: start.value, end: end.value,
      notes: notes.value.trim(), repeat: rep.checked ? (how.value === "month" ? { every: "month", until: until.value || null } : { days: [...repDays], until: until.value || null }) : null,
      effort: (CATEGORIES[cat.value] || {}).counts ? eff : (v.effort || undefined) };
  };
  const buttons = [];
  if (!isNew) {
    buttons.push({ label: a.repeat ? "Delete…" : "Delete", danger: true, left: true, onClick: async () => {
      if (a.repeat) {
        const c = await new Promise(res => modal({ title: "Delete a repeating activity", body: h("p", {}, "Delete just this day, or every time it repeats?"), buttons: [
          { label: "Cancel", onClick: () => res(null) }, { label: "Every repeat", danger: true, onClick: () => res("all") }, { label: "Just this day", primary: true, onClick: () => res("one") }], onClose: () => res(null) }));
        if (!c) return false;
        if (c === "one") (a.skip ||= []).push(occDate);
        else state.data.activities = state.data.activities.filter(x => x !== a);
      } else {
        if (!(await confirmBox("Delete activity", `Delete "${a.title}"?`))) return false;
        state.data.activities = state.data.activities.filter(x => x !== a);
      }
      save(); renderCalendar(root);
    } });
  }
  buttons.push({ label: "Cancel", onClick: () => { onCancel && onCancel(); } });
  if (!isNew && a.repeat) buttons.push({ label: "Save this day only", onClick: () => {
    const c = collect(); if (!c) return false;
    splitOff(a, occDate, { ...c, repeat: null }); save(); renderCalendar(root);
  } });
  buttons.push({ label: isNew ? "Add activity" : a.repeat ? "Save all repeats" : "Save", primary: true, onClick: () => {
    const c = collect(); if (!c) return false;
    if (isNew) state.data.activities.push({ id: uid(), skip: [], ...c });
    else { const keepDate = a.repeat && c.repeat ? a.date : c.date; Object.assign(a, c, { date: keepDate }); }
    save(); renderCalendar(root);
  } });
  modal({ title: isNew ? "New activity" : "Edit activity", body, buttons, onClose: onCancel });
}

/* ---------- quarter view: three months side by side ---------- */
const quarterStart = date => { const d = parseYmd(date); return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1); };
function quarterView() {
  const q0 = quarterStart(cal.anchor), today = todayYmd();
  const months = [0, 1, 2].map(k => new Date(q0.getFullYear(), q0.getMonth() + k, 1));
  return h("div.quarter", months.map(m0 => {
    const first = ymd(m0), start = mondayOf(first), last = ymd(new Date(m0.getFullYear(), m0.getMonth() + 1, 0));
    const weeks = 6; // always six rows, so the three months line up and fill the window (unused days are blank)
    const grid = h("div.q-grid", ["M", "T", "W", "T", "F", "S", "S"].map(d => h("div.q-dow", {}, d)));
    for (let i = 0; i < weeks * 7; i++) {
      const date = addDays(start, i), d = parseYmd(date);
      if (d.getMonth() !== m0.getMonth()) { grid.append(h("div.q-cell.blank")); continue; }
      const items = [];
      for (const hd of holidaysOn(date, state.data.settings.hiddenHolidays || [])) items.push(h("div.q-item.holiday.hg-" + hd.group, { title: hd.name + (hd.note ? "\n" + hd.note : "") }, hd.icon ? icon(hd.icon) : null, hd.short || hd.name));
      for (const { text } of birthdaysOn(date)) items.push(h("div.q-item.birthday", { title: text }, icon("cake"), text));
      const evs = ((state.data.days[date] || {}).events || []).map((ev, i) => ({ ev, i, t: timeIn(ev.text) }))
        .sort((a, b) => (a.t ? 0 : 1) - (b.t ? 0 : 1) || (a.t && b.t ? a.t.min - b.t.min : 0) || a.i - b.i);
      for (const { ev, t } of evs) {
        const tp = topicOf(ev);
        items.push(h("div.q-item.ev.c-" + (tp.color || "coral"), { title: `${ev.text}\nTopic: ${tp.label}\nRight-click to make it multi-day`, "data-ev": ev.id || "", "data-date": date,
          oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); spanMenu(e.currentTarget, date, ev); } }, t ? h("strong", {}, t.label + " ") : null, t ? t.rest : ev.text));
      }
      const acts = activitiesOn(date), MAX = 3;
      grid.append(h("div.q-cell" + (date === today ? ".today" : "") + ([5, 6].includes((i % 7)) ? ".wkend" : "") + frameClass(date), { "data-date": date,
        title: "Open this week", onclick: () => { gotoDate(date); renderCalendar(root); } },
        h("div.q-num", {}, d.getDate()), spanBands(date),
        items.slice(0, MAX), items.length > MAX ? h("div.q-more", {}, `+${items.length - MAX} more`) : null,
        acts.length ? h("div.q-dots", acts.slice(0, 8).map(o => h("span.q-dot", { style: catVars(CATEGORIES[o.a.category] ? o.a.category : "other"), title: `${fmtTime(o.s)} ${o.a.title}` }))) : null));
    }
    return h("div.q-month", h("div.q-title", { onclick: () => { cal.view = "month"; cal.anchor = first; renderCalendar(root); }, title: "Open this month" }, `${MONTHS[m0.getMonth()]} ${m0.getFullYear()}`), grid);
  }));
}
const daysBetweenYmd = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);

/* ---------- month view ---------- */
function monthView() {
  const a = parseYmd(cal.anchor), first = ymd(new Date(a.getFullYear(), a.getMonth(), 1));
  const start = mondayOf(first), today = todayYmd();
  const grid = h("div.month-grid", ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => h("div.mh", {}, d)));
  for (let i = 0; i < 42; i++) {
    const date = addDays(start, i), d = parseYmd(date);
    const acts = activitiesOn(date);
    const note = hasNote(date) ? state.data.days[date].note.trim() : "";
    grid.append(h("div.mcell" + (d.getMonth() !== a.getMonth() ? ".other" : "") + (date === today ? ".today" : "") + frameClass(date), { "data-date": date,
      onclick: e => { if (e.target.closest("button")) return; gotoDate(date); renderCalendar(root); }, title: "Open this week" },
      h("div.mnum", {}, d.getDate(), lockMini(date)),
      dayEvents(date, true),
      h("div.mact", acts.slice(0, 4).map(o => h("div.mdot", { style: catVars(CATEGORIES[o.a.category] ? o.a.category : "other") },`${fmtTime(o.s)} ${o.a.title}`)),
        acts.length > 4 ? h("div.more", {}, `+${acts.length - 4} more`) : null),
      (() => { const tds = todosOn(date), open = tds.filter(t => !t.done);
        return tds.length ? h("div.mtodo" + (open.length ? "" : ".all-done"), { title: tds.map(t => (t.done ? "☑ " : "☐ ") + t.text).join("\n") },
          icon(open.length ? "square" : "square-check"), open.length ? `${open.length} to-do${open.length === 1 ? "" : "s"} left` : "To-dos done") : null; })(),
      note ? h("div.mnote", { title: note }, note) : null));
  }
  return h("div.month", grid);
}
