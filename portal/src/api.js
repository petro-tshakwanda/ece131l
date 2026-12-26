// Talks to Firebase sign-in and the course database with plain web requests.
let cfg = null;
let session = null;
const KEY = "ece131l-session";

export async function loadConfig() {
  if (!cfg) {
    const r = await fetch(new URL("portal-config.json", document.baseURI), { cache: "no-store" });
    cfg = await r.json();
  }
  return cfg;
}
export const isConfigured = () => !!cfg && !/PASTE/.test(cfg.projectId + cfg.apiKey);
const authUrl = (m) => `${cfg.authBase || "https://identitytoolkit.googleapis.com"}/v1/accounts:${m}?key=${cfg.apiKey}`;
const tokenUrl = () => `${cfg.tokenBase || "https://securetoken.googleapis.com"}/v1/token?key=${cfg.apiKey}`;
const root = () => `projects/${cfg.projectId}/databases/(default)/documents`;
const dbUrl = (p) => `${cfg.dbBase || "https://firestore.googleapis.com"}/v1/${root()}${p}`;

export function toEmail(name) {
  const n = String(name ?? "").trim().toLowerCase();
  return n.includes("@") ? n : `${n}@${cfg.emailDomain}`;
}
export const validEmail = (e) => /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e);

async function post(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  return j;
}

function claims(token) {
  const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(decodeURIComponent(atob(part).split("").map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")));
}
function keep(idToken, refreshToken, stay) {
  const c = claims(idToken);
  session = { idToken, refreshToken, stay, exp: c.exp * 1000, email: c.email, verified: c.email_verified === true };
  try {
    sessionStorage.removeItem(KEY); localStorage.removeItem(KEY);
    (stay ? localStorage : sessionStorage).setItem(KEY, JSON.stringify({ refreshToken, stay }));
  } catch { /* storage may be blocked; the session then lasts for this page */ }
  return session;
}
export function signOut() {
  session = null;
  try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch { /* nothing stored */ }
}
async function refresh(refreshToken, stay) {
  const j = await post(tokenUrl(), { grant_type: "refresh_token", refresh_token: refreshToken });
  return keep(j.id_token, j.refresh_token, stay);
}
export async function resume() {
  if (session) return session;
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY) || localStorage.getItem(KEY)); } catch { /* none */ }
  if (!saved?.refreshToken) return null;
  try { return await refresh(saved.refreshToken, saved.stay); } catch { signOut(); return null; }
}
export async function signIn(name, password, stay) {
  const j = await post(authUrl("signInWithPassword"), { email: toEmail(name), password, returnSecureToken: true });
  const s = keep(j.idToken, j.refreshToken, stay);
  if (!s.verified) await post(authUrl("sendOobCode"), { requestType: "VERIFY_EMAIL", idToken: j.idToken });
  return s;
}
// First visit and forgotten password are the same step: prove that you can read
// your UNM email, and choose a password from the link in it.
export async function sendPasswordLink(name) {
  const email = toEmail(name);
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const throwaway = "Aa1!" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    await post(authUrl("signUp"), { email, password: throwaway, returnSecureToken: false });
  } catch (e) {
    if (!/EMAIL_EXISTS/.test(e.message)) throw e;
  }
  await post(authUrl("sendOobCode"), { requestType: "PASSWORD_RESET", email });
  return email;
}

// ---- database values <-> JavaScript values
export function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: encFields(v) } };
}
const encFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
export function dec(v) {
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("integerValue" in v) return Number(v.integerValue);
  if ("mapValue" in v) return decFields(v.mapValue.fields || {});
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(dec);
  if ("nullValue" in v) return null;
  return Object.values(v)[0];
}
const decFields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, dec(v)]));

async function call(path, options = {}) {
  if (!session) throw new Error("SIGNED_OUT");
  if (session.exp - Date.now() < 60000) await refresh(session.refreshToken, session.stay);
  const r = await fetch(dbUrl(path), { ...options, cache: "no-store", headers: { Authorization: `Bearer ${session.idToken}`, "Content-Type": "application/json" } });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.error?.message || `HTTP ${r.status}`);
    e.denied = r.status === 403;
    throw e;
  }
  return j;
}
export async function getDoc(col, id) {
  const d = await call(`/${col}/${encodeURIComponent(id)}`);
  return d ? decFields(d.fields || {}) : null;
}
export async function listDocs(col) {
  const out = {};
  let page = "";
  do {
    const j = await call(`/${col}?pageSize=300${page && "&pageToken=" + encodeURIComponent(page)}`);
    for (const d of j?.documents || []) out[decodeURIComponent(d.name.split("/").pop())] = decFields(d.fields || {});
    page = j?.nextPageToken || "";
  } while (page);
  return out;
}
export const put = (col, id, data) => ({ update: { name: `${root()}/${col}/${id}`, fields: encFields(data) } });
export const del = (col, id) => ({ delete: `${root()}/${col}/${id}` });
export async function save(writes, size = 200) {
  for (let i = 0; i < writes.length; i += size) {
    await call(":commit", { method: "POST", body: JSON.stringify({ writes: writes.slice(i, i + size) }) });
  }
}
