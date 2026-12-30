
export const CATEGORIES = {
  work:        { label: "Work",        color: "blue",   required: true },
  meeting:     { label: "Meeting",     color: "purple", required: true,  counts: true },
  appointment: { label: "Appointment", color: "teal",   required: true,  counts: true },
  social:      { label: "Social",      color: "green",  required: false, counts: true },
  workout:     { label: "Workout",     color: "coral",  required: false },
  gaming:      { label: "Gaming",      color: "pink",   required: false },
  other:       { label: "Other",       color: "amber",  required: false },
};

export const DAY_START_MIN = 5 * 60;   // 5:00 am
export const DAY_END_MIN = 24 * 60;    // 12:00 am (midnight)
export const SLOT = 15;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- dates (all as local "YYYY-MM-DD" strings) ---------- */
export const pad = n => String(n).padStart(2, "0");
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const todayYmd = () => ymd(new Date());
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const weekday = s => parseYmd(s).getDay(); // 0 = Sunday
export function mondayOf(s) { const wd = weekday(s); return addDays(s, wd === 0 ? -6 : 1 - wd); }
export const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MON_SHORT = MONTHS.map(m => m.slice(0, 3));
export const niceDate = s => { const d = parseYmd(s); return `${DOW[d.getDay()]} ${MON_SHORT[d.getMonth()]} ${d.getDate()}`; };

export const toMin = hhmm => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const fromMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export function fmtTime(m) {
  const h = Math.floor(m / 60) % 24, mm = m % 60;
  const ap = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return mm ? `${h12}:${pad(mm)}${ap}` : `${h12}${ap}`;
}

/* ---------- default data ---------- */
function defaultData() {
  const ex = (name, kind, step, extra = {}) => ({ id: uid(), name, kind, step, ...extra });
  const bench = ex("Bench press", "weight", 5), ohp = ex("Overhead press", "weight", 5), dips = ex("Dips", "bodyweight", 5);
  const row = ex("Barbell row", "weight", 5), pull = ex("Pull-ups", "bodyweight", 5), curl = ex("Dumbbell curl", "weight", 2.5, { equip: "dumbbell" });
  const squat = ex("Squat", "weight", 10), rdl = ex("Romanian deadlift", "weight", 10), plank = ex("Plank", "timed", 10);
  const run = ex("Run", "cardio", 0.25);
  const item = (e, sets, reps, start) => ({ exerciseId: e.id, sets, reps, start });
  const push = { id: uid(), name: "Push day", color: "coral", items: [item(bench, 2, 8, 135), item(ohp, 2, 8, 85), item(dips, 2, 10, 0)] };
  const pullT = { id: uid(), name: "Pull day", color: "purple", items: [item(row, 2, 8, 115), item(pull, 2, 8, 0), item(curl, 2, 12, 25)] };
  const legs = { id: uid(), name: "Leg day", color: "teal", items: [item(squat, 2, 8, 185), item(rdl, 2, 10, 135), item(plank, 2, 45, 45)] };
  const cardio = { id: uid(), name: "Cardio", color: "green", items: [{ exerciseId: run.id, sets: 1, reps: 0, start: 3, minutes: 30 }] };
  return {
    version: 1,
    activities: [],
    days: {},
    workouts: {
      exercises: [bench, ohp, dips, row, pull, curl, squat, rdl, plank, run],
      types: [push, pullT, legs, cardio],
      schedule: { 1: push.id, 2: pullT.id, 3: legs.id, 4: null, 5: push.id, 6: pullT.id, 0: legs.id },
      logs: [],
    },
  };
}

/* ---------- state + saving ---------- */
export const state = { data: null, folder: "", saveError: null };
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
let saveTimer = null;

export async function loadAll() {
  const r = await window.api.load();
  state.folder = r.folder;
  if (r.error) throw new Error(r.error);
  if (!r.data && r.hasBackups) throw new Error(`Your calendar file isn't in ${r.folder} yet, but its backups are. OneDrive may still be downloading it: wait a minute and reopen the app. (If it's really gone, copy the newest file from the "backups" folder there and rename it calendar-data.json.)`);
  state.data = r.data || defaultData();
  migrate(state.data);
  base = r.data ? JSON.parse(JSON.stringify(state.data)) : null;
  loaded = true;
  if (!r.data) await saveNow();
}

