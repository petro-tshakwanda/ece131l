// The instructor's page. The database refuses these changes from anyone else.
import readXlsxFile from "read-excel-file/browser";
import * as api from "./api.js";
import { KINDS, h, show, explain, zoned, isOpen } from "./common.js";

const box = document.getElementById("manage");
const TABS = { open: "Open materials", labs: "Lab times", people: "Students", staff: "TAs", content: "Content" };
let cfg, tz, data, tab = "open", week = 1;

const DEFAULT_SECTIONS = {
  "002": { day: 1, start: "14:00", end: "16:45" },
  "010": { day: 2, start: "14:00", end: "16:45" },
  "012": { day: 3, start: "14:00", end: "16:45" },
  "008": { day: 4, start: "14:00", end: "16:45" },
};
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const START_TAS = ["upama", "pnt204"];

const msg = h("div", { class: "p-msg", "aria-live": "polite" });
let msgTimer;
function say(kind, text) {
  clearTimeout(msgTimer);
  show(msg, h("p", { class: `p-note p-${kind}` }, text));
  if (kind === "good") msgTimer = setTimeout(() => show(msg), 6000);
}
const button = (text, f, main) => {
  const b = h("button", { type: "button", class: `md-button${main ? " md-button--primary" : ""}`, onclick: async () => {
    b.disabled = true;
    try { await f(); } catch (e) { say("bad", explain(e)); }
    b.disabled = false;
  } }, text);
  return b;
};
const field = (label, input, id) => { input.id = id; return h("div", { class: "p-field" }, h("label", { for: id }, label), input); };
const blank = () => ({ all: null, sections: {}, taPreview: false });
const rel = (id) => ({ ...blank(), ...(data.releases[id] || {}) });
const byOrder = () => Object.keys(data.items).sort((a, b) => data.items[a].order - data.items[b].order);
const sectionIds = () => Object.keys(data.sections).sort();
const section = (s) => String(s ?? "").trim().replace(/^(section|sec\.?)\s*/i, "").replace(/\.0+$/, "").padStart(3, "0");

async function reload() {
  const [items, releases, roster, staff, extras, settings, logins] = await Promise.all(["items", "releases", "roster", "staff", "extras", "settings", "logins"].map(api.listDocs));
  data = { items, releases, roster, staff, extras, logins, sections: settings.sections?.list || DEFAULT_SECTIONS, term: settings.term || { firstMonday: "2027-01-18", breakAfter: 8 }, isNew: !settings.sections };
}
async function change(writes, text) {
  await api.save(writes);
  await reload();
  draw();
  say("good", text);
}

// ---------------------------------------------------------------- accounts
const nameOf = (email) => (email.endsWith(`@${cfg.emailDomain}`) ? email.split("@")[0] : email);
const accountsOf = (email) => Object.entries(data.logins).filter(([, x]) => x.email === email);
const dropAccounts = (email) => accountsOf(email).map(([uid]) => api.del("logins", uid));
const accountState = (email) => { const a = accountsOf(email)[0]; return !a ? "No account" : a[1].changed ? "Active" : "Has not signed in yet"; };
// Starting passwords live only here, in this page, until the instructor has saved them.
let slips = [], slipsSaved = true;
addEventListener("beforeunload", (e) => { if (!slipsSaved) e.preventDefault(); });
const siteUrl = () => new URL("materials.html", document.baseURI).href;
const letter = (x) => `Your account for the ECE 131L course website. Page: ${siteUrl()} Username: ${nameOf(x.email)} Starting password: ${x.password} You will choose your own password when you first sign in.`;

