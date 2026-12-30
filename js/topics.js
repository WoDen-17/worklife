import { state, save } from "./store.js";

export const TOPIC_COLORS = ["teal", "amber", "blue", "purple", "pink", "gray", "green", "red", "coral", "indigo", "yellow"];
export const DEFAULT_TOPICS = [
  { id: "health", label: "Health", icon: "stethoscope", color: "teal", words: "doctor, dr, dentist, appt, appointment, therapy, therapist, counseling, pharmacy, prescription, clinic, checkup, check-up, physical, vet, optometrist, eye exam, hospital, urgent care, vaccine, flu shot" },
  { id: "school", label: "School", icon: "school", color: "amber", words: "class, exam, test, quiz, lab, lecture, homework, hw, essay, paper, midterm, final, finals, study, studying, office hours, syllabus, registration, advising, advisor, professor, seminar, recitation, project, assignment, thesis, tuition" },
  { id: "work", label: "Work", icon: "briefcase", color: "blue", words: "work, shift, meeting, interview, standup, client, presentation, conference, training, onboarding, 1:1, timesheet, payroll" },
  { id: "travel", label: "Travel", icon: "plane", color: "green", words: "flight, fly, train, amtrak, bus, trip, travel, hotel, airport, airbnb, vacation, road trip, check in, check out, return from, back from, leave for, leaving for, head to, heading to, drive to, drive home, fly home, fly to" },
  { id: "family", label: "Family", icon: "home-heart", color: "pink", words: "mom, dad, mother, father, family, grandma, grandpa, nana, sister, brother, aunt, uncle, cousin, kids, parents" },
  { id: "gaming", label: "Gaming", icon: "device-gamepad-2", color: "indigo", words: "game, games, gaming, game night, genshin, honkai, hoyoverse, zenless, steam, xbox, playstation, ps5, nintendo, valorant, minecraft, fortnite, overwatch, raid, stream, streaming, twitch, lan party, d&d, dnd, tabletop, board games, tournament" },
  { id: "fun", label: "Fun", icon: "confetti", color: "yellow", words: "fun, concert, movie, movies, show, festival, fair, beach, park, museum, zoo, aquarium, bowling, karaoke, arcade, theme park, amusement park, hike, hiking, spa, escape room, mini golf, skating, skiing, comedy, theater, theatre, picnic" },
  { id: "social", label: "Social", icon: "users", color: "purple", words: "dinner, lunch, brunch, breakfast, party, drinks, coffee, hangout, hang out, date night, wedding, shower, bday, birthday, club, meetup" },
  { id: "errands", label: "Errands", icon: "shopping-bag", color: "gray", words: "pick up, pickup, drop off, groceries, grocery, store, return, dry cleaning, laundry, oil change, car wash, dmv, post office, bank, haircut, target, costco, walmart, pharmacy pickup, package" },
  { id: "deadline", label: "Deadlines", icon: "alarm", color: "red", words: "due, deadline, submit, pay, renew, renewal, expires, expiring, last day, apply, application" },
  { id: "other", label: "Other", icon: "star", color: "coral", words: "" },
];

export function topics() {
  const st = state.data && state.data.settings, t = st && st.eventTopics;
  if (!(Array.isArray(t) && t.length)) return DEFAULT_TOPICS;
  const added = (st.topicsAdded ||= []);
  for (const id of ["gaming", "fun"]) {
    if (added.includes(id)) continue;
    added.push(id);
    if (!t.some(x => x.id === id)) { const at = t.findIndex(x => x.id === "social"); t.splice(at >= 0 ? at : Math.max(0, t.length - 1), 0, { ...DEFAULT_TOPICS.find(x => x.id === id) }); }
    save();
  }
  return t;
}
export function setTopics(list) { state.data.settings.eventTopics = list; save(); }
export function resetTopics() { delete state.data.settings.eventTopics; save(); }

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordsOf = t => String(t.words || "").split(",").map(w => w.trim().toLowerCase()).filter(Boolean);
export function detectTopic(text) {
  const s = String(text || "").toLowerCase(), list = topics();
  for (const t of list) for (const w of wordsOf(t)) if (new RegExp(`(^|[^a-z0-9])${esc(w)}($|[^a-z0-9])`, "i").test(s)) return t;
  return list.find(t => t.id === "other") || list[list.length - 1];
}
export function topicOf(ev) {
  const list = topics();
  return (ev.topic && list.find(t => t.id === ev.topic)) || detectTopic(ev.text);
}

const TIME = /(?:\b(?:at|@)\s*)?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|a|p)?(?:\s*[-–]\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|a|p)?)?(?=$|[\s,.;)!])/i;
export function timeIn(text) {
  const s = String(text || "");
  const re = new RegExp(TIME.source, "gi");
  let m;
  while ((m = re.exec(s))) {
    const [all, h1, m1, ap1, h2, m2, ap2] = m;
    const ap = (ap1 || ap2 || "").toLowerCase().replace(/\./g, "");
    if (!ap && !m1 && !/^(at|@)/i.test(all.trim())) continue;
    let hr = Number(h1); const mi = Number(m1 || 0);
    if (hr > 23 || mi > 59 || (h2 && Number(h2) > 23)) continue;
    const pm = ap.startsWith("p") || (!ap && hr >= 1 && hr <= 6); // "at 3" with no am/pm: afternoon
    if (hr < 12 && pm) hr += 12; if (hr === 12 && ap.startsWith("a")) hr = 0;
    const tidy = (h, mm, a) => `${Number(h)}${mm ? ":" + mm : ""}${a ? (a.toLowerCase().startsWith("p") ? "pm" : "am") : ""}`;
    let label = tidy(h1, m1, ap1 || (!h2 ? ap2 : "")) + (h2 ? "–" + tidy(h2, m2, ap2 || ap1) : "");
    if (!ap && !m1) label += pm ? "pm" : "am"; // "at 3" → 3pm
    const rest = (s.slice(0, m.index) + " " + s.slice(m.index + all.length)).replace(/\s+([,.;!)])/g, "$1").replace(/\s{2,}/g, " ").replace(/^[\s,–-]+|[\s,–-]+$/g, "");
    return { label, min: hr * 60 + mi, rest: rest || s };
  }
  return null;
}
const BOLD = /\b(due|deadline|last day|expires?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/gi;
export function boldParts(text) {
  const s = String(text || ""), out = []; let last = 0, m;
  const re = new RegExp(BOLD.source, "gi");
  while ((m = re.exec(s))) { if (m.index > last) out.push({ text: s.slice(last, m.index) }); out.push({ text: m[0], bold: true }); last = m.index + m[0].length; }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}
