// Checks firestore.rules: who can read and change what. GitHub runs this after every push.
// It talks to a Firestore emulator (a practice copy), never to the real course.
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
const ROOT = "projects/demo-ece131l/databases/(default)/documents";
const URL_ = `http://${HOST}/v1/${ROOT}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const token = (email, verified = true, uid = `id-${email}`) => `${b64({ alg: "none", typ: "JWT" })}.${b64({ iss: "https://securetoken.google.com/demo-ece131l", aud: "demo-ece131l", iat: now, exp: now + 3600, auth_time: now, sub: uid, user_id: uid, email, email_verified: verified, firebase: { sign_in_provider: "password", identities: {} } })}.`;
const enc = (v) => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "string" ? { stringValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const ask = async (who, method, path, body) => (await fetch(`${URL_}${path}`, { method, headers: { "Content-Type": "application/json", ...(who && { Authorization: `Bearer ${who}` }) }, body: body && JSON.stringify(body) })).status;
const put = (who, path, data) => ask(who, "POST", ":commit", { writes: [{ update: { name: `${ROOT}/${path}`, fields: enc(data).mapValue.fields } }] });

const at = (minutes) => new Date(Date.now() + minutes * 60000);
const live = { open: at(-60), close: at(60) }, later = { open: at(60), close: at(120) }, over = { open: at(-120), close: at(-60) }, forever = { open: at(-60), close: null };
const r = (all, sections = {}, taPreview = false) => ({ all, sections, taPreview });
const seed = {
  "roster/ann@unm.edu": { section: "002" }, "roster/bob@unm.edu": { section: "008" }, "roster/cara@unm.edu": { section: "008" },
  "staff/upama@unm.edu": { role: "ta" },
  ...Object.fromEntries(["ann", "bob", "cara", "upama", "gone"].map((n) => [`logins/id-${n}@unm.edu`, { email: `${n}@unm.edu`, n: 1, changed: true }])),
  "logins/id-dan": { email: "bob@unm.edu", n: 2, changed: false },
  "extras/cara@unm.edu": { items: { "lab-01": live, "lab-02": later } },
  "content/week-01": { kind: "week" }, "releases/week-01": r(forever),
  "content/week-02": { kind: "week" }, "releases/week-02": r(later),
  "content/week-03": { kind: "week" }, "releases/week-03": r(over),
  "content/week-04": { kind: "week" },
  "content/week-05": { kind: "week" }, "releases/week-05": r(null, {}, true),
  "content/lab-01": { kind: "lab" }, "releases/lab-01": r(null, { "002": live, "008": later }),
  "content/lab-02": { kind: "lab" },
  "items/lab-01": { title: "Lab 1" }, "settings/term": { x: 1 },
};
for (const [p, d] of Object.entries(seed)) if (await put("owner", p, d) !== 200) throw new Error(`Could not prepare ${p}`);

const ann = token("ann@unm.edu"), bob = token("bob@unm.edu"), cara = token("cara@unm.edu"), ta = token("upama@unm.edu"), boss = token("pmushidi@unm.edu");
const copy = token("ann@unm.edu", true, "someone-else"), gone = token("gone@unm.edu"), dan = token("bob.2@demo-ece131l.firebaseapp.com", false, "id-dan"), out = token("stranger@unm.edu"), fakeBoss = token("pmushidi@unm.edu", false);
const c = (id) => `/content/${id}`;
const tests = [
  ["signed out cannot read an open lesson", null, "GET", c("week-01"), false],
  ["signed out cannot read titles", null, "GET", "/items/lab-01", false],
  ["a stranger with a UNM address cannot read", out, "GET", c("week-01"), false],
  ["a stranger cannot read titles", out, "GET", "/items/lab-01", false],
  ["a home-made account with a student's address cannot read", copy, "GET", c("week-01"), false],
  ["an account made by the instructor needs no email", dan, "GET", c("week-01"), true],
  ["someone removed from the class list cannot read", gone, "GET", c("week-01"), false],
  ["a person can mark that they chose a password", dan, "SET", "logins/id-dan", { email: "bob@unm.edu", n: 2, changed: true }, true],
  ["a person cannot turn their account into another one", dan, "SET", "logins/id-dan", { email: "upama@unm.edu", n: 2, changed: true }, false],
  ["a stranger cannot link their own account", copy, "SET", "logins/someone-else", { email: "ann@unm.edu", n: 1, changed: true }, false],
  ["a student cannot see the account of someone else", ann, "GET", "/logins/id-dan", false],
  ["a student cannot list accounts", ann, "GET", "/logins", false],
  ["a student reads an open lesson", ann, "GET", c("week-01"), true],
  ["a student cannot read it before its time", ann, "GET", c("week-02"), false],
  ["a student cannot read it after its time", ann, "GET", c("week-03"), false],
  ["a student cannot read what was never opened", ann, "GET", c("week-04"), false],
  ["a student cannot use a TA preview", ann, "GET", c("week-05"), false],
  ["section 002 reads its lab during its time", ann, "GET", c("lab-01"), true],
  ["section 008 cannot read the lab in the time of 002", bob, "GET", c("lab-01"), false],
  ["a make-up time opens the lab for that student", cara, "GET", c("lab-01"), true],
  ["a make-up time does not open early", cara, "GET", c("lab-02"), false],
  ["a student cannot list all content", ann, "GET", "/content", false],
  ["a student can list titles", ann, "GET", "/items", true],
  ["a student can list opening times", ann, "GET", "/releases", true],
  ["a student reads their own section", ann, "GET", "/roster/ann@unm.edu", true],
  ["a student cannot read another student", ann, "GET", "/roster/bob@unm.edu", false],
  ["a student cannot list the class", ann, "GET", "/roster", false],
  ["a student cannot see a make-up of someone else", ann, "GET", "/extras/cara@unm.edu", false],
  ["a TA reads any lab", ta, "GET", c("lab-01"), true],
  ["a TA reads a lab that was never opened", ta, "GET", c("lab-02"), true],
  ["a TA reads an open lesson", ta, "GET", c("week-01"), true],
  ["a TA cannot read a closed lesson", ta, "GET", c("week-04"), false],
  ["a TA reads a lesson with TA preview", ta, "GET", c("week-05"), true],
  ["a TA cannot list the class", ta, "GET", "/roster", false],
  ["the instructor reads anything", boss, "GET", c("week-04"), true],
  ["the instructor lists the class", boss, "GET", "/roster", true],
  ["the instructor address without confirmation gets nothing", fakeBoss, "GET", c("week-04"), false],
  ["a student cannot open a lab", ann, "PUT", "releases/lab-02", false],
  ["a student cannot change section", ann, "PUT", "roster/ann@unm.edu", false],
  ["a student cannot become a TA", ann, "PUT", "staff/ann@unm.edu", false],
  ["a TA cannot open a lesson", ta, "PUT", "releases/week-04", false],
  ["a TA cannot change content", ta, "PUT", "content/week-01", false],
  ["nobody can write somewhere new", ann, "PUT", "other/thing", false],
  ["the instructor opens a lesson", boss, "PUT", "releases/week-04", true],
];
let bad = 0;
for (const [name, who, method, path, ...rest] of tests) {
  const want = rest.at(-1);
  const status = method === "SET" ? await put(who, path, rest[0]) : method === "PUT" ? await put(who, path, path.startsWith("releases") ? r(forever) : { section: "002", role: "ta", kind: "week" }) : await ask(who, "GET", path);
  const got = status === 200;
  if (got !== want) bad++;
  console.log(`${got === want ? "ok  " : "FAIL"} ${name}${got === want ? "" : ` (HTTP ${status})`}`);
}
console.log(`\n${tests.length - bad} of ${tests.length} access checks pass.`);
process.exit(bad ? 1 : 0);
