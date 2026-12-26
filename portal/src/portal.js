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
  const first = h("button", { class: "md-button", type: "button" }, "First time or forgot password");
  const busy = (b) => { go.disabled = first.disabled = b; };

  const form = h("form", { class: "p-card p-signin", onsubmit: async (ev) => {
    ev.preventDefault();
    busy(true);
    try {
      const s = await api.signIn(user.value, pass.value, stay.checked);
      if (!s.verified) {
        api.signOut();
        show(out, note("info", "One more step. We sent a link to ", h("strong", {}, s.email), ". Open it to confirm your email, then sign in again."));
      } else await start();
    } catch (e) { show(out, note("bad", explain(e))); }
    busy(false);
  } },
  h("h2", {}, "Sign in"),
  h("p", {}, "Lessons, labs, and homework open here as the course moves along."),
  h("label", { for: "p-user" }, "UNM username"), user,
  h("p", { class: "p-hint" }, `The part of your UNM email before @${cfg.emailDomain}`),
  h("label", { for: "p-pass" }, "Password for this site"), pass,
  h("label", { class: "p-check", for: "p-stay" }, stay, " Keep me signed in. Not on a lab computer."),
  h("div", { class: "p-row" }, go, first), out,
  h("p", { class: "p-hint" }, "This is not your UNM password. Please choose a different one."));

  first.addEventListener("click", async () => {
    if (!user.value.trim()) { show(out, note("bad", "Type your UNM username first.")); user.focus(); return; }
    busy(true);
    try {
      const email = await api.sendPasswordLink(user.value);
      show(out, note("good", "Check ", h("strong", {}, email), ". Open the link in the message, choose a password, then come back and sign in. If it is not there in a few minutes, look in Junk."));
    } catch (e) { show(out, note("bad", explain(e))); }
    busy(false);
  });
  show(box, message && note("info", message), form);
}

async function whoAmI(email) {
  if (email === cfg.instructor) return { role: "instructor", email };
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
  if (!who || who.role === "none") return;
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
  who = await whoAmI(s.email);
  if (who.role === "none") {
    show(box, bar(), note("info", `You are signed in as ${s.email}, but this address is not on the class list. Ask the instructor to add you, then reload this page.`));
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
