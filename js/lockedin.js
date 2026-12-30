import { state, save, day, uid, CATEGORIES, todayYmd, addDays, weekday, niceDate, DOW, mondayOf } from "./store.js";
import { h, icon, modal, toast, select, field, err } from "./ui.js";
import { workoutForDate } from "./workouts.js";
import { activitiesOn } from "./calendar.js";
import { openWeight, goalTask } from "./tasks.js";

const LI = () => state.data.settings.lockedIn || null;
export const lockedInOn = () => { const c = LI(); return !!(c && c.goals && c.goals.length); };

export const goalsFor = date => LI().goals.filter(g => (!g.from || date >= g.from) && (!g.days || !g.days.length || g.days.includes(weekday(date))));
const ticked = (g, date) => !!(((state.data.days[date] || {}).lockin) || {})[g.id];

export function status(g, date) {
  if (g.kind === "workout") {
    const w = workoutForDate(date);
    if (!w) return { met: true, auto: true, note: "Rest day" };
    return { met: !!w.done, auto: true, note: w.done ? "Logged" : "Log the workout" };
  }
  if (g.kind === "hours") {
    const cat = g.category || "work";
    const mins = activitiesOn(date).filter(o => o.a.category === cat).reduce((s, o) => s + Math.max(0, o.e - o.s), 0);
    return { met: ticked(g, date), note: mins ? `${Math.round(mins / 6) / 10}h on calendar` : "" };
  }
  return { met: ticked(g, date) };
}
export function outcomeOf(met, total, coreMissed) {
  if (!total) return null;
  if (met === total) return "locked";
  return !coreMissed && met * 5 >= total * 4 ? "held" : "slipped";
}
export function dayResult(date) {
  const gs = goalsFor(date), st = gs.map(g => status(g, date)), met = st.filter(s => s.met).length;
  const coreMissed = gs.some((g, i) => g.core && !st[i].met), outcome = outcomeOf(met, gs.length, coreMissed);
  return { total: gs.length, met, coreMissed, outcome, locked: outcome === "locked" };
}
export const OUTCOME_NAME = { locked: "Locked In", held: "Held", slipped: "Slipped" };

export function streakOf(days) {
  const map = new Map(), slips = new Map(); let lv = 0, best = 0, run = null, prevSlip = false;
  for (const { date, outcome, final } of days) {
    if (!outcome) { map.set(date, { lv, outcome: null }); continue; }
    if (outcome !== "slipped") { if (lv === 0) run = date; lv++; prevSlip = false; map.set(date, { lv, outcome }); best = Math.max(best, lv); continue; }
    if (!final) { map.set(date, { lv, outcome, pending: true }); continue; }
    const wk = mondayOf(date), n = (slips.get(wk) || 0) + 1; slips.set(wk, n);
    if (lv > 0 && n === 1 && !prevSlip) map.set(date, { lv, outcome, forgiven: true });
    else { lv = 0; run = null; map.set(date, { lv, outcome }); }
    prevSlip = true;
  }
  return { map, best, now: lv, run };
}

let cache = null;
export const resetLockedIn = () => { cache = null; };
export const refreshLockedIn = () => { cache = null; if (lockedInOn()) levels(); };
const reviewed = date => !!(state.data.days[date] || {}).reviewed;
function levels() {
  if (cache) return cache;
  const today = todayYmd(), list = [];
  if (lockedInOn()) {
    const since = LI().since || today;
    for (let d = since, n = 0; d <= today && n < 4000; d = addDays(d, 1), n++) {
      const r = dayResult(d);
      list.push({ date: d, outcome: r.outcome, final: d < today || reviewed(d), met: r.met, total: r.total });
    }
  }
  cache = streakOf(list);
  keepScores(list);
  return cache;
}
function keepScores(list) {
  let changed = false;
  for (const x of list) {
    const rec = state.data.days[x.date], old = rec && rec.lockinScore;
    if (!x.outcome) { if (old) { delete rec.lockinScore; changed = true; } continue; }
    const want = { outcome: x.outcome, score: [x.met, x.total], final: !!x.final };
    if (!old || old.outcome !== want.outcome || old.score?.[0] !== x.met || old.score?.[1] !== x.total || !!old.final !== want.final) { day(x.date).lockinScore = want; changed = true; }
  }
  if (changed) save();
}
export const levelOn = date => levels().map.get(date) || { lv: 0, outcome: null };
export const tierOf = lv => lv <= 0 ? 0 : lv < 3 ? 1 : lv < 7 ? 2 : lv < 14 ? 3 : lv < 30 ? 4 : 5;
export function frameClass(date) {
  if (!lockedInOn()) return "";
  const l = levelOn(date);
  return l.outcome === "locked" ? ".li.li-t" + tierOf(l.lv) : "";
}
const canTick = date => lockedInOn() && date >= (LI().since || todayYmd());

