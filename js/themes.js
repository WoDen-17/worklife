import { state, save, CATEGORIES } from "./store.js";
import { h, icon, modal } from "./ui.js";

const K = ["bg", "panel", "panel2", "ink", "ink2", "ink3", "line", "line2", "accent", "accentHover", "accentBg", "onAccent", "today", "todayCol", "num", "grid", "grid2", "note"];
const t = (name, v, dark = false) => ({ name, dark, v: Object.fromEntries(K.map((k, i) => [k, v[i]])) });

export const THEMES = {
  classic:  t("Classic",  ["#fbf8f3", "#ffffff", "#f5f1ea", "#2c2c2a", "#5f5e5a", "#888780", "#e6e1d8", "#d3d1c7", "#534AB7", "#3C3489", "#EEEDFE", "#ffffff", "#FBEAF0", "#fdf6f9", "#993556", "#d3d1c7", "#f1efe8", "#fffdf8"]),
  ocean:    t("Ocean",    ["#eef6fb", "#ffffff", "#e3f0f7", "#14303f", "#3f5f70", "#6b8797", "#d5e6ef", "#b9d3e1", "#0F6E8C", "#0a5068", "#d8eef6", "#ffffff", "#d8f0f7", "#eef9fc", "#0F6E8C", "#b9d3e1", "#e6f0f5", "#f7fbfd"]),
  sunset:   t("Sunset",   ["#fff4ec", "#fffaf6", "#fde9dc", "#3a1f14", "#6e4636", "#9a7565", "#f3dccd", "#e8c4ad", "#C2410C", "#9a3412", "#ffe4d2", "#ffffff", "#ffe2cc", "#fff3ea", "#C2410C", "#e8c4ad", "#f8e8dc", "#fffaf5"]),
  forest:   t("Forest",   ["#f3f6ee", "#ffffff", "#e8eedf", "#1f2a17", "#4b5940", "#77806b", "#dde5d2", "#c3d1b2", "#3B6D11", "#27500A", "#e3eed2", "#ffffff", "#e3eed2", "#f3f8ec", "#3B6D11", "#c3d1b2", "#edf2e6", "#fbfcf8"]),
  candy:    t("Candy",    ["#fdf7fb", "#ffffff", "#f9eaf3", "#3b2440", "#6e5373", "#a08aa5", "#f1dfee", "#e6c8e0", "#D4537E", "#b03d64", "#fde4ef", "#ffffff", "#fde4ef", "#fff3f8", "#D4537E", "#e6c8e0", "#f8eef5", "#fffbfd"]),
  lavender: t("Lavender", ["#f6f3fc", "#ffffff", "#ece6f8", "#2e2540", "#5c4f75", "#8f84a6", "#e3dcf2", "#cfc3e8", "#7B5CC4", "#5f43a3", "#ece4fb", "#ffffff", "#ece4fb", "#f7f3fe", "#7B5CC4", "#cfc3e8", "#f0ecf8", "#fcfbff"]),
  citrus:   t("Citrus",   ["#fbfbec", "#ffffff", "#f4f4d8", "#2b2a12", "#5a5830", "#8a8862", "#ebebc8", "#dcdca8", "#E07B00", "#b86300", "#fff0d6", "#ffffff", "#f3f9c9", "#fafde6", "#6b8e00", "#dcdca8", "#f3f3dc", "#fffff6"]),
  royal:    t("Navy, red and gold", ["#f5f3ec", "#ffffff", "#ece8da", "#14213d", "#3a4664", "#75809a", "#e2dccb", "#cfc6ab", "#1B2A52", "#0f1a38", "#e3e7f2", "#ffffff", "#f6e9c2", "#fbf5e2", "#8B1E2B", "#cfc6ab", "#efeadb", "#fffdf6"]),
  contrast: t("High contrast", ["#ffffff", "#ffffff", "#f0f0f0", "#000000", "#1a1a1a", "#3d3d3d", "#767676", "#000000", "#0033cc", "#001f80", "#e0e8ff", "#ffffff", "#fff3b0", "#fffbe0", "#000000", "#555555", "#c8c8c8", "#ffffff"]),
  midnight: t("Midnight", ["#16171d", "#1f2029", "#2a2b36", "#e8e6e1", "#b8b5c2", "#8d8b96", "#4b4d5e", "#5d5f72", "#8B83F0", "#a49df5", "#2e2a52", "#ffffff", "#2a2540", "#221f33", "#b3acff", "#6d6f84", "#383a48", "#1b1c24"], true),
  charcoal: t("Charcoal", ["#1b1b1b", "#242424", "#2e2e2e", "#ececec", "#bdbdbd", "#8f8f8f", "#4d4d4d", "#5e5e5e", "#e0a43a", "#f0b955", "#3a3020", "#1b1b1b", "#2f2f2f", "#262626", "#f0b955", "#727272", "#3a3a3a", "#202020"], true),
};

const NAMED = { blue: "#378ADD", purple: "#7F77DD", teal: "#1D9E75", coral: "#D85A30", pink: "#D4537E", amber: "#BA7517", green: "#639922", red: "#E24B4A", gray: "#888780" };
export const SWATCHES = [...Object.values(NAMED), "#1B2A52", "#8B1E2B", "#C9A227", "#0F6E8C", "#6b8e00", "#7B5CC4", "#E07B00"];

