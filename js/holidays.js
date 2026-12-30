
export const HOLIDAY_GROUPS = {
  federal:    { label: "Federal and bank holidays", icon: "flag" },
  observance: { label: "Other US days (Mother's Day, Halloween…)", icon: "calendar-star" },
  christian:  { label: "Christian", icon: "cross" },
  jewish:     { label: "Jewish", icon: "candle" },
  muslim:     { label: "Muslim", icon: "moon-stars" },
  hindu:      { label: "Hindu", icon: "om" },
  buddhist:   { label: "Buddhist and Lunar New Year", icon: "flower" },
  sikh:       { label: "Sikh", icon: "sun" },
  seasons:    { label: "Seasons (equinoxes and solstices)", icon: "sun" },
  moon:       { label: "Moon phases", icon: "moon" },
};

const pad = n => String(n).padStart(2, "0");
const ymdOf = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
const shift = (s, n) => { const [y, m, d] = s.split("-").map(Number); return ymdOf(y, m, d + n); };
const dowOf = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
function nthDow(y, m, dow, n) {
  if (n > 0) { const first = dowOf(ymdOf(y, m, 1)); return ymdOf(y, m, 1 + ((dow - first + 7) % 7) + 7 * (n - 1)); }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate(), last = dowOf(ymdOf(y, m, lastDay));
  return ymdOf(y, m, lastDay - ((last - dow + 7) % 7));
}

/* ---------- Easter ---------- */
function westernEaster(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return ymdOf(y, Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1);
}
function orthodoxEaster(y) {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const julian = ymdOf(y, Math.floor((d + e + 114) / 31), ((d + e + 114) % 31) + 1);
  return shift(julian, Math.floor(y / 100) - Math.floor(y / 400) - 2); // Julian -> Gregorian (13 days in 1900-2099)
}

/* ---------- other calendars, via Intl ---------- */
function calParts(cal, y, m, d) {
  const f = calParts.f[cal] ||= new Intl.DateTimeFormat("en-US-u-ca-" + cal, { timeZone: "UTC", year: "numeric", month: cal === "hebrew" ? "long" : "numeric", day: "numeric" });
  const out = {}; for (const p of f.formatToParts(new Date(Date.UTC(y, m - 1, d, 12)))) out[p.type] = p.value;
  return out;
}
calParts.f = {};
function findInYear(y, cal, test) {
  const out = [];
  for (let t = Date.UTC(y, 0, 1); new Date(t).getUTCFullYear() === y; t += 864e5) {
    const dt = new Date(t), p = calParts(cal, y, dt.getUTCMonth() + 1, dt.getUTCDate());
    if (test(p)) out.push(ymdOf(y, dt.getUTCMonth() + 1, dt.getUTCDate()));
  }
  return out;
}

