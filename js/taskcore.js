(function () {
"use strict";

/* ---------- days ---------- */
const ymdOf = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
const today = () => ymdOf(new Date());
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymdOf(d); };
const dayNo = s => Math.round(parse(s).getTime() / 86400000);

/* ---------- repeats ---------- */
const lastDayOf = (y, m) => new Date(y, m + 1, 0).getDate();
function repFalls(rep, start, date) {
  if (!rep || !start || date < start) return false;
  const d = parse(date), wd = d.getDay(), e = rep.every;
  if (e === "day") return true;
  if (e === "weekdays") return wd >= 1 && wd <= 5;
  if (e === "week") return wd === parse(start).getDay();
  if (e === "month") return d.getDate() === Math.min(parse(start).getDate(), lastDayOf(d.getFullYear(), d.getMonth()));
  return false;
}
const REPEATS = [["", "Doesn't repeat"], ["day", "Every day"], ["weekdays", "Every weekday"], ["week", "Every week"], ["month", "Every month"]];

/* ---------- weights ---------- */
const TIMES = [["none", "No time", 1], ["15m", "15 min", 1], ["30m", "30 min", 1.75], ["45m", "45 min", 2.4], ["1h", "1 hour", 3], ["90m", "90 min", 4.2],
  ["3h", "2–3 hours", 6], ["half", "Half day", 10], ["workday", "Full workday (8 h)", 18]];
const OLD_MIN = { none: 0, "1h": 60, "3h": 150, half: 240, workday: 480 };
const minsOfT = k => typeof k !== "string" ? null : Object.prototype.hasOwnProperty.call(OLD_MIN, k) ? OLD_MIN[k] : /^\d+m$/.test(k || "") ? parseInt(k, 10) : null;
const timeKey = m => m <= 0 ? "none" : m === 60 ? "1h" : m + "m";
const timeLabel = k => { const m = minsOfT(k); if (m == null) return ""; if (!m) return "no time"; const h = Math.floor(m / 60), r = m % 60; return h ? h + " h" + (r ? " " + r : "") : r + " min"; };
const H_CHIPS = [0, 1, 2, 3, 4, 5, 6, 7, 8], M_CHIPS = [0, 15, 30, 45];
const timePick = (k, part, work) => { const cur = minsOfT(k) || 0; let h = part.h != null ? part.h : Math.floor(cur / 60), m = part.m != null ? part.m : cur % 60;
  h = Math.max(0, Math.min(24, Math.round(h))); if (!h && !m && work) m = 15; return timeKey(h * 60 + m); };
const HOURS = new Proxy({}, { get: (_, k) => (minsOfT(k) || 0) / 60 });
const TIME_LABEL = new Proxy({}, { get: (_, k) => timeLabel(k) });
const DIFFS = [["easy", "Easy", 0.7], ["medium", "Medium", 1], ["hard", "Hard", 1.5]];
const IMPS = [["low", "Low", 0.6], ["normal", "Normal", 0.8], ["high", "High", 1.3]];
const W0 = { t: "1h", d: "medium", i: "normal" };
const KIND_WORK = 1.5, KIND_OTHER = 0.6;
const isImportant = t => !!t && (t.w || {}).i === "high";
const valOf = (list, k, d) => (list.find(x => x[0] === k) || list.find(x => x[0] === d))[2];
const tFactor = k => { const m = minsOfT(k); return m == null ? 3 : !m ? 1 : timeFactor(m / 60); };
const rawWeightOf = (w, novel, cat) => Math.max(0.25, (tFactor(w.t) * valOf(DIFFS, w.d, "medium") + (novel ? 2 : 0)) * (cat === "work" ? KIND_WORK : KIND_OTHER));
const weightOf = (w, novel, cat) => Math.max(1, Math.round(rawWeightOf(w, novel, cat)));
const KIND_EVENT = 1, EVENT_CATS = ["meeting", "appointment", "social"];
const isEvent = t => !!t && t.kind === "event";
const minOf = s => { const [h, m] = String(s || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const CURVE = [[0, 0], [0.25, 1], [0.5, 1.75], [0.75, 2.4], [1, 3], [1.5, 4.2], [2.5, 6], [4, 10], [8, 18]];
const timeFactor = h => { if (h >= 8) return 18 + (h - 8) * 2.25; for (let i = 1; i < CURVE.length; i++) if (h <= CURVE[i][0]) { const [x0, y0] = CURVE[i - 1], [x1, y1] = CURVE[i]; return y0 + (y1 - y0) * (h - x0) / (x1 - x0); } return 0; };
const expectedH = t => HOURS[(t.w || {}).t] || 0;
const overH = t => Math.max(0, (+t.hrs || 0) - expectedH(t));
const rawOf = t => isEvent(t) ? Math.max(0.25, timeFactor(t.len || 0) * valOf(DIFFS, (t.w || {}).d, "medium") * KIND_EVENT)
  : overH(t) > 0 ? Math.max(0.25, (timeFactor(+t.hrs) * valOf(DIFFS, (t.w || W0).d, "medium") + (t.novel ? 2 : 0)) * (t.cat === "work" ? KIND_WORK : KIND_OTHER))
  : rawWeightOf(t.w || W0, t.novel, t.cat);

/* ---------- hours ---------- */
const WORK_MAX = 10;
const isWork = t => !!t && t.cat === "work";
const hoursIn = list => list.reduce((s, t) => s + (isEvent(t) ? t.len || 0 : Math.max(HOURS[(t.w || {}).t] || 0, +t.hrs || 0)), 0);
const hoursOf = ts => hoursIn(ts.filter(isWork));
/* ---------- deep and busy work ---------- */
const DEEP_TARGET = 4;
const BUSY_RX = /\b(e-?mails?|emailing|inbox|repl(?:y|ies|ying)|respond\w*|calls?|calling|phone|texts?|texting|schedul\w*|forms?|paperwork|submit\w*|pay|paying|payment|bills?|invoices?|print\w*|scan\w*|upload\w*|download\w*|sign|signing|rsvp|regist\w*|organi[sz]\w*|file|filing|format\w*|cite.?check\w*|bluebook\w*|citations?|proofread\w*|skim\w*|admin\w*|errands?|tidy|clean ?up|review (?:my )?notes|book (?:a |the )?(?:flight|hotel|room|appointment|table|tickets?))\b/i;
const DEEP_RX = /\b(writ(?:e|es|ing)|wrote|draft\w*|rewrit\w*|revis(?:e|ing|ion)|outlin\w*|research\w*|analy[sz]\w*|solv\w*|stud(?:y|ying|ies)|read|reads|reading|readings|problem sets?|p-?sets?|memos?|briefs?|briefing|papers?|essays?|exams?|thesis|chapters?|arguments?|code|coding|program(?:ming)?|design(?:ing)?|practice (?:tests?|exams?|problems)|bar prep|lsat)\b/i;
const guessDepth = (text, hours) => hours > 0 && hours < 0.5 ? "busy" : BUSY_RX.test(text || "") ? "busy" : DEEP_RX.test(text || "") ? "deep" : "busy";
const workHoursOf = t => Math.max(HOURS[(t.w || {}).t] || 0, +t.hrs || 0);
const depthOf = t => !isWork(t) ? null : t.depth === "deep" || t.depth === "busy" ? t.depth : guessDepth(t.text, workHoursOf(t));
const READ_RX = /\bread(?:s|ing|ings)?\b/i;
const FUN_RX = /\b(novels?|for fun|leisure|book club|fiction|manga|comics?|magazines?|for pleasure)\b/i;
const CLASS_RX = /\b(casebook|cases|syllabus|assigned|textbook|lecture|class|course|homework|hw|pp?\.\s*\d+|pages?\s*\d+|ch\.?\s*\d+|chapters?\s*\d+)\b/i;
const readingCat = (text, cat) => !READ_RX.test(text || "") ? cat : FUN_RX.test(text) ? null : CLASS_RX.test(text) ? "work" : cat;
const depthHours = (list, depth, doneOnly) => list.filter(t => !isEvent(t) && depthOf(t) === depth && (!doneOnly || t.done)).reduce((s, t) => s + workHoursOf(t), 0);
const fmtH = n => { const w = Math.floor(n), f = n - w; return (w || !f ? String(w) : "") + (f >= 0.7 ? "¾" : f >= 0.45 ? "½" : f >= 0.2 ? "¼" : "") + " h"; };
const SHADES = [2, 4.5, 8, 14];
const shadeOf = t => { const r = rawOf(t); let i = 1; for (const s of SHADES) if (r >= s) i++; return i; };
const clockOf = (m, ap) => { const h = Math.floor(m / 60) % 24, mm = m % 60, h12 = h % 12 || 12; return h12 + (mm ? ":" + String(mm).padStart(2, "0") : "") + (ap ? (h < 12 ? "am" : "pm") : ""); };
const clockRange = (s, e) => { const a = minOf(s), b = minOf(e), same = (a < 720) === (b % 1440 < 720); return clockOf(a, !same) + "–" + clockOf(b, true); };
const ordinal = n => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

/* ---------- levels ---------- */
const LEVELS = [["light", "Light", 1, 15], ["medium", "Medium", 16, 30], ["heavy", "Heavy", 31, 59], ["crushing", "Crushing", 60, Infinity]];
const PHASES = [["challenge", "Challenge"], ["fight", "Fight"], ["release", "Release"]];
const FULL_DAY = 9.5;

/* ---------- pictures ---------- */
const picPhase = (phase, level) => level === "light" ? "challenge" : phase;
const levelsOf = phase => phase === "challenge" ? LEVELS : LEVELS.filter(l => l[0] !== "light");
const shuffled = (list, seed) => { const a = [...list]; let s = 0; for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0; for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) >>> 0; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const TURNS_FROM = "2026-01-05";

function create(ctx) {
  const D = () => ctx.data();

  function eventsOn(date) {
    const l = ((D().wl || {}).acts || {})[date] || [], t0 = today(), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    return l.filter(a => a && EVENT_CATS.includes(a.cat) && minOf(a.end) > minOf(a.start)).map(a => ({ id: "act:" + a.id + "@" + date, text: a.title || "", date, kind: "event", cat: a.cat,
      start: a.start, end: a.end, len: (minOf(a.end) - minOf(a.start)) / 60, w: { d: a.d || "medium" }, novel: false, done: date < t0 || (date === t0 && nowMin >= minOf(a.end)) }));
  }
  const strainOn = date => hoursIn([...Object.values(D().tasks).filter(t => t && !t.gone && t.date === date && t.done), ...eventsOn(date).filter(e => e.done)]) / FULL_DAY;
  function tiredness(date) {
    let run = 0;
    for (let k = 1; k <= 7; k++) { if (strainOn(addDays(date, -k)) >= 0.8) run++; else break; }
    return { run };
  }
  function dayLevel(ts, load, date) {
    if (load <= 0) return { level: null, hrs: 0, whrs: 0, capacity: null, tired: null, strain: null };
    const hrs = hoursIn(ts), whrs = hoursOf(ts);
    let i = hrs > 12 ? 3 : hrs > 10 ? 2 : (hrs >= 5 || load > 15.5) ? 1 : 0, capacity = hrs > 12 ? "hours" : null;
    if (load >= 75) i = 3; else if (load >= 45) i = Math.max(i, 2);
    let tired = null, strain = null;
    if (date) { const t = tiredness(date); if (t.run >= 5) { if (i < 3) { i++; tired = t; } } else if (t.run >= 4) strain = t; }
    return { level: LEVELS[i], hrs, whrs, capacity, tired, strain };
  }

  function dayOf(date, ts) {
    const ev = eventsOn(date), all = [...ts, ...ev], load = all.reduce((s, t) => s + rawOf(t), 0), done = all.filter(t => t.done).reduce((s, t) => s + rawOf(t), 0);
    const phase = load <= 0 ? null : done <= 0 ? "challenge" : done < load ? "fight" : "release";
    return { ts, ev, all, load, done, phase, evHrs: hoursIn(ev), ...dayLevel(all, load, date) };
  }

  function reasonsOf(st) {
    const ts = st.all || st.ts, load = st.load || 1, sum = list => list.reduce((s, t) => s + rawOf(t), 0), out = [];
    if (st.capacity === "hours") out.push({ share: 9, text: fmtH(st.hrs) + " planned", all: `${fmtH(st.hrs)} planned in all: more than a day holds` });
    if (st.strain) out.push({ share: 11, text: "strain · " + ordinal(st.strain.run + 1) + " full day", all: `strain: ${st.strain.run} full days in a row before it (one more, and the next day goes up a level)` });
    if (st.tired) out.push({ share: 10, text: ordinal(st.tired.run + 1) + " full day", all: `one level up: ${st.tired.run} full days in a row before it` });
    const work = ts.filter(isWork), wh = hoursOf(work); if (work.length && wh) out.push({ share: sum(work) / load, text: fmtH(wh) + " work", all: `Work ${fmtH(wh)} (${Math.round(sum(work) / load * 100)}% of the load)` });
    const ev = ts.filter(isEvent), eh = hoursIn(ev); if (ev.length) out.push({ share: sum(ev) / load, text: fmtH(eh) + " calendar", all: `On the calendar ${fmtH(eh)} (${ev.length} ${ev.length === 1 ? "activity" : "activities"}, ${Math.round(sum(ev) / load * 100)}% of the load)` });
    const over = ts.filter(t => !isEvent(t) && overH(t) > 0), oh = over.reduce((s, t) => s + overH(t), 0);
    if (over.length) out.push({ share: over.reduce((s, t) => s + rawOf(t) - rawWeightOf(t.w || W0, t.novel, t.cat), 0) / load, text: "+" + fmtH(oh) + " over", all: `${fmtH(oh)} more than planned (the hours you put in: ${over.map(t => t.text).join(", ")})` });
    const nt = ts.filter(t => !isEvent(t)).length; if (nt >= 6) out.push({ share: Math.min(1, (nt - 5) / 10), text: nt + " tasks", all: nt + " tasks" });
    const by = (f, name, part) => { const l = ts.filter(f); if (l.length) out.push({ share: l.reduce((s, t) => s + rawOf(t) * part(t), 0) / load, text: l.length + " " + name, all: l.length + " " + name }); };
    by(t => (t.w || {}).d === "hard", "hard", () => 1 / 3);
    by(t => t.novel, "new", t => { const w = t.w || {}; return 2 / (tFactor(w.t) * valOf(DIFFS, w.d, "medium") + 2); });
    const big = ts.filter(t => !isEvent(t) && ["half", "workday"].includes((t.w || {}).t)).sort((a, b) => rawOf(b) - rawOf(a))[0];
    if (big && rawOf(big) / load >= 0.4) { const nm = (t => t.w.t === "workday" ? "a full workday" : "a half day")(big); out.push({ share: rawOf(big) / load, text: nm, all: `${nm} (${big.text})` }); }
    const strong = out.filter(r => r.share >= 0.25).sort((a, b) => b.share - a.share);
    return { short: st.level && (st.level[0] !== "light" || st.strain) ? strong.slice(0, 2).map(r => r.text) : [], all: out.sort((a, b) => b.share - a.share).map(r => r.all) };
  }

  function breakdownOf(st) {
    if (!st.level) return null;
    const heavy = [...(st.all || st.ts)].sort((a, b) => rawOf(b) - rawOf(a)).slice(0, 3).map(t => t.text).filter(Boolean);
    return { title: `${st.level[1]} · ${fmtH(st.hrs)} planned`, lines: reasonsOf(st).all, heaviest: heavy, done: st.load ? Math.round(st.done / st.load * 100) : 0 };
  }

  function picsFor(phase, level) {
    const sets = ctx.sets(phase) || {}, i = LEVELS.findIndex(l => l[0] === level);
    for (let d = 0; d < LEVELS.length; d++) for (const j of [i + d, i - d]) { const l = LEVELS[j]; if (!l || (phase !== "challenge" && l[0] === "light")) continue; const p = (sets[l[0]] || []).filter(Boolean); if (p.length) return p; }
    return [];
  }
  const keptPic = (date, phase) => ((D().days[date] || {}).pics || {})[phase] || null;
  const endPic = date => { const k = (D().days[date] || {}).pics || {}; return k.release || k.fight || k.challenge || null; };
  const memo = { ver: null, byDate: new Map(), key: new Map(), list: new Map() };
  function folderOf(d, t0) {
    if (memo.ver !== ctx.ver()) { memo.ver = ctx.ver(); memo.byDate = new Map(); memo.key = new Map(); memo.list = new Map();
      for (const t of Object.values(D().tasks)) if (t && !t.gone) { const l = memo.byDate.get(t.date); if (l) l.push(t); else memo.byDate.set(t.date, [t]); } }
    if (memo.key.has(d)) return memo.key.get(d);
    const ts = [...(memo.byDate.get(d) || []), ...eventsOn(d)], load = ts.reduce((s, t) => s + rawOf(t), 0), done = ts.filter(t => t.done).reduce((s, t) => s + rawOf(t), 0);
    let k = null;
    if (load > 0) { const lv = dayLevel(ts, load, null).level[0], ph = picPhase(d > t0 ? "challenge" : done <= 0 ? "challenge" : done < load ? "fight" : "release", lv);
      const lk = ph + "|" + lv; if (!memo.list.has(lk)) memo.list.set(lk, picsFor(ph, lv).join(",")); k = ph + "|" + memo.list.get(lk); }
    memo.key.set(d, k); return k;
  }
  function turnOf(date, phase, list, order) {
    let i = -1, from = null;
    for (const d of Object.keys(D().days).filter(d => d < date).sort().reverse().slice(0, 400)) { const k = keptPic(d, phase); if (k && order.includes(k)) { i = order.indexOf(k); from = d; break; } }
    const t0 = today(), want = phase + "|" + list.join(",");
    for (let d = from ? addDays(from, 1) : TURNS_FROM, n = 0; d < date && n < 3000; d = addDays(d, 1), n++) { if (!keptPic(d, phase) && folderOf(d, t0) === want) i++; }
    return (i + 1) % order.length;
  }
  function picOf(date, phase, list) {
    if (!list.length) return null;
    const kept = keptPic(date, phase); if (kept && list.includes(kept)) return kept;
    const order = shuffled(list, list.join(",")), idx = turnOf(date, phase, list, order);
    let pic = order[idx];
    if (order.length > 1 && pic === endPic(addDays(date, -1))) pic = order[(idx + 1) % order.length];
    return pic;
  }
  return { dayLevel, dayOf, eventsOn, tiredness, reasonsOf, breakdownOf, picsFor, keptPic, endPic, picOf };
}

window.TaskCore = { create, today, parse, addDays, dayNo, repFalls, REPEATS, lastDayOf, TIMES, HOURS, TIME_LABEL, minsOfT, timeKey, timeLabel, timePick, tFactor, H_CHIPS, M_CHIPS, DIFFS, IMPS, W0, KIND_WORK, KIND_OTHER, valOf, rawWeightOf, weightOf, rawOf,
  WORK_MAX, isWork, DEEP_TARGET, guessDepth, depthOf, readingCat, depthHours, isImportant, isEvent, EVENT_CATS, KIND_EVENT, timeFactor, minOf, clockRange, shadeOf, SHADES, expectedH, overH, hoursIn, hoursOf, fmtH, ordinal, LEVELS, PHASES, FULL_DAY, picPhase, levelsOf, shuffled, sameList };
})();