const hexRgb = hx => [1, 3, 5].map(i => parseInt(hx.slice(i, i + 2), 16));
const rgbHex = a => "#" + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (hx, to, amt) => rgbHex(hexRgb(hx).map((v, i) => v + (to[i] - v) * amt));

const settings = () => (state.data.settings ||= { theme: "classic", catColors: {} });
export const defaultCatColor = cat => NAMED[(CATEGORIES[cat] || CATEGORIES.other).color];
export const catColor = cat => (settings().catColors || {})[cat] || defaultCatColor(cat);

const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
const lum = hx => { const [r, g, b] = hexRgb(hx).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const varCache = new Map();
export function catVars(cat) {
  const b = catColor(cat).toUpperCase();
  const dark = !!(THEMES[settings().theme] || THEMES.classic).dark;
  const key = b + dark;
  if (varCache.has(key)) return varCache.get(key);
  let f, t, border = b;
  if (!dark) {
    f = mix(b, WHITE, 0.55); t = mix(b, BLACK, 0.62);
    for (let i = 0; i < 8 && contrast(t, f) < 5; i++) t = mix(t, BLACK, 0.25);
  } else {
    f = mix(b, BLACK, 0.42); t = mix(b, WHITE, 0.88); border = mix(b, WHITE, 0.3);
    for (let i = 0; i < 8 && contrast(t, f) < 5; i++) f = mix(f, BLACK, 0.15);
    for (let i = 0; i < 8 && contrast(f, "#1b1b1b") < 1.45 && contrast(t, mix(f, WHITE, 0.06)) >= 5; i++) f = mix(f, WHITE, 0.06);
  }
  const v = { "--f": f, "--b": border, "--t": t };
  varCache.set(key, v);
  return v;
}

export function applyTheme() {
  const th = THEMES[settings().theme] || THEMES.classic;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(th.v)) root.style.setProperty("--th-" + k, v);
  root.style.colorScheme = th.dark ? "dark" : "light";
  root.dataset.dark = th.dark ? "1" : "";
  const [r, g, b] = hexRgb(th.v.accent).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hue = 0; if (mx !== mn) { const d = mx - mn; hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hue = (hue * 60 + 360) % 360; }
  const goldish = mx - mn > 0.2 && hue >= 20 && hue <= 60;
  root.style.setProperty("--today-hl", goldish ? (th.dark ? "#5B9BF0" : "#2563EB") : th.v.accent);
  root.style.setProperty("--today-on", goldish ? (th.dark ? "#0b1a2e" : "#ffffff") : th.v.onAccent);
}

/* ---------- the Colors dialog ---------- */
export function openColors(rerender) {
  const body = h("div.form");
  const draw = () => {
    body.replaceChildren(
      h("div.field-label", {}, "Theme"),
      h("div.theme-grid", Object.entries(THEMES).map(([id, th]) =>
        h("button.theme-card" + (settings().theme === id ? ".on" : ""), {
          style: { background: th.v.bg, color: th.v.ink, borderColor: settings().theme === id ? th.v.accent : th.v.line2 },
          onclick: () => { settings().theme = id; applyTheme(); save(); rerender(); draw(); },
        },
          h("span.theme-top", { style: { background: th.v.panel, borderColor: th.v.line } },
            h("span.theme-dot", { style: { background: th.v.num } }), h("span.theme-bar", { style: { background: th.v.accent } }), h("span.theme-bar", { style: { background: th.v.today } })),
          h("span.theme-name", {}, th.name, settings().theme === id ? h("i.ti.ti-check", { "aria-hidden": "true" }) : null)))),
      h("div.field-label", { style: { marginTop: "8px" } }, "Activity colors"),
      h("div.cat-colors", Object.entries(CATEGORIES).map(([cat, c]) => {
        const v = catVars(cat);
        const picker = h("input", { type: "color", value: catColor(cat).toLowerCase(), title: "Any color", "aria-label": c.label + " custom color" });
        picker.addEventListener("change", () => setCat(cat, picker.value));
        return h("div.cat-row",
          h("span.cat-sample" + (c.required ? "" : ".flex"), { style: v }, c.label),
          h("div.cat-swatches", SWATCHES.map(s => h("button.cat-sw" + (s.toLowerCase() === catColor(cat).toLowerCase() ? ".on" : ""), {
            style: { background: s }, "aria-label": s, title: s, onclick: () => setCat(cat, s) }))),
          picker,
          h("button.small", { title: "Back to the standard color", disabled: !(settings().catColors || {})[cat], onclick: () => setCat(cat, null) }, "Reset"));
      })),
      h("p.muted", {}, "The theme changes the app around your calendar. Activity colors stay the same in every theme."));
  };
  const setCat = (cat, hex) => {
    const cc = (settings().catColors ||= {});
    if (hex) cc[cat] = hex; else delete cc[cat];
    save(); rerender(); draw();
  };
  draw();
  modal({ title: "Colors", wide: true, body, buttons: [{ label: "Done", primary: true }] });
}
