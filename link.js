import * as B from "./js/cloudbox.mjs";
const KEY = "wl-box";
let box = null; try { box = JSON.parse(localStorage.getItem(KEY)); } catch {}
export const Unpaired = B.Refused;
export const paired = () => !!box;
const owner = () => location.hostname.split(".")[0];
export async function pair(code) {
  const got = await B.joinWith(owner(), code); box = { login: got.login, token: got.token, key: got.key };
  localStorage.setItem(KEY, JSON.stringify(box)); changes = null;
}
const refused = async p => { try { return await p; } catch (e) { if (e instanceof B.WrongKey) throw new Unpaired("This phone isn't paired any more."); throw e; } };
export async function readMac(tag) {
  const r = await refused(B.getSealed(box, B.CALENDAR, tag)); if (!r) throw new Error("WorkLife hasn't sent your calendar yet. Open it on your Mac.");
  if (!r.same && !(r.data && r.data.calendar && typeof r.data.calendar.days === "object")) throw new Error("Your calendar isn't complete yet. It will be tried again.");
  return r;
}
let changes = null; // the list as last seen there: { tag, ops }
export async function readChanges() {
  let r; try { r = await B.getSealed(box, B.CHANGES, changes && changes.tag); } catch (e) { if (!(e instanceof B.WrongKey)) throw e; r = null; } // (from before pairing again)
  if (!r) changes = { tag: null, ops: [] }; else if (!r.same) changes = { tag: r.tag, ops: Array.isArray(r.data.ops) ? r.data.ops : [] };
  return changes.ops;
}
export const writeChanges = ops => B.putSealed(box, B.CHANGES, { v: 1, ops });
export function forget() { box = null; for (const k of Object.keys(localStorage)) if (k.startsWith("wl-")) localStorage.removeItem(k); }