/* ---------- the day's goals (week view), and its label ---------- */
const days = n => `${n} day${n === 1 ? "" : "s"}`;
export function lockPill(date) {
  if (!canTick(date)) return null;
  const r = dayResult(date); if (!r.total) return null;
  const score = `${r.met}/${r.total}`;
  if (date > todayYmd()) return h("span.li-pill", { title: `${r.met} of ${r.total} goals done so far` }, score);
  const l = levelOn(date), o = r.outcome;
  const why = o === "locked" ? `Every goal done. Streak: ${days(l.lv)}.`
    : o === "held" ? `At least 80% done, core goals included: the streak keeps going (${days(l.lv)}).`
    : l.pending ? `Below 80%${r.coreMissed ? ", or a core goal missed" : ""}. Not final until the day is over or reviewed.`
    : l.forgiven ? "Forgiven: your one Slipped day this week. The streak keeps going."
    : `Below 80%${r.coreMissed ? ", or a core goal missed" : ""}.`;
  return h("span.li-pill.li-" + o + (o === "locked" ? ".locked.li-t" + tierOf(l.lv) : ""), { title: `${OUTCOME_NAME[o]} · ${r.met} of ${r.total} goals. ${why}` },
    o === "locked" ? icon("flame") : null, `${OUTCOME_NAME[o]} · ${score}`);
}
export function lockMini(date) {
  if (!lockedInOn()) return null;
  const l = levelOn(date);
  return l.outcome === "locked" ? h("span.li-mini", { title: `Locked In: streak of ${l.lv}` }, icon("flame"), l.lv) : null;
}

export function goalLines(date, rerender) {
  if (!canTick(date)) return [];
  return goalsFor(date).filter(g => g.kind !== "workout").map(g => {
    const st = status(g, date), cb = h("input.li-check", { type: "checkbox", "aria-label": g.name });
    cb.checked = st.met;
    cb.addEventListener("change", () => {
      const was = dayResult(date).outcome, lk = (day(date).lockin ||= {});
      if (cb.checked) lk[g.id] = true; else delete lk[g.id];
      save(); resetLockedIn();
      const now = dayResult(date).outcome;
      if (date <= todayYmd() && now !== was && (now === "locked" || (now === "held" && was === "slipped"))) celebrate(date, now); else checkRewards();
      rerender();
    });
    const ln = h("label.tray-line.li-line" + (st.met ? ".met" : ""), { title: "Locked In goal" + (st.note ? " · " + st.note : "") + " · right-click for its weight",
      oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); const t = goalTask(g.id, date); if (t) openWeight(ln, t); } },
      cb, h("span.tray-name", {}, g.name), st.note ? h("span.li-line-note", {}, st.note) : null);
    return ln;
  });
}

