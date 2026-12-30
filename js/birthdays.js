import { state, save, uid, MONTHS } from "./store.js";
import { h, icon, modal, confirmBox, field, select } from "./ui.js";

const list = () => (state.data.birthdays ||= []);
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const label = b => b.self ? "Your birthday" : `${b.name}'s birthday`;

export function birthdaysOn(date) {
  const [y, m, d] = date.split("-").map(Number);
  return list().filter(b => b.month === m && (b.day === d || (b.month === 2 && b.day === 29 && d === 28 && !leap(y))))
    .map(b => ({ b, text: label(b) + (b.year && y > b.year ? ` (${b.self ? "you turn" : "turns"} ${y - b.year})` : "") }));
}

const fmt = b => `${MONTHS[b.month - 1]} ${b.day}${b.year ? ", " + b.year : ""}`;

export function openBirthdays(onChange) {
  const sorted = [...list()].sort((a, b) => a.month - b.month || a.day - b.day || (a.self ? -1 : 1));
  const body = h("div.form",
    sorted.length ? h("div.bday-list", sorted.map(b => h("div.bday-row",
      icon("cake"), h("span.bday-name", {}, b.self ? "You" : b.name), h("span.muted", {}, fmt(b)),
      h("button.icon-btn", { title: "Edit", "aria-label": "Edit " + label(b), onclick: () => { dlg.close(); editBirthday(b, onChange); } }, icon("pencil")),
      h("button.icon-btn", { title: "Delete", "aria-label": "Delete " + label(b), onclick: async () => {
        dlg.close();
        if (await confirmBox("Delete birthday", `Delete ${label(b).toLowerCase().startsWith("your") ? "your birthday" : label(b)}?`)) { state.data.birthdays = list().filter(x => x !== b); save(); onChange(); }
        openBirthdays(onChange);
      } }, icon("trash")))))
      : h("p.muted", {}, "No birthdays yet. They show on the calendar every year."));
  const dlg = modal({ title: "Birthdays", body, buttons: [
    { label: "Add birthday", left: true, onClick: () => { setTimeout(() => editBirthday(null, onChange), 0); } },
    { label: "Done", primary: true },
  ] });
}

export function editBirthday(b, onChange) {
  const name = h("input", { value: b && !b.self ? b.name : "", placeholder: "Mom, Alex…" });
  const self = h("input", { type: "checkbox", checked: !!(b && b.self) });
  const month = select(MONTHS.map((m, i) => [String(i + 1), m]), String(b ? b.month : new Date().getMonth() + 1));
  const dayIn = h("input", { type: "number", min: 1, max: 31, value: b ? b.day : "", placeholder: "17" });
  const year = h("input", { type: "number", min: 1900, max: new Date().getFullYear(), value: (b && b.year) || "", placeholder: "Optional" });
  const nameF = field("Name", name);
  const sync = () => nameF.style.display = self.checked ? "none" : "";
  self.addEventListener("change", sync); sync();
  const msg = h("div.field-error");
  modal({ title: b ? "Edit birthday" : "Add birthday", body: h("div.form",
    h("label.check", {}, self, h("span", {}, "This is my own birthday")), nameF,
    h("div.row3", field("Month", month), field("Day", dayIn), field("Year born", year, "Add it to see the age.")), msg), buttons: [
    { label: "Cancel", onClick: () => openBirthdays(onChange) },
    { label: "Save", primary: true, onClick: () => {
      const m = Number(month.value), d = Number(dayIn.value), y = year.value === "" ? null : Number(year.value);
      if (!self.checked && !name.value.trim()) { msg.textContent = "Whose birthday is it?"; name.focus(); return false; }
      if (!d || d < 1 || d > new Date(2024, m, 0).getDate()) { msg.textContent = `Enter a day from 1 to ${new Date(2024, m, 0).getDate()}.`; dayIn.focus(); return false; }
      if (y != null && (y < 1900 || y > new Date().getFullYear())) { msg.textContent = "Check the year (or leave it empty)."; return false; }
      const vals = { name: self.checked ? "You" : name.value.trim(), month: m, day: d, year: y, self: self.checked || undefined };
      if (vals.self) for (const x of list()) if (x !== b) delete x.self; // only one "you"
      if (b) Object.assign(b, vals); else list().push({ id: uid(), ...vals });
      save(); onChange(); setTimeout(() => openBirthdays(onChange), 0);
    } }] });
}
