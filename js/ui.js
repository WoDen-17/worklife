
export function h(tag, attrs = {}, ...kids) {
  if (attrs == null || attrs instanceof Node || Array.isArray(attrs) || typeof attrs !== "object") { if (attrs != null && attrs !== false) kids.unshift(attrs); attrs = {}; }
  const m = /^([a-z0-9]+)?((?:\.[\w-]+)*)$/i.exec(tag);
  const el = document.createElement((m && m[1]) || "div");
  if (m && m[2]) el.className = m[2].slice(1).replace(/\./g, " ");
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className += (el.className ? " " : "") + v;
    else if (k === "style" && typeof v === "object") { for (const [sk, sv] of Object.entries(v)) sk.startsWith("--") ? el.style.setProperty(sk, sv) : (el.style[sk] = sv); }
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export const icon = name => h("i.ti.ti-" + name, { "aria-hidden": "true" });
export const clear = el => { while (el.firstChild) el.firstChild.remove(); return el; };

export function modal({ title, body, buttons = [], wide = false, onClose }) {
  const close = () => { back.remove(); document.removeEventListener("keydown", onKey); onClose && onClose(); };
  const onKey = e => {
    if (e.key === "Escape") close();
    if (e.key === "Enter" && !e.shiftKey && e.target.tagName !== "TEXTAREA") {
      const prim = buttons.find(b => b.primary);
      if (prim) { e.preventDefault(); run(prim); }
    }
  };
  const run = async b => { const r = b.onClick ? await b.onClick() : undefined; if (r !== false) close(); };
  const box = h("div.modal" + (wide ? ".wide" : ""),
    h("div.modal-head", h("h2", {}, title), h("button.icon-btn", { "aria-label": "Close", onclick: close }, icon("x"))),
    h("div.modal-body", body),
    buttons.length ? h("div.modal-foot", buttons.map(b =>
      h("button" + (b.primary ? ".primary" : "") + (b.danger ? ".danger" : "") + (b.left ? ".left" : ""), { onclick: () => run(b) }, b.label))) : null);
  const back = h("div.modal-back", { onmousedown: e => { if (e.target === back) close(); } }, box);
  document.body.append(back);
  document.addEventListener("keydown", onKey);
  setTimeout(() => { const f = box.querySelector("input:not([type=checkbox]),textarea,select"); f && f.focus(); }, 0);
  return { close, box };
}

export function confirmBox(title, text, okLabel = "Delete") {
  return new Promise(res => {
    modal({ title, body: h("p", {}, text), buttons: [
      { label: "Cancel", onClick: () => res(false) },
      { label: okLabel, danger: true, primary: true, onClick: () => res(true) },
    ], onClose: () => res(false) });
  });
}

export function toast(text, kind = "") {
  const t = h("div.toast" + (kind ? "." + kind : ""), {}, text);
  document.body.append(t);
  setTimeout(() => t.classList.add("out"), 2600);
  setTimeout(() => t.remove(), 3000);
}

export const field = (label, input, hint) => h("label.field", {}, h("span.field-label", {}, label), input, hint ? h("span.field-hint", {}, hint) : null);
export const err = el => h("div.field-error", {}, el);

export function select(options, value, attrs = {}) {
  return h("select", attrs, options.map(([v, l]) => h("option", { value: v, selected: String(v) === String(value) }, l)));
}
