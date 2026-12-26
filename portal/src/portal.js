// The "Course materials" page: sign in, see what is open, read it, download files.
import { zipSync, strToU8 } from "fflate";
import * as api from "./api.js";
import { KINDS, h, show, explain, zoned, windowFor } from "./common.js";

const box = document.getElementById("portal");
let cfg, tz, who, items, releases, extras, timer;

const note = (kind, ...t) => h("p", { class: `p-note p-${kind}`, role: kind === "bad" ? "alert" : "status" }, ...t);

function signInCard(message) {
  clearInterval(timer);
  const out = h("div", {});
  const user = h("input", { id: "p-user", name: "username", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true });
  const pass = h("input", { id: "p-pass", name: "password", type: "password", autocomplete: "current-password", required: true });
  const stay = h("input", { id: "p-stay", type: "checkbox" });
  const go = h("button", { class: "md-button md-button--primary", type: "submit" }, "Sign in");
  const form = h("form", { class: "p-card p-signin", onsubmit: async (ev) => {
    ev.preventDefault();
    go.disabled = true;
    show(out, note("info", "Signing in…"));
    try {
      const s = await api.signIn(user.value, pass.value, stay.checked);
      if (s.address === cfg.instructor && !s.verified) {
        api.signOut();
        show(out, note("info", "Your email is not confirmed yet. Open the link sent to ", h("strong", {}, s.address), ", or make one yourself (website guide, step 5), then sign in again."));
      } else await start();
    } catch (e) { show(out, note("bad", explain(e))); }
    go.disabled = false;
  } },
  h("h2", {}, "Sign in"),
  h("p", {}, "Lessons, labs, and homework open here as the course moves along."),
  h("label", { for: "p-user" }, "UNM username"), user,
  h("p", { class: "p-hint" }, `The part of your UNM email before @${cfg.emailDomain}`),
  h("label", { for: "p-pass" }, "Password for this site"), pass,
  h("label", { class: "p-check", for: "p-stay" }, stay, " Keep me signed in. Not on a lab computer."),
  h("div", { class: "p-row" }, go), out,
  h("p", { class: "p-hint" }, h("strong", {}, "First time?"), " Use the starting password from your instructor or TA. You will choose your own next. ",
    h("strong", {}, "Forgot your password?"), " Ask the instructor for a new starting password."));
  show(box, message && note("info", message), form);
}

function passwordCard(first) {
  const out = h("div", {});
  const one = h("input", { id: "p-new", type: "password", autocomplete: "new-password", required: true, minlength: "10" });
  const two = h("input", { id: "p-new2", type: "password", autocomplete: "new-password", required: true });
  const go = h("button", { class: "md-button md-button--primary", type: "submit" }, "Save my password");
  const form = h("form", { class: "p-card p-signin", onsubmit: async (ev) => {
    ev.preventDefault();
    if (one.value.length < 10) return show(out, note("bad", "Use at least 10 characters."));
    if (one.value !== two.value) return show(out, note("bad", "The two passwords are not the same."));
    if (/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/.test(one.value)) return show(out, note("bad", "That looks like a starting password. Choose a new one of your own."));
    go.disabled = true;
    try {
      await api.choosePassword(one.value);
      if (first) {
        const mine = await api.getDoc("logins", (await api.resume()).uid);
        await api.save([api.put("logins", (await api.resume()).uid, { ...mine, changed: true })]);
      }
      await start();
      box.prepend(note("good", "Your new password is saved."));
    } catch (e) { show(out, note("bad", explain(e))); go.disabled = false; }
  } },
  h("h2", {}, first ? "Welcome! Choose your own password" : "Change your password"),
  h("p", {}, first ? "The starting password works only until you do this." : "Use it the next time you sign in, also in the codespace."),
  h("label", { for: "p-new" }, "New password"), one,
  h("p", { class: "p-hint" }, "At least 10 characters. Three or four unrelated words work well. Do not use your UNM password."),
  h("label", { for: "p-new2" }, "Type it again"), two,
  h("div", { class: "p-row" }, go, h("button", { class: "md-button", type: "button", onclick: () => { if (first) { api.signOut(); signInCard(); } else route(); } }, first ? "Not now, sign out" : "Cancel")), out);
  show(box, form);
  one.focus();
}

async function whoAmI(s) {
  if (s.address === cfg.instructor) return s.verified ? { role: "instructor", email: s.address } : { role: "none", email: s.address };
  const login = await api.getDoc("logins", s.uid);
  if (!login) return { role: "gone", email: s.address };
  const email = login.email;
  if (!login.changed) return { role: "new", email };
  if (await api.getDoc("staff", email)) return { role: "ta", email };
  const r = await api.getDoc("roster", email);
  return r ? { role: "student", email, section: r.section } : { role: "none", email };
}

function bar() {
  const label = { instructor: "Instructor", ta: "Teaching assistant", student: `Section ${who.section}` }[who.role];
  return h("div", { class: "p-bar" },
    h("span", {}, h("strong", {}, who.email.split("@")[0]), label && ` · ${label}`),
    h("span", { class: "p-row" },
      who.role === "instructor" && h("a", { class: "md-button", href: "manage.html" }, "Manage the course"),
      who.role !== "none" && h("button", { class: "md-button", type: "button", onclick: () => passwordCard(false) }, "Change password"),
      h("button", { class: "md-button", type: "button", onclick: () => { api.signOut(); location.hash = ""; signInCard("You are signed out."); } }, "Sign out")));
}

