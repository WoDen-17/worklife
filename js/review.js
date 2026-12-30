import { state, save, day, uid, todayYmd, addDays, niceDate } from "./store.js";
import { h, icon, modal } from "./ui.js";
import { workoutForDate, openWorkoutLog } from "./workouts.js";
import { goalLines, lockedInOn, dayResult, OUTCOME_NAME, refreshLockedIn } from "./lockedin.js";
import { gotoDate } from "./calendar.js";
import { todosOn, addTodo, setDone, removeTodo, moveTodo as moveTask, weightChip, openWeight, shadeOf, kindClass, suggestList, hoursBox, ongTag, ongoingLine } from "./tasks.js";

export const reviewDay = () => new Date().getHours() < 4 ? addDays(todayYmd(), -1) : todayYmd();
const todosOf = date => todosOn(date);

const moveTodo = (td, list, from, to) => moveTask(td, to);

export function openReview(date, onDone) {
  date ||= reviewDay();
  const next = addDays(date, 1), body = h("div.review");
  const add = h("input.add-ev.add-todo", { placeholder: "+ Add a to-do for tomorrow", "aria-label": "Add a to-do for tomorrow", list: suggestList(), autocomplete: "off" });
  add.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    e.preventDefault(); e.stopPropagation(); // Enter adds the to-do; it doesn't close the window
    const text = add.value.trim(); if (!text) return;
    addTodo(next, text);
    add.value = ""; draw(); add.focus();
  });
  const row = (td, list, d, today) => {
    const cb = h("input.todo-check", { type: "checkbox", "aria-label": td.text }); cb.checked = !!td.done;
    cb.addEventListener("change", () => { setDone(td, cb.checked); draw(); });
    const row = h("div.todo.ld-" + shadeOf(td) + kindClass(td) + (td.done ? ".done" : ""), { "data-w": td.weight, title: "Right-click for its weight", oncontextmenu: e => { e.preventDefault(); openWeight(row, td); } }, cb, h("span.todo-text", {}, td.text), ongTag(td), hoursBox(td, draw),
      today && !td.done ? h("button.small.rv-move", { title: "Move it to tomorrow", onclick: () => { moveTodo(td, list, d, next); draw(); } }, "Tomorrow ", icon("arrow-right")) : null,
      h("button.x", { "aria-label": "Remove to-do", title: "Remove", onclick: () => { removeTodo(td); draw(); } }, icon("x")));
    return row;
  };
  const draw = () => {
    const today = todosOf(date), open = today.filter(t => !t.done), w = workoutForDate(date);
    const goals = lockedInOn() ? goalLines(date, draw) : [];
    const r = lockedInOn() ? dayResult(date) : null;
    const left = h("section.rv-col",
      h("h3", {}, "Today", h("span.muted", {}, " · " + niceDate(date))),
      w || goals.length ? h("div.rv-block",
        r && r.total ? h("div.rv-sub", {}, r.locked ? [icon("flame"), ` Locked In · ${r.met}/${r.total}`] : `Locked In goals · ${OUTCOME_NAME[r.outcome]} · ${r.met}/${r.total}`) : null,
        h("div.ev-tray.rv-goals", w ? h("div.tray-line.workout" + (w.done ? ".done" : ""), {}, icon(w.done ? "square-check" : "square"), h("span.tray-name", {}, "Workout: " + w.name),
          w.done ? null : h("button.small", { onclick: () => { m.close(); openWorkoutLog(date); } }, "Log it")) : null, goals)) : null,
      h("div.rv-sub", {}, "To-dos"),
      today.length ? h("div.todos", today.map(td => row(td, today, date, true))) : h("p.muted", {}, "No to-dos today."),
      open.length > 1 ? h("button.small.rv-all", { onclick: () => { for (const td of [...open]) moveTodo(td, today, date, next); draw(); } }, `Move all ${open.length} unfinished to tomorrow `, icon("arrow-right")) : null);
    const tmr = todosOf(next), tw = workoutForDate(next), evs = (state.data.days[next] && state.data.days[next].events) || [];
    const right = h("section.rv-col",
      h("h3", {}, "Tomorrow", h("span.muted", {}, " · " + niceDate(next))),
      tw || evs.length ? h("div.rv-block.rv-ahead", tw ? h("div", {}, icon("barbell"), " Workout: " + tw.name) : null, evs.map(ev => h("div", {}, icon("calendar-event"), " " + ev.text))) : null,
      h("div.rv-sub", {}, "To-dos"),
      ongoingLine(next, draw, "tomorrow"),
      tmr.length ? h("div.todos", tmr.map(td => row(td, tmr, next, false))) : h("p.muted", {}, "Nothing planned yet."),
      add);
    body.replaceChildren(left, right);
  };
  draw();
  const m = modal({ title: "Review your day", wide: true, body, buttons: [
    { label: "Open the calendar", left: true, onClick: () => { gotoDate(date); window.__show && window.__show("calendar"); } },
    { label: "Done", primary: true, onClick: () => { if (lockedInOn()) { day(date).reviewed = true; save(); refreshLockedIn(); } } }], onClose: () => onDone && onDone() });
  setTimeout(() => add.focus(), 50);
  return m;
}