async function makeAccounts(people) {
  let made = 0, stop = null;
  for (const [i, p] of people.entries()) {
    say("info", `Making account ${i + 1} of ${people.length}. Keep this page open…`);
    try {
      const old = accountsOf(p.email);
      const password = api.startingPassword();
      const { uid, n } = await api.createAccount(p.email, password, Math.max(0, ...old.map(([, x]) => x.n || 0)) + 1);
      await api.save([...old.map(([id]) => api.del("logins", id)), api.put("logins", uid, { email: p.email, n, changed: false })]);
      slips = [...slips.filter((x) => x.email !== p.email), { ...p, password }];
      slipsSaved = false;
      made++;
    } catch (e) { stop = e; break; }
  }
  await reload();
  draw();
  const limit = stop && /TOO_MANY|QUOTA|EXCEED/i.test(stop.message);
  if (stop) say("bad", `${made} of ${people.length} accounts made. ${limit ? "Google allows about 100 new accounts an hour. Save these passwords now, wait an hour, and press the button again for the rest." : explain(stop)}`);
  else say("good", `${made} ${made === 1 ? "account is" : "accounts are"} ready. Save the starting passwords below now. They are not stored anywhere.`);
  if (made) document.querySelector(".p-slips")?.scrollIntoView({ block: "center" });
}
const cell = (t) => `"${String(t).replace(/"/g, '""')}"`;
function saveSlips() {
  const rows = [["username", "email", "section", "starting_password", "message"], ...slips.map((x) => [nameOf(x.email), x.email, x.section, x.password, letter(x)])];
  const a = h("a", { href: URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" })), download: "ece131l-starting-passwords-PRIVATE.csv" });
  document.body.append(a); a.click(); a.remove();
  slipsSaved = true;
}
function printSlips() {
  document.getElementById("p-print")?.remove();
  document.body.append(h("div", { id: "p-print" }, slips.map((x) => h("div", { class: "p-slip" },
    h("strong", {}, `ECE 131L course website, section ${x.section}`), h("p", {}, siteUrl()),
    h("p", {}, "Username: ", h("code", {}, nameOf(x.email))), h("p", {}, "Starting password: ", h("code", {}, x.password)),
    h("p", {}, "You will choose your own password when you first sign in.")))));
  print();
  slipsSaved = true;
}
function slipBox() {
  if (!slips.length) return null;
  return h("div", { class: "p-card p-slips" }, h("h2", {}, `Starting passwords (${slips.length})`),
    h("p", {}, "Save or print these before you leave this page. They cannot be shown again. Give each person only their own."),
    h("div", { class: "p-row" }, button("Download list for Excel (.csv)", saveSlips, true), button("Print slips to hand out", printSlips),
      button("Clear", () => { if (slipsSaved || confirm("You have not saved these passwords. Clear them anyway?")) { slips = []; slipsSaved = true; draw(); } })),
    h("div", { class: "p-scroll p-tall" }, h("table", {}, h("thead", {}, h("tr", {}, ["Username", "Section", "Starting password", ""].map((t) => h("th", {}, t)))),
      h("tbody", {}, slips.map((x) => h("tr", {}, h("td", {}, nameOf(x.email)), h("td", {}, x.section), h("td", {}, h("code", {}, x.password)),
        h("td", {}, button("Copy message", async () => { await navigator.clipboard.writeText(letter(x)); say("good", `Message for ${nameOf(x.email)} copied.`); }))))))));
}
function accountBox(people, word) {
  const missing = people.filter((p) => !accountsOf(p.email).length);
  return [h("h2", {}, "Accounts"),
    h("p", {}, missing.length ? `${missing.length} of ${people.length} ${word} have no account yet. This makes one for each, with a random starting password. No email is sent.` : people.length ? `All ${people.length} ${word} have an account.` : `Add ${word} first.`),
    missing.length > 0 && h("div", { class: "p-row" }, button(`Create ${missing.length} ${missing.length === 1 ? "account" : "accounts"}`, () => makeAccounts(missing), true)),
    slipBox()];
}
const newPassword = (p) => button("New password", async () => {
  if (!confirm(`Make a new starting password for ${nameOf(p.email)}? The old password stops working at once.`)) return;
  await makeAccounts([p]);
});

// ---------------------------------------------------------------- open materials
function describe(id) {
  const r = rel(id), now = new Date();
  if (isOpen(r.all, now)) return ["open", r.all.close ? `Open to everyone until ${tz.text(r.all.close)}` : "Open to everyone"];
  if (r.all && r.all.open > now) return ["later", `Opens to everyone ${tz.text(r.all.open)}`];
  const s = Object.entries(r.sections);
  const live = s.filter(([, w]) => isOpen(w, now)).map(([k]) => k);
  if (live.length) return ["open", `Open to section ${live.sort().join(", ")}`];
  const next = s.filter(([, w]) => w.open > now).sort((a, b) => a[1].open - b[1].open)[0];
  if (next) return ["later", `Opens to section ${next[0]} ${tz.text(next[1].open)}`];
  return s.length || r.all ? ["closed", "Closed"] : ["locked", "Not open"];
}
function scheduler(id) {
  const r = rel(id), now = new Date();
  const d1 = h("input", { type: "date", value: tz.day(r.all?.open || now) }), t1 = h("input", { type: "time", value: r.all ? tz.time(r.all.open) : "08:00" });
  const d2 = h("input", { type: "date", value: r.all?.close ? tz.day(r.all.close) : "" }), t2 = h("input", { type: "time", value: r.all?.close ? tz.time(r.all.close) : "23:59" });
  const ta = h("input", { type: "checkbox", checked: r.taPreview, id: `ta-${id}` });
  return h("details", { class: "p-sched" }, h("summary", {}, "Set a date"),
    h("div", { class: "p-row p-end" },
      field("Opens on", d1, `d1-${id}`), field("at", t1, `t1-${id}`),
      field("Closes on (optional)", d2, `d2-${id}`), field("at", t2, `t2-${id}`),
      button("Save", async () => {
        if (!d1.value || !t1.value) return say("bad", "Choose an opening date and time.");
        const open = tz.make(d1.value, t1.value), close = d2.value ? tz.make(d2.value, t2.value || "23:59") : null;
        if (close && close <= open) return say("bad", "The closing time must be after the opening time.");
        await change([api.put("releases", id, { ...r, all: { open, close }, taPreview: ta.checked })], `${data.items[id].title}: dates saved.`);
      }, true)),
    data.items[id].kind !== "lab" && h("label", { class: "p-check", for: `ta-${id}` }, ta, " TAs may see it before it opens (press Save)"));
}
function openTab() {
  const pick = h("select", { onchange: () => { week = Number(pick.value); draw(); } },
    Array.from({ length: 15 }, (_, i) => h("option", { value: String(i + 1), selected: i + 1 === week }, `Week ${i + 1}`)), h("option", { value: "0", selected: week === 0 }, "Everything"));
  const ids = byOrder().filter((id) => !week || data.items[id].week === week);
  const bulk = ids.filter((id) => data.items[id].kind !== "lab");
  const openNow = (list) => list.filter((id) => !isOpen(rel(id).all)).map((id) => api.put("releases", id, { ...rel(id), all: { open: new Date(), close: null } }));
  return [
    h("p", {}, "Nothing is visible to students until you open it here. Labs follow their own times, on the Lab times tab."),
    h("div", { class: "p-row p-end" }, field("Show", pick, "pick-week"),
      week > 0 && bulk.length > 0 && button(`Open all of week ${week} now (not the lab)`, () => change(openNow(bulk), `Week ${week} is open.`), true),
      week === 0 && button("Close everything", async () => {
        if (!confirm("Close every page, lab, and file to all students now? All dates and lab times will be cleared.")) return;
        await change(Object.keys(data.releases).map((id) => api.del("releases", id)), "Everything is closed.");
      })),
    Object.entries(KINDS).map(([kind, name]) => {
      const list = ids.filter((id) => data.items[id].kind === kind);
      return list.length > 0 && h("section", {}, h("h2", {}, name), list.map((id) => {
        const [state, text] = describe(id);
        return h("div", { class: "p-manage" },
          h("div", { class: "p-line" }, h("a", { class: "p-title", href: `materials.html#${id}` }, data.items[id].title), h("span", { class: `p-tag p-tag-${state}` }, text),
            h("span", { class: "p-row" },
              state !== "open" && button("Open now", () => change([api.put("releases", id, { ...rel(id), all: { open: new Date(), close: null } })], `${data.items[id].title} is open to everyone.`)),
              state !== "locked" && button("Close", () => change([api.del("releases", id)], `${data.items[id].title} is closed.`)))),
          scheduler(id));
      }));
    }),
    ids.length === 0 && h("p", {}, "There is no content for this week. Use the Content tab to add the course.")];
}

// ---------------------------------------------------------------- lab times
function labDay(labWeek, day) {
  const d = new Date(`${data.term.firstMonday}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7 * (labWeek - 1 + (labWeek > data.term.breakAfter ? 1 : 0)) + day - 1);
  return d.toISOString().slice(0, 10);
}
const realLabs = () => byOrder().filter((id) => /^lab-\d+$/.test(id));
let lab = "lab-01";
function labsTab() {
  const labs = realLabs();
  if (!labs.length) return h("p", {}, "Add the course content first, on the Content tab.");
  if (!labs.includes(lab)) lab = labs[0];
  const pick = h("select", { onchange: () => { lab = pick.value; draw(); } }, labs.map((id) => h("option", { value: id, selected: id === lab }, data.items[id].title)));
  const r = rel(lab), L = data.items[lab];
  const rows = sectionIds().map((s) => {
    const w = r.sections[s], d = data.sections[s];
    return { s, on: h("input", { type: "checkbox", checked: !!w, "aria-label": `Open for section ${s}` }),
      day: h("input", { type: "date", value: w ? tz.day(w.open) : labDay(L.week, d.day), "aria-label": `Date for section ${s}` }),
      from: h("input", { type: "time", value: w ? tz.time(w.open) : d.start, "aria-label": `Start for section ${s}` }),
      to: h("input", { type: "time", value: w?.close ? tz.time(w.close) : d.end, "aria-label": `End for section ${s}` }),
      stay: h("input", { type: "checkbox", checked: !!w && !w.close, "aria-label": `Stay open after lab for section ${s}` }) };
  });
  const first = h("input", { type: "date", value: data.term.firstMonday }), brk = h("input", { type: "number", min: "1", max: "15", value: String(data.term.breakAfter) });
  const keep = h("input", { type: "checkbox", id: "keep-all" });
  const srows = sectionIds().map((s) => ({ s,
    day: h("select", { "aria-label": `Day for section ${s}` }, DAYS.map((n, i) => h("option", { value: String(i), selected: i === data.sections[s].day }, n))),
    start: h("input", { type: "time", value: data.sections[s].start, "aria-label": `Usual start for section ${s}` }),
    end: h("input", { type: "time", value: data.sections[s].end, "aria-label": `Usual end for section ${s}` }) }));
  const readSections = () => Object.fromEntries(srows.map((x) => [x.s, { day: Number(x.day.value), start: x.start.value, end: x.end.value }]));
  const checkSections = (list) => Object.entries(list).find(([, x]) => !x.start || !x.end || x.start >= x.end)?.[0];
  const add = h("input", { type: "text", size: "6" });
  return [
    h("p", {}, "Each section sees a lab only in its own time. TAs can always open every lab. Times are Albuquerque time."),
    field("Lab", pick, "pick-lab"),
    h("div", { class: "p-scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Open", "Section", "Date", "From", "To", "Stay open after lab"].map((t) => h("th", {}, t)))),
      h("tbody", {}, rows.map((x) => h("tr", {}, h("td", {}, x.on), h("td", {}, x.s), h("td", {}, x.day), h("td", {}, x.from), h("td", {}, x.to), h("td", {}, x.stay)))))),
    h("div", { class: "p-row" },
      button(`Save times for ${L.title.split(":")[0]}`, async () => {
        const sections = {};
        for (const x of rows) {
          if (!x.on.checked) continue;
          if (!x.day.value || !x.from.value || !x.to.value) return say("bad", `Section ${x.s} needs a date and two times.`);
          const open = tz.make(x.day.value, x.from.value), close = tz.make(x.day.value, x.to.value);
          if (close <= open) return say("bad", `Section ${x.s}: the end must be after the start.`);
          sections[x.s] = { open, close: x.stay.checked ? null : close };
        }
        await change([api.put("releases", lab, { ...r, sections })], "Lab times saved.");
      }, true),
      button("Open to every section now", () => change([api.put("releases", lab, { ...r, all: { open: new Date(), close: null } })], "The lab is open to everyone.")),
      button("Close this lab", () => change([api.del("releases", lab)], "The lab is closed and its times are cleared."))),
    r.all && h("p", { class: "p-note p-info" }, `This lab also has a date for everyone: ${describe(lab)[1]}. That comes before the section times. Press “Close this lab” to clear both.`),

    h("h2", {}, "Fill in the whole semester"),
    h("p", {}, "Sets the times of every lab from the weekly plan below. You can still change any single lab afterwards."),
    h("div", { class: "p-scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Section", "Day", "From", "To", ""].map((t) => h("th", {}, t)))),
      h("tbody", {}, srows.map((x) => h("tr", {}, h("td", {}, x.s), h("td", {}, x.day), h("td", {}, x.start), h("td", {}, x.end),
        h("td", {}, button("Remove", async () => {
          const n = Object.values(data.roster).filter((p) => p.section === x.s).length;
          if (n) return say("bad", `Section ${x.s} still has ${n} students. Move or remove them first.`);
          const list = { ...data.sections }; delete list[x.s];
          await change([api.put("settings", "sections", { list })], `Section ${x.s} removed.`);
        }))))))),
    h("div", { class: "p-row p-end" }, field("New section number", add, "new-section"), button("Add section", async () => {
      const s = section(add.value);
      if (!/^\d{3}$/.test(s) || s === "000") return say("bad", "Type a section number such as 014.");
      if (data.sections[s]) return say("bad", `Section ${s} is already there.`);
      await change([api.put("settings", "sections", { list: { ...readSections(), [s]: { day: 1, start: "14:00", end: "16:45" } } })], `Section ${s} added.`);
    })),
    h("div", { class: "p-row p-end" }, field("First Monday of the term", first, "first-monday"), field("Break comes after week", brk, "break-after")),
    h("label", { class: "p-check", for: "keep-all" }, keep, " Keep each lab readable after its time ends"),
    h("div", { class: "p-row" },
      button("Save weekly plan only", async () => {
        const list = readSections(), wrong = checkSections(list);
        if (wrong) return say("bad", `Section ${wrong}: the end must be after the start.`);
        await change([api.put("settings", "sections", { list }), api.put("settings", "term", { firstMonday: first.value, breakAfter: Number(brk.value) })], "Weekly plan saved.");
      }),
      button("Fill in all labs", async () => {
        const list = readSections(), wrong = checkSections(list);
        if (wrong) return say("bad", `Section ${wrong}: the end must be after the start.`);
        if (!first.value || new Date(`${first.value}T12:00:00Z`).getUTCDay() !== 1) return say("bad", "The first day of the term must be a Monday.");
        if (!confirm("Replace the section times of labs 1 to 13?")) return;
        data.sections = list; data.term = { firstMonday: first.value, breakAfter: Number(brk.value) };
        const writes = [api.put("settings", "sections", { list }), api.put("settings", "term", data.term)];
        for (const id of labs.filter((i) => i !== "lab-14")) {
          const sections = Object.fromEntries(Object.entries(list).map(([s, x]) => {
            const day = labDay(data.items[id].week, x.day);
            return [s, { open: tz.make(day, x.start), close: keep.checked ? null : tz.make(day, x.end) }];
          }));
          writes.push(api.put("releases", id, { ...rel(id), sections }));
        }
        await change(writes, "All 13 labs have their times. Lab 14 is optional and stays closed.");
      }, true))];
}

// ---------------------------------------------------------------- students
function parseTable(rows) {
  const clean = rows.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean));
  const find = (r, re) => r.findIndex((c) => re.test(c));
  const USER = /^(user ?name|net ?id|unm ?(net)?id|login( ?id)?|sis login id|e-?mail.*)$/i, SECT = /^(section|sec\.?)( ?(number|no\.?|#))?$/i;
  const top = clean.findIndex((r) => find(r, USER) >= 0 && find(r, SECT) >= 0);
  if (top < 0) return { people: {}, problems: ["No row has both a “username” and a “section” heading. Add those two headings to the first row."] };
  const u = find(clean[top], USER), s = find(clean[top], SECT);
  const people = {}, problems = [];
  clean.slice(top + 1).forEach((r, i) => {
    const line = `Entry ${i + 1}`;
    if (!r[u] && !r[s]) return;
    const email = api.toEmail(r[u]), sec = section(r[s]);
    if (!r[u] || !api.validEmail(email)) problems.push(`${line}: “${r[u] || "blank"}” is not a username.`);
    else if (/^\d+$/.test(r[u])) problems.push(`${line}: ${r[u]} looks like an ID number. Use the username.`);
    else if (!data.sections[sec]) problems.push(`${line}: ${r[u]} is in section “${r[s] || "blank"}”, which is not on the Lab times tab.`);
    else if (people[email] && people[email].section !== sec) problems.push(`${line}: ${r[u]} appears in two sections.`);
    else people[email] = { section: sec };
  });
  return { people, problems };
}
function parseCsv(text) {
  return text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"')));
}
function peopleTab() {
  const file = h("input", { type: "file", accept: ".xlsx,.csv" }), preview = h("div", {});
  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      let rows = f.name.toLowerCase().endsWith(".csv") ? parseCsv(await f.text()) : await readXlsxFile(f);
      if (rows[0] && !Array.isArray(rows[0])) rows = rows[0].data;
      const { people, problems } = parseTable(rows);
      const n = Object.keys(people).length;
      const counts = Object.entries(Object.values(people).reduce((a, p) => ({ ...a, [p.section]: (a[p.section] || 0) + 1 }), {})).sort();
      const gone = Object.keys(data.roster).filter((e) => !people[e]);
      const adds = Object.entries(people).map(([e, p]) => api.put("roster", e, p));
      show(preview, h("div", { class: "p-card" },
        h("p", {}, h("strong", {}, `${n} students found.`), counts.map(([s, c]) => ` Section ${s}: ${c}.`)),
        problems.length > 0 && [h("p", {}, "These lines will be skipped:"), h("ul", {}, problems.slice(0, 30).map((p) => h("li", {}, p)))],
        n > 0 && h("div", { class: "p-row" },
          button("Add or update these students", () => change(adds, `${n} students saved.`), true),
          gone.length > 0 && button(`Replace the class list (removes ${gone.length})`, async () => {
            if (!confirm(`Remove ${gone.length} students who are not in this file? They lose access at once.`)) return;
            await change([...adds, ...gone.flatMap((e) => [api.del("roster", e), api.del("extras", e), ...(data.staff[e] ? [] : dropAccounts(e))])], `The class list now has ${n} students.`);
          }))));
    } catch (e) { show(preview, h("p", { class: "p-note p-bad" }, `Could not read that file. ${explain(e)}`)); }
  });
  const user = h("input", { type: "text", autocapitalize: "none", spellcheck: "false" });
  const sec = h("select", {}, sectionIds().map((s) => h("option", { value: s }, s)));
  const list = Object.entries(data.roster).sort((a, b) => a[1].section.localeCompare(b[1].section) || a[0].localeCompare(b[0]));

  const who = h("select", {}, list.map(([e, p]) => h("option", { value: e }, `${e.split("@")[0]} (${p.section})`)));
  const what = h("select", {}, byOrder().map((id) => h("option", { value: id }, data.items[id].title)));
  const d = h("input", { type: "date", value: tz.day(new Date()) }), a = h("input", { type: "time", value: "14:00" }), b = h("input", { type: "time", value: "16:45" });
  const d2 = h("input", { type: "date", value: d.value });
  d.addEventListener("change", () => { if (!d2.value || d2.value < d.value) d2.value = d.value; });
  const extraRows = Object.entries(data.extras).flatMap(([e, x]) => Object.entries(x.items || {}).map(([id, w]) => [e, id, w]));
  return [
    h("p", {}, "Upload an Excel file with two columns, ", h("strong", {}, "username"), " and ", h("strong", {}, "section"), ". Other columns are ignored and never leave your computer. ", h("a", { href: "assets/class-list-template.xlsx", download: true }, "Download a template"), "."),
    field("Excel (.xlsx) or .csv file", file, "class-file"), preview,
    accountBox(list.map(([email, p]) => ({ email, section: p.section })), "students"),
    h("h2", {}, "Add one student"),
    h("div", { class: "p-row p-end" }, field("UNM username", user, "one-user"), field("Section", sec, "one-section"),
      button("Add", async () => {
        const email = api.toEmail(user.value);
        if (!user.value.trim() || !api.validEmail(email)) return say("bad", "Type a UNM username.");
        await change([api.put("roster", email, { section: sec.value })], `${email} is in section ${sec.value}.`);
      }, true)),
    h("h2", {}, "Make-up or extra time"),
    h("p", {}, "Gives one student one item at a time you choose. Other students cannot see this."),
    list.length > 0 && data.items && h("div", { class: "p-row p-end" }, field("Student", who, "ex-who"), field("Item", what, "ex-what"), field("From date", d, "ex-d"), field("From time", a, "ex-a"), field("To date", d2, "ex-d2"), field("To time", b, "ex-b"),
      button("Give access", async () => {
        if (![d, a, d2, b].every((x) => x.value)) return say("bad", "Fill in both dates and both times.");
        const w = { open: tz.make(d.value, a.value), close: tz.make(d2.value, b.value) };
        if (!(w.close > w.open)) return say("bad", "The end must be after the start.");
        await change([api.put("extras", who.value, { items: { ...(data.extras[who.value]?.items || {}), [what.value]: w } })], "Access saved.");
      }, true)),
    extraRows.length > 0 && h("ul", {}, extraRows.map(([e, id, w]) => h("li", {}, `${e.split("@")[0]}: ${data.items[id]?.title || id}, ${tz.text(w.open)} to ${tz.text(w.close)} `, button("Remove", () => {
      const items = { ...data.extras[e].items }; delete items[id];
      return change([Object.keys(items).length ? api.put("extras", e, { items }) : api.del("extras", e)], "Removed.");
    })))),
    h("h2", {}, `Class list (${list.length})`),
    h("div", { class: "p-scroll p-tall" }, h("table", {}, h("thead", {}, h("tr", {}, ["Username", "Section", "Account", ""].map((t) => h("th", {}, t)))),
      h("tbody", {}, list.map(([e, p]) => h("tr", {}, h("td", {}, nameOf(e)), h("td", {}, p.section), h("td", {}, accountState(e)),
        h("td", { class: "p-row" }, accountsOf(e).length > 0 && newPassword({ email: e, section: p.section }), accountsOf(e).length === 0 && button("Create account", () => makeAccounts([{ email: e, section: p.section }])), button("Remove", () => change([api.del("roster", e), api.del("extras", e), ...(data.staff[e] ? [] : dropAccounts(e))], `${e} was removed.`))))))))];
}

// ---------------------------------------------------------------- TAs
function staffTab() {
  const user = h("input", { type: "text", autocapitalize: "none", spellcheck: "false" });
  return [
    h("p", {}, "TAs can open every lab at any time. They see other materials when students do, or earlier if you allow it for an item."),
    h("div", { class: "p-row p-end" }, field("UNM username", user, "ta-user"), button("Add TA", async () => {
      const email = api.toEmail(user.value);
      if (!user.value.trim() || !api.validEmail(email)) return say("bad", "Type a UNM username.");
      await change([api.put("staff", email, { role: "ta" })], `${email} is now a TA.`);
    }, true)),
    h("ul", { class: "p-list" }, Object.keys(data.staff).sort().map((e) => h("li", { class: "p-line" }, h("span", { class: "p-title" }, e), h("span", { class: "p-tag" }, accountState(e)), h("span", { class: "p-row" }, accountsOf(e).length > 0 && newPassword({ email: e, section: "TA" }), accountsOf(e).length === 0 && button("Create account", () => makeAccounts([{ email: e, section: "TA" }])), button("Remove", () => change([api.del("staff", e), ...(data.roster[e] ? [] : dropAccounts(e))], `${e} is no longer a TA.`)))))),
    Object.keys(data.staff).length === 0 && h("p", {}, "No TAs yet."),
    accountBox(Object.keys(data.staff).sort().map((email) => ({ email, section: "TA" })), "TAs")];
}

// ---------------------------------------------------------------- content
function contentTab() {
  const file = h("input", { type: "file", accept: ".json" }), out = h("div", {});
  file.addEventListener("change", async () => {
    try {
      const pack = JSON.parse(await file.files[0].text());
      if (!Array.isArray(pack.items) || !pack.items.every((x) => /^[a-z0-9-]+$/.test(x.id) && x.html && KINDS[x.kind])) throw new Error("This is not a course-content.json file.");
      const old = Object.keys(data.items).filter((id) => !pack.items.some((x) => x.id === id));
      show(out, h("div", { class: "p-card" }, h("p", {}, h("strong", {}, `${pack.items.length} pages`), ` made on ${pack.made}.`, old.length > 0 && ` ${old.length} old pages will be removed.`), h("p", {}, "This does not open anything to students, and it keeps your dates."),
        button("Upload to the course", async () => {
          for (let i = 0; i < pack.items.length; i += 5) {
            say("info", `Uploading ${Math.min(i + 5, pack.items.length)} of ${pack.items.length}…`);
            await api.save(pack.items.slice(i, i + 5).flatMap((x) => [
              api.put("content", x.id, { kind: x.kind, html: x.html, files: JSON.stringify(x.files || []) }),
              api.put("items", x.id, { title: x.title, kind: x.kind, week: x.week, order: x.order })]));
          }
          await change(old.flatMap((id) => [api.del("content", id), api.del("items", id), api.del("releases", id)]), `${pack.items.length} pages are in the course.`);
        }, true)));
    } catch (e) { show(out, h("p", { class: "p-note p-bad" }, explain(e))); }
  });
  return [h("p", {}, `The course holds ${Object.keys(data.items).length} pages. To add or replace them, choose the file `, h("code", {}, "course-content.json"), "."), field("Content file", file, "content-file"), out];
}

function draw() {
  const body = { open: openTab, labs: labsTab, people: peopleTab, staff: staffTab, content: contentTab }[tab]();
  show(box,
    h("div", { class: "p-bar" }, h("span", {}, h("strong", {}, "Instructor")), h("span", { class: "p-row" }, h("a", { class: "md-button", href: "materials.html" }, "See the materials"), button("Sign out", () => { api.signOut(); location.href = "materials.html"; }))),
    data.isNew && h("div", { class: "p-card" }, h("h2", {}, "First-time setup"), h("p", {}, `Adds sections ${Object.keys(DEFAULT_SECTIONS).sort().join(", ")} and the TAs ${START_TAS.join(" and ")}. You can change all of it later.`),
      button("Set up the course", () => change([api.put("settings", "sections", { list: DEFAULT_SECTIONS }), api.put("settings", "term", data.term), ...START_TAS.map((u) => api.put("staff", api.toEmail(u), { role: "ta" }))], "The course is set up. Next: the Content tab."), true)),
    h("nav", { class: "p-tabs", "aria-label": "Course management" }, Object.entries(TABS).map(([k, t]) => h("button", { type: "button", "aria-current": k === tab ? "page" : null, onclick: async () => { tab = k; say("info", "Loading…"); try { await reload(); show(msg); } catch (e) { say("bad", explain(e)); } if (tab === k) draw(); } }, t))),
    msg, h("div", { class: "p-panel" }, body));
}

(async () => {
  if (!box) return;
  try {
    cfg = await api.loadConfig();
    tz = zoned(cfg.timeZone);
    if (!api.isConfigured()) return show(box, h("p", { class: "p-note p-info" }, "Sign-in is not connected yet. Follow the setup guide."));
    const s = await api.resume();
    if (!s) return show(box, h("p", { class: "p-note p-info" }, h("a", { href: "materials.html" }, "Sign in"), " as the instructor first, then open this page again."));
    if (s.address !== cfg.instructor || !s.verified) return show(box, h("p", { class: "p-note p-info" }, "This page is for the instructor. ", h("a", { href: "materials.html" }, "Go to the course materials"), "."));
    await reload();
    draw();
  } catch (e) { show(box, h("p", { class: "p-note p-bad" }, explain(e))); }
})();
