export const DATA_REPO = "worklife-data", PAGE_REPO = "worklife";
export const CALENDAR = "calendar", CHANGES = "phone", PAIRING = "pairing"; // branches, each holding one file, "sealed"
const FILE = "sealed";
let API = "https://api.github.com";
export const useApi = url => { API = url; }; // (tests)
export class Refused extends Error {}      // GitHub no longer accepts the access key
export class Unreachable extends Error {}  // no connection
export class WrongKey extends Error {}     // sealed with a different key

/* ---------- bytes ---------- */
export const toB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
export const fromB64 = s => Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0));
const through = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
const enc = new TextEncoder(), dec = new TextDecoder();

/* ---------- sealing ---------- */
export const newKey = () => toB64(crypto.getRandomValues(new Uint8Array(32)));
const aes = key => crypto.subtle.importKey("raw", fromB64(key), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function seal(data, key, what) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), z = await through(enc.encode(JSON.stringify(data)), new CompressionStream("gzip"));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode("worklife:" + what) }, await aes(key), z));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return toB64(out);
}
export async function open(text, key, what) {
  let z; try { const u = fromB64(text); z = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12), additionalData: enc.encode("worklife:" + what) }, await aes(key), u.subarray(12))); }
  catch { throw new WrongKey("This was locked with a different key."); }
  return JSON.parse(dec.decode(await through(z, new DecompressionStream("gzip"))));
}

/* ---------- pairing codes: 16 letters and digits (80 bits), none easily mistaken for another ---------- */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => LETTERS[b & 31]).join("");
export const cleanCode = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/0/g, "O").replace(/[O]/g, "Q").replace(/[I1]/g, "L"); // (O, 0, I and 1 are never used: the nearest look-alikes)
export const showCode = c => c.replace(/(.{4})(?=.)/g, "$1-");
export async function codeKey(code, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveBits"]);
  return toB64(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("worklife:" + salt.toLowerCase()), iterations: 600000 }, k, 256)));
}

/* ---------- GitHub ---------- */
export async function gh(token, path, { method = "GET", body, raw, tag } = {}) {
  const headers = { Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (tag) headers["If-None-Match"] = tag;
  if (body) headers["Content-Type"] = "application/json";
  let r; try { r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(30000) }); }
  catch { throw new Unreachable("No connection"); }
  if (r.status === 401) throw new Refused("GitHub no longer accepts the access key.");
  if (r.status === 429 || (r.status === 403 && (r.headers.get("x-ratelimit-remaining") === "0" || r.headers.get("retry-after")))) throw new Unreachable("GitHub asked to slow down. It will be tried again.");
  if (r.status >= 500) throw new Unreachable("GitHub isn't answering right now.");
  return r;
}
const must = async (r, what) => { if (r.ok) return r.json(); const d = await r.json().catch(() => ({})); throw Object.assign(new Error(`${what} (GitHub said: ${d.message || r.status})`), { status: r.status }); };
export async function putFiles(token, repo, branch, files, message, alone) {
  const base = `/repos/${repo}`, blobs = [];
  const blob = async content => { const r = await gh(token, `${base}/git/blobs`, { method: "POST", body: { content, encoding: "base64" } }); return r.status === 409 ? null : (await must(r, "Couldn't save to GitHub")).sha; };
  const todo = Object.entries(files);
  for (const [path, content] of todo) {
    let sha = await blob(content);
    if (!sha) { // (a brand-new, empty repository needs a first file before anything else)
      await must(await gh(token, `${base}/contents/README.md`, { method: "PUT", body: { message: "Start", content: toB64(enc.encode("Used by the WorkLife app.\n")), committer: WHO, author: WHO } }), "Couldn't start the repository");
      sha = await blob(content); if (!sha) throw new Error("Couldn't save to GitHub.");
    }
    blobs.push({ path, mode: "100644", type: "blob", sha });
  }
  const tree = await must(await gh(token, `${base}/git/trees`, { method: "POST", body: { tree: blobs } }), "Couldn't save to GitHub");
  let parents = [];
  if (!alone) { const r = await gh(token, `${base}/git/ref/heads/${branch}`); if (r.ok) parents = [(await r.json()).object.sha]; }
  const commit = await must(await gh(token, `${base}/git/commits`, { method: "POST", body: { message, tree: tree.sha, parents, author: WHO, committer: WHO } }), "Couldn't save to GitHub");
  const r = await gh(token, `${base}/git/refs/heads/${branch}`, { method: "PATCH", body: { sha: commit.sha, force: !!alone } });
  if (!r.ok) await must(await gh(token, `${base}/git/refs`, { method: "POST", body: { ref: `refs/heads/${branch}`, sha: commit.sha } }), "Couldn't save to GitHub");
}
const WHO = { name: "WorkLife", email: "worklife@app.invalid" }; // (not your name or email, which a commit would otherwise show)
export const putSealed = async (box, branch, data) => putFiles(box.token, `${box.login}/${DATA_REPO}`, branch, { [FILE]: toB64(enc.encode(await seal(data, box.key, branch))) }, "Update", true);
export async function getSealed(box, branch, tag) {
  const r = await gh(box.token, `/repos/${box.login}/${DATA_REPO}/contents/${FILE}?ref=${branch}`, { raw: true, tag });
  if (r.status === 304) return { same: true, tag };
  if (r.status === 404 || r.status === 409) return null;
  if (!r.ok) throw new Error(`GitHub answered ${r.status}. It will be tried again.`);
  return { tag: r.headers.get("ETag"), data: await open(await r.text(), box.key, branch) };
}
export const putPairing = async (box, code) => putFiles(box.token, `${box.login}/${PAGE_REPO}`, PAIRING, { [FILE]: toB64(enc.encode(await seal({ login: box.login, token: box.token, key: box.key }, await codeKey(code, box.login), PAIRING))) }, "Pairing", true);
export const endPairing = box => gh(box.token, `/repos/${box.login}/${PAGE_REPO}/git/refs/heads/${PAIRING}`, { method: "DELETE" });
export async function joinWith(login, code) {
  const c = cleanCode(code); if (c.length !== 16) throw new Error("The code has 16 letters and digits.");
  const r = await gh("", `/repos/${encodeURIComponent(login)}/${PAGE_REPO}/contents/${FILE}?ref=${PAIRING}`, { raw: true });
  if (!r.ok) throw new Error("There's no code waiting. In WorkLife on your Mac, open Settings > iPhone and click Pair a phone.");
  try { return await open(await r.text(), await codeKey(c, login), PAIRING); } catch { throw new Error("That isn't the code. Please check it and try again."); }
}