function celebrate(date, outcome) {
  resetLockedIn();
  const l = levelOn(date);
  if (!checkRewards()) toast(outcome === "locked" ? `Locked In! Streak: ${days(l.lv)}` : `Held: the streak keeps going (${days(l.lv)})`);
}
function checkRewards() {
  const c = LI(); if (!c || !(c.rewards || []).length) return false;
  resetLockedIn(); const L = levels(); if (!L.run) return false;
  c.earned ||= [];
  const fresh = c.rewards.filter(r => r.days > 0 && L.now >= r.days && !c.earned.includes(r.id + "@" + L.run)).sort((a, b) => b.days - a.days);
  if (!fresh.length) return false;
  fresh.forEach(r => c.earned.push(r.id + "@" + L.run)); save();
  const r = fresh[0];
  modal({ title: "Reward earned", body: h("div.li-reward-won", {}, icon("trophy"), h("div", {},
      h("strong", {}, `${r.days}-day streak`), h("p", {}, "Your reward: ", h("strong", {}, r.text || "something you enjoy")),
      fresh.length > 1 ? h("p.muted", {}, `Also earned: ${fresh.slice(1).map(x => x.text).join(", ")}`) : null)),
    buttons: [{ label: "Enjoy it", primary: true }] });
  return true;
}

/* ---------- setting it up: goals, rewards, where streaks start ---------- */
const PRESET = () => [
  { name: "Workout done", kind: "workout" }, { name: "Diet followed", kind: "check" }, { name: "Socialized", kind: "check" },
  { name: "Called parents", kind: "check" }, { name: "Bed on time", kind: "check" },
  { name: "Worked 6 hours", kind: "hours", hours: 6, category: "work", days: [1, 2, 3, 4, 5] },
].map(g => ({ id: uid(), days: [], ...g }));

export function lockedInButton(rerender) {
  const on = lockedInOn(), L = on ? levels() : null, t = on ? tierOf(L.now) : 0;
  return h("button.li-btn" + (t ? ".li-t" + t : ""), { title: on ? `Locked In: your streak is ${L.now} (best ${L.best}). Click to change goals and rewards.` : "Locked In: set daily goals and build a streak",
    onclick: () => openSetup(rerender) }, icon("flame"), on ? ` ${L.now}` : " Locked In");
}