function status(id) {
  const w = windowFor(id, items[id], releases[id], who, extras);
  const text = {
    staff: "Open to staff", open: w.close ? `Open until ${tz.text(w.close)}` : "Open",
    later: w.open && `Opens ${tz.text(w.open)}`, closed: "Closed", locked: "Not open yet",
  }[w.state];
  return { can: w.state === "staff" || w.state === "open", text, state: w.state };
}

function home() {
  document.title = "Course materials - ECE 131L";
  const ids = Object.keys(items).sort((a, b) => items[a].order - items[b].order);
  const groups = Object.entries(KINDS).map(([kind, name]) => {
    const mine = ids.filter((id) => items[id].kind === kind);
    if (!mine.length) return null;
    const n = mine.filter((id) => status(id).can).length;
    return h("section", {},
      h("h2", { id: `g-${kind}` }, name, h("span", { class: "p-count" }, `${n} of ${mine.length} open`)),
      h("ul", { class: "p-list" }, mine.map((id) => {
        const s = status(id);
        const body = [h("span", { class: "p-title" }, items[id].title), h("span", { class: `p-tag p-tag-${s.state}` }, s.text)];
        return h("li", {}, s.can ? h("a", { class: "p-item", href: `#${id}` }, body) : h("div", { class: "p-item p-off" }, body));
      })));
  });
  show(box, bar(), ids.length ? groups : note("info", who.role === "instructor" ? "No content yet. Open “Manage the course”, then the Content tab." : "Nothing has been added yet."));
}

function download(name, data) {
  const a = h("a", { href: URL.createObjectURL(new Blob([data])), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function fileBox(id, files) {
  return h("section", { class: "p-card p-files" },
    h("h2", {}, "Files"),
    h("p", {}, "In a codespace or a terminal, run this in the course folder. It never replaces a file you already have."),
    h("pre", {}, h("code", {}, `python3 get.py ${id}`)),
    h("p", {}, "Or download them here and unzip them in the course folder."),
    h("div", { class: "p-row" }, h("button", { class: "md-button md-button--primary", type: "button", onclick: () =>
      download(`${id}.zip`, zipSync(Object.fromEntries(files.map((f) => [f.path, strToU8(f.text)])))) }, `Download ${files.length} ${files.length === 1 ? "file" : "files"} (.zip)`)),
    h("details", {}, h("summary", {}, "What is inside"), h("ul", {}, files.map((f) => h("li", {}, h("code", {}, f.path))))));
}

async function page(id) {
  const back = h("a", { class: "p-back", href: "#" }, "All course materials");
  show(box, bar(), back, note("info", "Loading…"));
  let doc;
  try { doc = await api.getDoc("content", id); } catch (e) {
    show(box, bar(), back, note("info", e.denied ? `${items[id].title} is not open to you right now. ${status(id).text}.` : explain(e)));
    return;
  }
  if (location.hash.slice(1).split("/")[0] !== id) return;
  if (!doc) { show(box, bar(), back, note("bad", "This page has no content yet.")); return; }
  // Only the instructor can write content (see firestore.rules), so its HTML is trusted.
  const art = h("div", { class: "p-article" });
  art.innerHTML = doc.html;
  const files = JSON.parse(doc.files || "[]");
  for (const pre of art.querySelectorAll("pre")) {
    const b = h("button", { class: "p-copy", type: "button", onclick: async () => {
      try { await navigator.clipboard.writeText(pre.innerText); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
      setTimeout(() => { b.textContent = "Copy"; }, 1500);
    } }, "Copy");
    pre.parentElement.classList.add("p-code");
    pre.parentElement.append(b);
  }
  show(box, bar(), back, art, files.length > 0 && fileBox(id, files));
  document.title = `${items[id].title} - ECE 131L`;
  const spot = location.hash.split("/")[1];
  (spot && document.getElementById(spot) || box).scrollIntoView();
}

function route() {
  if (!who || who.role === "none" || who.role === "new") return;
  const id = location.hash.slice(1).split("/")[0];
  if (items[id]) page(id); else home();
}
async function load() {
  [items, releases] = await Promise.all([api.listDocs("items"), api.listDocs("releases")]);
  extras = who.role === "student" ? await api.getDoc("extras", who.email) : null;
}
async function start() {
  const s = await api.resume();
  if (!s) return signInCard(location.hash.length > 1 && "Sign in to open that page.");
  show(box, note("info", "Loading…"));
  who = await whoAmI(s);
  if (who.role === "new") return passwordCard(true);
  if (who.role === "gone") { who = null; api.signOut(); return signInCard("This account was replaced or removed. If you have a new starting password, use it here. If not, ask the instructor."); }
  if (who.role === "none") {
    show(box, bar(), note("info", `You are signed in as ${who.email.split("@")[0]}, but this account is not on the class list. Ask the instructor to add you, then reload this page.`));
    return;
  }
  await load();
  route();
  clearInterval(timer);
  timer = setInterval(async () => {
    if (document.hidden) return;
    try { await load(); } catch { return; }
    const id = location.hash.slice(1).split("/")[0];
    if (!items[id]) home();
    else if (!status(id).can) show(box, bar(), h("a", { class: "p-back", href: "#" }, "All course materials"), note("info", `${items[id].title} has closed.`));
  }, 120000);
}

if (box) {
  addEventListener("hashchange", route);
  (async () => {
    try {
      cfg = await api.loadConfig();
      tz = zoned(cfg.timeZone);
      if (!api.isConfigured()) show(box, note("info", "Course materials will open here soon. The instructor is still setting up sign-in."));
      else await start();
    } catch (e) { show(box, note("bad", explain(e))); }
  })();
}