function migrate(d) {
  d.activities ||= []; d.days ||= {};
  delete d.budget; // (the budget was removed)
  if (d.settings) delete d.settings.nightly; // (so was the evening notification)
  d.settings ||= { theme: "classic", catColors: {} };
  for (const a of d.activities) if (a && a.category === "class") a.category = "meeting";
  const cc = d.settings.catColors || {}; if (cc.class) { if (!cc.meeting) cc.meeting = cc.class; delete cc.class; }
  for (const g of ((d.settings.lockedIn || {}).goals || [])) if (g && g.category === "class") g.category = "meeting";
  d.workouts ||= defaultData().workouts;
  d.workouts.pauses ||= []; // periods without workouts: { id, from, to (null: until you resume) }
  d.workouts.startDate ||= todayYmd(); // missed workouts are only flagged from the day you started
}

export function save() {
  if (!loaded) return; // never save before your calendar has loaded
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
  listeners.forEach(fn => fn());
}

/* ---------- keeping both computers' changes ---------- */
let base = null, loaded = false, saving = false;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = v => v && typeof v === "object" && !Array.isArray(v);
const byId = list => Array.isArray(list) && list.length > 0 && list.every(x => isObj(x) && x.id != null);
export function merge3(b, l, d) {
  if (same(l, b)) return d;          // only the other computer changed it (or nobody did)
  if (same(d, b) || same(l, d)) return l; // only this window changed it, or both made the same change
  if (isObj(l) && isObj(d)) {
    const out = {}, bo = isObj(b) ? b : {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(d), ...Object.keys(bo)])) {
      const v = merge3(bo[k], l[k], d[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if ((byId(l) || !l.length) && (byId(d) || !d.length) && Array.isArray(l) && Array.isArray(d)) {
    const bm = new Map((Array.isArray(b) ? b : []).filter(isObj).map(x => [x.id, x])), dm = new Map(d.map(x => [x.id, x])), lm = new Map(l.map(x => [x.id, x]));
    const out = [];
    for (const x of l) { // yours, in your order (unless the other computer deleted it and you hadn't changed it)
      if (!dm.has(x.id)) { if (bm.has(x.id) && same(x, bm.get(x.id))) continue; out.push(x); continue; }
      out.push(merge3(bm.get(x.id), x, dm.get(x.id)));
    }
    for (const x of d) if (!lm.has(x.id)) { // the other computer's: new ones join; ones you deleted stay deleted unless changed there
      if (bm.has(x.id) && same(x, bm.get(x.id))) continue;
      out.push(x);
    }
    return out;
  }
  return l; // both changed the same value: this window wins
}
export async function saveNow(opts = {}) {
  clearTimeout(saveTimer); saveTimer = null;
  if (!loaded || !state.data) return;
  if (saving) { saveTimer = setTimeout(saveNow, 300); return; }
  saving = true;
  try {
    let json = JSON.stringify(state.data, null, 1);
    let r = await window.api.save(json, opts);
    if (!r.ok && r.kind === "conflict") {
      const disk = await window.api.load();
      if (disk.data) {
        migrate(disk.data);
        state.data = merge3(base, state.data, disk.data);
        json = JSON.stringify(state.data, null, 1);
        r = await window.api.save(json, opts);
        if (r.ok) r.merged = true;
      }
    }
    if (!r.ok && r.kind === "tooSmall" && !opts.force) {
      const ok = window.confirm(`WorkLife held back a save to keep your data safe.\n\n${r.error}\n\nThat usually means this window has an old or empty copy of your calendar. Choose Cancel (recommended), then close and reopen WorkLife to load your calendar.\n\nOnly choose OK if you really did just delete most of your calendar.`);
      if (ok) { saving = false; return saveNow({ force: true }); }
    }
    if (r.ok) base = JSON.parse(json);
    state.saveError = r.ok ? null : r.error;
    document.dispatchEvent(new CustomEvent("saved", { detail: r }));
  } finally { saving = false; }
}

export async function reloadIfChanged() {
  if (!loaded || saving) return false;
  if (!(await window.api.changedOnDisk())) return false;
  const r = await window.api.load();
  if (!r.data) return false;
  migrate(r.data);
  const pending = !!saveTimer;
  state.data = pending ? merge3(base, state.data, r.data) : r.data;
  base = JSON.parse(JSON.stringify(r.data));
  if (pending) { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
  return true;
}

export const day = date => (state.data.days[date] ||= { note: "", events: [] });