export function openSetup(rerender) {
  const cur = LI();
  const goals = cur && cur.goals.length ? cur.goals.map(g => ({ ...g, days: [...(g.days || [])] })) : PRESET();
  const rewards = cur ? (cur.rewards || []).map(r => ({ ...r })) : [];
  const since = h("input", { type: "date", value: (cur && cur.since) || todayYmd() });
  const msg = err("");
  const gBox = h("div.li-rows"), rBox = h("div.li-rows");
  const drawGoals = () => gBox.replaceChildren(...goals.map(g => {
    const name = h("input", { value: g.name || "", placeholder: "Bed by 11pm", "aria-label": "Goal" });
    name.addEventListener("input", () => g.name = name.value);
    const kind = select([["check", "I tick it"], ["workout", "Workout logged"], ["hours", "Hours (I tick it)"]], g.kind || "check", { "aria-label": "How it's checked" });
    kind.addEventListener("change", () => { g.kind = kind.value; if (g.kind === "hours") { g.hours ||= 6; g.category ||= "work"; } drawGoals(); });
    const hours = g.kind === "hours" ? [
      h("input.li-num", { type: "number", min: 0.5, step: 0.5, value: g.hours, "aria-label": "Hours", oninput: e => g.hours = Number(e.target.value) }),
      h("span.muted", {}, "h of"),
      select(Object.entries(CATEGORIES).map(([k, c]) => [k, c.label]), g.category || "work", { "aria-label": "Activity", onchange: e => g.category = e.target.value })] : [];
    const days = h("div.li-days", DOW.map((d, i) => h("button.small" + (!g.days.length || g.days.includes(i) ? ".on" : ""), { title: "Count this goal on " + d,
      onclick: () => { const all = g.days.length ? g.days : [0, 1, 2, 3, 4, 5, 6]; g.days = all.includes(i) ? all.filter(x => x !== i) : [...all, i].sort(); if (g.days.length === 7) g.days = []; drawGoals(); } }, d[0])));
    const since = g.from ? h("span.li-from", { title: "Added then: earlier days don't need it" }, "from " + niceDate(g.from)) : null;
    const core = h("button.small.li-core" + (g.core ? ".on" : ""), { type: "button", "aria-pressed": String(!!g.core),
      title: g.core ? "Core goal: a day missing it can't be Held. Click to make it an ordinary goal." : "Make it a core goal: a day missing it can't be Held",
      onclick: () => { if (g.core) delete g.core; else g.core = true; drawGoals(); } }, "Core");
    return h("div.li-row", {}, name, kind, ...hours, days, core, since,
      h("button.icon-btn", { "aria-label": "Remove goal", title: "Remove", onclick: () => { goals.splice(goals.indexOf(g), 1); drawGoals(); } }, icon("x")));
  }));
  const drawRewards = () => rBox.replaceChildren(...rewards.map(r => {
    const days = h("input.li-num", { type: "number", min: 1, step: 1, value: r.days, "aria-label": "Streak length", oninput: e => r.days = Math.round(Number(e.target.value)) });
    const text = h("input", { value: r.text || "", placeholder: "Movie night", "aria-label": "Reward", oninput: e => r.text = e.target.value });
    return h("div.li-row", {}, days, h("span.muted", {}, "days:"), text,
      h("button.icon-btn", { "aria-label": "Remove reward", title: "Remove", onclick: () => { rewards.splice(rewards.indexOf(r), 1); drawRewards(); } }, icon("x")));
  }));
  drawGoals(); drawRewards();
  const L = lockedInOn() ? levels() : null;
  const next = L && rewards.filter(r => r.days > L.now).sort((a, b) => a.days - b.days)[0];
  const stats = L ? h("div.li-stats", {},
    h("div", {}, h("span.muted", {}, "Streak"), h("strong", {}, L.now)),
    h("div", {}, h("span.muted", {}, "Best"), h("strong", {}, L.best)),
    h("div", {}, h("span.muted", {}, "Next reward"), h("strong", {}, next ? `${next.text || "Reward"} in ${next.days - L.now} day${next.days - L.now === 1 ? "" : "s"}` : rewards.length ? "All earned" : "None set"))) : null;
  modal({ title: "Locked In", wide: true, body: h("div.li-setup", {}, stats,
      h("p.muted", {}, "Tick off these goals in each day's list, under the workout (the workout goal is met when you log the workout). Every goal done: the day is Locked In and gets a gold frame that grows with your streak. At least 80% done with every Core goal done: Held. Less: Slipped. Locked In and Held days keep the streak going; one Slipped day a week is forgiven, but a second one that week, or two in a row, ends it."),
      h("h3", {}, "Daily goals"), gBox,
      h("button.small", { onclick: () => { goals.push({ id: uid(), name: "", kind: "check", days: [] }); drawGoals(); gBox.lastChild?.querySelector("input")?.focus(); } }, icon("plus"), " Add goal"),
      h("h3", {}, "Streak rewards"), rBox,
      h("button.small", { onclick: () => { rewards.push({ id: uid(), days: rewards.length ? Math.max(...rewards.map(r => r.days || 0)) * 2 || 7 : 7, text: "" }); drawRewards(); } }, icon("plus"), " Add reward"),
      field("Count streaks from", since, "Days before this don't count."), msg),
    buttons: [
      ...(cur ? [{ label: "Turn off", left: true, danger: true, onClick: () => { delete state.data.settings.lockedIn; save(); resetLockedIn(); rerender(); } }] : []),
      { label: "Cancel" },
      { label: cur ? "Save" : "Start", primary: true, onClick: () => {
        const had = new Set(cur ? cur.goals.map(g => g.id) : []);
        const keep = goals.map(g => ({ ...g, name: (g.name || "").trim(), ...(cur && !had.has(g.id) && !g.from ? { from: todayYmd() } : {}) })).filter(g => g.name);
        if (!keep.length) { msg.textContent = "Add at least one goal."; return false; }
        if (keep.some(g => g.kind === "hours" && !(g.hours > 0))) { msg.textContent = "Give each hours goal a number of hours."; return false; }
        state.data.settings.lockedIn = { goals: keep, rewards: rewards.filter(r => r.days > 0).map(r => ({ ...r, text: (r.text || "").trim() })).sort((a, b) => a.days - b.days),
          since: since.value || todayYmd(), earned: (cur && cur.earned) || [] };
        save(); resetLockedIn(); rerender();
      } }] });
}