/* ---------- moon phases and the sun (Meeus, Astronomical Algorithms ch. 25 and 49) ---------- */
const rad = x => x * Math.PI / 180, sin = x => Math.sin(rad(x));
function moonPhase(k) { // integer k: new moon; k + 0.5: full moon. Returns a Date (UTC).
  const T = k / 1236.85, full = k % 1 !== 0;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T - 0.00000011 * T ** 3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T * T + 0.00001238 * T ** 3 - 0.000000058 * T ** 4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T - 0.00000227 * T ** 3 + 0.000000011 * T ** 4;
  const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T * T + 0.00000215 * T ** 3;
  jde += (full ? -0.40614 : -0.4072) * sin(Mp) + (full ? 0.17302 : 0.17241) * E * sin(M) + (full ? 0.01614 : 0.01608) * sin(2 * Mp)
    + (full ? 0.01043 : 0.01039) * sin(2 * F) + (full ? 0.00734 : 0.00739) * E * sin(Mp - M) - (full ? 0.00515 : 0.00514) * E * sin(Mp + M)
    + (full ? 0.00209 : 0.00208) * E * E * sin(2 * M) - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M)
    - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F) - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(Om)
    - 0.00007 * sin(Mp + 2 * M) + 0.00004 * sin(2 * Mp - 2 * F) + 0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(2 * Mp + 2 * F)
    - 0.00003 * sin(Mp + M + 2 * F) + 0.00003 * sin(Mp - M + 2 * F) - 0.00002 * sin(Mp - M - 2 * F) - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
  return new Date((jde - 2440587.5) * 864e5 - 69e3); // TT -> UTC (about 69 s)
}
function quarterMoon(k) {
  const T = k / 1236.85, last = (k % 1 + 1) % 1 > 0.5;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T, cos = x => Math.cos(rad(x));
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T - 0.00000011 * T ** 3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T * T + 0.00001238 * T ** 3 - 0.000000058 * T ** 4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T - 0.00000227 * T ** 3 + 0.000000011 * T ** 4;
  const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T * T + 0.00000215 * T ** 3;
  jde += -0.62801 * sin(Mp) + 0.17172 * E * sin(M) - 0.01183 * E * sin(Mp + M) + 0.00862 * sin(2 * Mp) + 0.00804 * sin(2 * F)
    + 0.00454 * E * sin(Mp - M) + 0.00204 * E * E * sin(2 * M) - 0.0018 * sin(Mp - 2 * F) - 0.0007 * sin(Mp + 2 * F) - 0.0004 * sin(3 * Mp)
    - 0.00034 * E * sin(2 * Mp - M) + 0.00032 * E * sin(M + 2 * F) + 0.00032 * E * sin(M - 2 * F) - 0.00028 * E * E * sin(Mp + 2 * M)
    + 0.00027 * E * sin(2 * Mp + M) - 0.00017 * sin(Om) - 0.00005 * sin(Mp - M - 2 * F) + 0.00004 * sin(2 * Mp + 2 * F) - 0.00004 * sin(Mp + M + 2 * F)
    + 0.00004 * sin(Mp - 2 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(3 * M) + 0.00002 * sin(2 * Mp - 2 * F) + 0.00002 * sin(Mp - M + 2 * F) - 0.00002 * sin(3 * Mp + M);
  const W = 0.00306 - 0.00038 * E * cos(M) + 0.00026 * cos(Mp) - 0.00002 * cos(Mp - M) + 0.00002 * cos(Mp + M) + 0.00002 * cos(2 * F);
  jde += last ? -W : W;
  return new Date((jde - 2440587.5) * 864e5 - 69e3);
}
const SEASON_TERMS = [[485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445112.039], [156, 73.14, 45036.886],
  [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906], [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678],
  [50, 21.02, 2281.226], [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328], [17, 288.79, 4562.452],
  [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848], [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074]];
function seasonStart(y, i) {
  const Y = (y - 2000) / 1000;
  const jde0 = [
    2451623.80984 + 365242.37404 * Y + 0.05169 * Y * Y - 0.00411 * Y ** 3 - 0.00057 * Y ** 4,
    2451716.56767 + 365241.62603 * Y + 0.00325 * Y * Y + 0.00888 * Y ** 3 - 0.0003 * Y ** 4,
    2451810.21715 + 365242.01767 * Y - 0.11575 * Y * Y + 0.00337 * Y ** 3 + 0.00078 * Y ** 4,
    2451900.05952 + 365242.74049 * Y - 0.06223 * Y * Y - 0.00823 * Y ** 3 + 0.00032 * Y ** 4][i];
  const T = (jde0 - 2451545) / 36525, Wd = 35999.373 * T - 2.47, dl = 1 + 0.0334 * Math.cos(rad(Wd)) + 0.0007 * Math.cos(rad(2 * Wd));
  const S = SEASON_TERMS.reduce((s, [A, B, C]) => s + A * Math.cos(rad(B + C * T)), 0);
  return new Date((jde0 + 0.00001 * S / dl - 2440587.5) * 864e5 - 69e3);
}
const localYmd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = d => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const FULL_NAMES = ["Wolf", "Snow", "Worm", "Pink", "Flower", "Strawberry", "Buck", "Sturgeon", "Harvest", "Hunter's", "Beaver", "Cold"];
function siderealSun(date) {
  const T = (date.getTime() / 864e5 + 2440587.5 - 2451545) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T, M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  const app = L0 + C - 0.00569 - 0.00478 * sin(125.04 - 1934.136 * T);
  const ayanamsa = 23.857 + 0.013969 * T * 100;
  return (((app - ayanamsa) % 360) + 360) % 360;
}
const sign = date => Math.floor(siderealSun(date) / 30); // 0 Mesha (Aries) ... 6 Tula (Libra) ... 11 Meena (Pisces)
const ist = date => { const t = new Date(date.getTime() + 330 * 6e4); return { ymd: `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`, min: t.getUTCHours() * 60 + t.getUTCMinutes() }; };
const eveningOf = date => { const i = ist(date); return i.min >= 18 * 60 + 30 ? i.ymd : shift(i.ymd, -1); };
const sunriseOf = date => { const i = ist(date); return i.min >= 6 * 60 + 30 ? i.ymd : shift(i.ymd, -1); };

function indianDates(y) {
  const k0 = Math.floor((y - 2000) * 12.3685) - 2;
  const news = [...Array(17)].map((_, i) => moonPhase(k0 + i));
  const fulls = [...Array(17)].map((_, i) => moonPhase(k0 + i + 0.5));
  const yearOf = d => ist(d).ymd.slice(0, 4) === String(y);
  const out = [];
  const chaitra = news.find(n => yearOf(n) && sign(n) === 11);
  const holiFull = chaitra && [...fulls].reverse().find(f => f < chaitra);
  if (holiFull) { const dahan = eveningOf(holiFull); out.push([dahan, "hindu", "Holika Dahan"], [shift(dahan, 1), "hindu", "Holi"]); }
  const vaishakha = news.find(n => yearOf(n) && sign(n) === 0);
  const vesak = vaishakha && fulls.find(f => f > vaishakha);
  if (vesak) out.push([sunriseOf(vesak), "buddhist", "Vesak (Buddha's birthday)"]);
  const kartika = news.find(n => yearOf(n) && sign(n) === 6);
  if (kartika) {
    const diwali = eveningOf(kartika);
    out.push([diwali, "hindu", "Diwali"]);
    const gurpurab = fulls.find(f => f > kartika);
    if (gurpurab) out.push([sunriseOf(gurpurab), "sikh", "Guru Nanak's birthday (Gurpurab)"]);
  }
  for (let t = Date.UTC(y, 3, 10); t < Date.UTC(y, 3, 17); t += 36e5) {
    if (sign(new Date(t)) === 0 && sign(new Date(t - 36e5)) === 11) { out.push([sunriseOf(new Date(t)), "sikh", "Vaisakhi"]); break; }
  }
  return out;
}

/* ---------- the list for one year ---------- */
const MAYVARY = "The date can differ by a day depending on your community.";
const HEBREW_NOTE = "Begins at sundown the evening before.";
const cache = new Map();

function buildYear(y) {
  const list = [];
  const add = (date, group, name, extra = {}) => { if (date.startsWith(y + "-")) list.push({ date, group, name, ...extra }); };

  const fed = [
    [ymdOf(y, 1, 1), "New Year's Day", true], [nthDow(y, 1, 1, 3), "Martin Luther King Jr. Day"], [nthDow(y, 2, 1, 3), "Presidents' Day (Washington's Birthday)"],
    [nthDow(y, 5, 1, -1), "Memorial Day"], [ymdOf(y, 6, 19), "Juneteenth", true], [ymdOf(y, 7, 4), "Independence Day", true],
    [nthDow(y, 9, 1, 1), "Labor Day"], [nthDow(y, 10, 1, 2), "Columbus Day / Indigenous Peoples' Day"], [ymdOf(y, 11, 11), "Veterans Day", true],
    [nthDow(y, 11, 4, 4), "Thanksgiving"], [ymdOf(y, 12, 25), "Christmas Day", true],
  ];
  const nextNewYear = ymdOf(y + 1, 1, 1); // observed on Dec 31 when it falls on a Saturday
  for (const [date, name, fixed] of [...fed, [nextNewYear, "New Year's Day", true]]) {
    const dow = dowOf(date);
    if (date.startsWith(y + "-")) add(date, "federal", name, { note: dow === 6 ? "Federal holiday. Banks are open; federal offices close Friday." : dow === 0 ? "Federal holiday, observed Monday." : "Federal holiday. Banks and federal offices are closed." });
    if (fixed && dow === 6) add(shift(date, -1), "federal", name + " (observed)", { note: "Federal offices are closed. Banks are open." });
    if (fixed && dow === 0) add(shift(date, 1), "federal", name + " (observed)", { note: "Banks and federal offices are closed." });
  }

  const obs = [
    [ymdOf(y, 2, 2), "Groundhog Day"], [ymdOf(y, 2, 14), "Valentine's Day"], [nthDow(y, 3, 0, 2), "Daylight saving time starts (clocks go forward)"],
    [ymdOf(y, 3, 17), "St. Patrick's Day"], [ymdOf(y, 4, 1), "April Fools' Day"], [ymdOf(y, 4, 15), "Tax Day"], [ymdOf(y, 4, 22), "Earth Day"],
    [ymdOf(y, 5, 5), "Cinco de Mayo"], [nthDow(y, 5, 0, 2), "Mother's Day"], [ymdOf(y, 6, 14), "Flag Day"], [nthDow(y, 6, 0, 3), "Father's Day"],
    [ymdOf(y, 10, 31), "Halloween"], [nthDow(y, 11, 0, 1), "Daylight saving time ends (clocks go back)"],
    [shift(nthDow(y, 11, 4, 4), 1), "Black Friday"], [ymdOf(y, 12, 24), "Christmas Eve"], [ymdOf(y, 12, 26), "Kwanzaa begins"], [ymdOf(y, 12, 31), "New Year's Eve"],
  ];
  if (y % 2 === 0) obs.push([shift(nthDow(y, 11, 1, 1), 1), "Election Day"]);
  for (const [date, name] of obs) add(date, "observance", name);

  const easter = westernEaster(y), orth = orthodoxEaster(y);
  for (const [date, name] of [[ymdOf(y, 1, 6), "Epiphany"], [shift(easter, -46), "Ash Wednesday"], [shift(easter, -7), "Palm Sunday"],
    [shift(easter, -2), "Good Friday"], [easter, "Easter"], [shift(easter, 49), "Pentecost"], [ymdOf(y, 11, 1), "All Saints' Day"]]) add(date, "christian", name);
  if (orth !== easter) add(orth, "christian", "Orthodox Easter");

  const heb = [["Tishri", 1, "Rosh Hashanah"], ["Tishri", 10, "Yom Kippur"], ["Tishri", 15, "Sukkot"], ["Tishri", 22, "Shemini Atzeret"], ["Tishri", 23, "Simchat Torah"],
    ["Kislev", 25, "Hanukkah (first day)"], ["Adar", 14, "Purim"], ["Adar II", 14, "Purim"], ["Nisan", 15, "Passover (first day)"], ["Sivan", 6, "Shavuot"]];
  for (const date of findInYear(y, "hebrew", p => heb.some(([m, d]) => p.month === m && Number(p.day) === d))) {
    const p = calParts("hebrew", ...date.split("-").map(Number));
    const [, , name] = heb.find(([m, d]) => p.month === m && Number(p.day) === d);
    add(date, "jewish", name, { note: HEBREW_NOTE });
  }

  const isl = [[1, 1, "Islamic New Year"], [1, 10, "Ashura"], [9, 1, "Ramadan begins"], [10, 1, "Eid al-Fitr"], [12, 10, "Eid al-Adha"]];
  for (const date of findInYear(y, "islamic-umalqura", p => isl.some(([m, d]) => Number(p.month) === m && Number(p.day) === d))) {
    const p = calParts("islamic-umalqura", ...date.split("-").map(Number));
    add(date, "muslim", isl.find(([m, d]) => Number(p.month) === m && Number(p.day) === d)[2], { note: "Begins at sundown the evening before. " + MAYVARY });
  }

  for (const date of findInYear(y, "chinese", p => p.month === "1" && p.day === "1")) add(date, "buddhist", "Lunar New Year");

  for (const [date, group, name] of indianDates(y)) add(date, group, name, { note: MAYVARY });

  const SEASONS = [["March equinox · spring begins", "plant", "Spring begins"], ["June solstice · summer begins", "sun", "Summer begins"], ["September equinox · fall begins", "leaf", "Fall begins"], ["December solstice · winter begins", "snowflake", "Winter begins"]];
  SEASONS.forEach(([name, ic, short], i) => { const t = seasonStart(y, i); add(localYmd(t), "seasons", name, { icon: ic, short, note: `At ${localTime(t)} (your time).` }); });

  const k0 = Math.floor((y - 2000) * 12.3685) - 1, fullsByMonth = new Map();
  for (let i = 0; i < 15; i++) {
    const k = k0 + i;
    for (const [t, name, ic, short] of [[moonPhase(k), "New moon", "circle", "New"], [quarterMoon(k + 0.25), "First quarter moon", "circle-half", "1st qtr"],
      [moonPhase(k + 0.5), "Full moon", "moon", "Full"], [quarterMoon(k + 0.75), "Last quarter moon", "circle-half-2", "Last qtr"]]) {
      const date = localYmd(t);
      if (!date.startsWith(y + "-")) continue;
      let label = name;
      if (name === "Full moon") {
        const m = date.slice(0, 7), n = (fullsByMonth.get(m) || 0) + 1; fullsByMonth.set(m, n);
        label = n === 2 ? "Full moon · Blue Moon" : `Full moon · ${FULL_NAMES[Number(date.slice(5, 7)) - 1]} Moon`;
      }
      add(date, "moon", label, { icon: ic, short, note: `At ${localTime(t)} (your time).` });
    }
  }

  const byDate = new Map();
  for (const hd of list) { if (!byDate.has(hd.date)) byDate.set(hd.date, []); byDate.get(hd.date).push(hd); }
  return byDate;
}

export function holidaysOn(date, hidden = []) {
  const y = Number(date.slice(0, 4));
  if (!cache.has(y)) { try { cache.set(y, buildYear(y)); } catch (e) { console.error("Holidays for " + y + ":", e); cache.set(y, new Map()); } }
  return (cache.get(y).get(date) || []).filter(hd => !hidden.includes(hd.group));
}
