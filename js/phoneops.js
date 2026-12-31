import { state, save, day, ymd, CATEGORIES } from "./store.js";
import { splitOff, effortOf } from "./calendar.js";
import { addTodo, setDone, renameTodo, removeTodo, moveTodo, todosOn, anyTask, saveTasks, setRepeat } from "./tasks.js";
import { resetLockedIn } from "./lockedin.js";

const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
const clean = s => String(s || "").trim().slice(0, 200);
const eventsOn = date => (state.data.days[date] || {}).events || [];
const findEvent = op => eventsOn(op.date).find(e => op.ev ? e.id === op.ev : !e.id && e.text === op.was);
const findTodo = op => { if (isDate(op.date)) todosOn(op.date); return anyTask(op.todo); }; // (todosOn makes that day's copy of a repeating one)

const EVERY = ["day", "weekdays", "week", "month"], isTime = s => /^([01]\d|2[0-4]):[0-5]\d$/.test(s || "");
function actFields(f) {
  if (!f || !clean(f.title) || !isTime(f.start) || !isTime(f.end) || f.end <= f.start || !CATEGORIES[f.category]) return null;
  const r = f.repeat, until = r && isDate(r.until) ? r.until : null, days = r && Array.isArray(r.days) ? r.days.filter(d => d >= 0 && d <= 6) : [];
  return { title: clean(f.title), category: f.category, start: f.start, end: f.end, repeat: !r ? null : r.every === "month" ? { every: "month", until } : days.length ? { days, until } : null };
}

export function applyOp(op) {
  switch (op.type) {
    case "event.add": {
      const text = clean(op.text); if (!isDate(op.date) || !text) return true;
      const d = day(op.date); d.events ||= []; if (!d.events.some(e => e.id === op.ev)) d.events.push({ id: op.ev, text }); return true;
    }
    case "event.edit": {
      const to = isDate(op.to) ? op.to : op.date;
      const ev = findEvent(op); if (!ev) return to !== op.date && eventsOn(to).some(e => e.id && e.id === op.ev);
      if (clean(op.text)) ev.text = clean(op.text);
      if (to !== op.date) {
        const d = day(op.date), t = day(to); d.events = d.events.filter(e => e !== ev); (t.events ||= []).push(ev);
        for (const s of state.data.spans || []) for (const end of [s.from, s.to]) if (ev.id && end.id === ev.id && end.date === op.date) end.date = to;
      }
      return true;
    }
    case "event.del": { const ev = findEvent(op); if (ev) day(op.date).events = eventsOn(op.date).filter(e => e !== ev); return true; }
    case "act.add": {
      const f = actFields(op.act), l = state.data.activities; if (!f || !isDate(op.date) || l.some(a => a.id === op.actId)) return true;
      const c = CATEGORIES[f.category]; l.push({ id: op.actId, skip: [], required: c.required, notes: "", date: op.date, ...f, effort: c.counts ? effortOf(f.title) : undefined }); return true;
    }
    case "act.edit": { // (copyId: just that day, which becomes an activity of its own)
      const l = state.data.activities, a = l.find(x => x.id === op.actId), f = actFields(op.act); if (!a) return false; if (!f) return true;
      if (f.category !== a.category) { const c = CATEGORIES[f.category]; f.required = c.required; if (c.counts && !a.effort) f.effort = effortOf(f.title); }
      if (op.copyId) { if (!l.some(x => x.id === op.copyId)) splitOff(a, op.date, { ...f, repeat: null, id: op.copyId }); }
      else Object.assign(a, f, isDate(op.to) && !(a.repeat && f.repeat) ? { date: op.to } : {});
      return true;
    }
    case "act.del": {
      const a = state.data.activities.find(x => x.id === op.actId); if (!a) return true;
      if (op.one) { if (!(a.skip ||= []).includes(op.date)) a.skip.push(op.date); } else state.data.activities = state.data.activities.filter(x => x !== a);
      return true;
    }
    case "todo.add": if (isDate(op.date) && clean(op.text) && !anyTask(op.todo)) { const t = addTodo(op.date, op.text, null, op.todo); if (t && EVERY.includes(op.rep)) t.rep = { every: op.rep }; } return true;
    case "todo.rep": { const t = findTodo(op); if (!t) return false; if (!t.gone) setRepeat(t, EVERY.includes(op.every) ? op.every : "", op.date, ymd(new Date(op.at))); return true; }
    case "todo.done": { const t = findTodo(op); if (!t) return false; if (!t.gone && !!t.done !== !!op.on) setDone(t, !!op.on); return true; }
    case "todo.edit": { const t = findTodo(op); if (!t) return false; if (t.gone) return true; if (clean(op.text)) renameTodo(t, op.text); if (isDate(op.to)) moveTodo(t, op.to); return true; }
    case "todo.del": { const t = findTodo(op); if (!t) return false; if (!t.gone) removeTodo(t); return true; }
    case "goal": { if (!isDate(op.date)) return true; const lk = (day(op.date).lockin ||= {}); if (op.on) lk[op.goal] = true; else delete lk[op.goal]; resetLockedIn(); return true; }
    case "ex.add": { const w = state.data.workouts; if (op.ex && op.ex.id && !w.exercises.some(e => e.id === op.ex.id)) w.exercises.push(op.ex); return true; }
    case "log.put": { // (a day has one log: the one saved later)
      const w = state.data.workouts, l = op.log; if (!l || !isDate(l.date) || !Array.isArray(l.entries)) return true;
      if (w.logs.some(x => (x.id === l.id || x.date === l.date) && String(x.savedAt || "") > String(l.savedAt || ""))) return true;
      w.logs = w.logs.filter(x => x.id !== l.id && x.date !== l.date); w.logs.push(l);
      const t = w.types.find(x => x.id === l.typeId); if (t) for (const it of t.items) if (l.entries.some(e => e.exerciseId === it.exerciseId)) delete it.useStartOnce;
      resetLockedIn(); return true;
    }
    case "log.del": { const w = state.data.workouts; w.logs = w.logs.filter(x => x.id !== op.log); resetLockedIn(); return true; }
  }
  return true; // (a kind from a newer version)
}

const DAY = 864e5;
export async function takePhone() {
  const ops = (await window.api.phoneLoad()).filter(o => o && o.id && o.type).sort((a, b) => a.at - b.at);
  const seen = (state.data.phone || {}).done || {};
  const fresh = ops.filter(o => !seen[o.id]); if (!fresh.length) return 0;
  const done = ((state.data.phone ||= {}).done ||= {}), now = Date.now(); let n = 0;
  for (const op of fresh) {
    let ok = true; try { ok = applyOp(op); } catch (e) { console.warn("phone change", op.type, e); }
    if (!ok && now - op.at < 2 * DAY) continue; // (its to-do or event may still be syncing: tried again)
    done[op.id] = now; if (ok) n++;
  }
  if (!n && !fresh.some(o => done[o.id])) return 0;
  const listed = new Set(ops.map(o => o.id));
  for (const [id, at] of Object.entries(done)) if (!listed.has(id) && now - at > 60 * DAY) delete done[id];
  await saveTasks(); save();
  return n;
}
