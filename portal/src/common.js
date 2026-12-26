export const KINDS = { week: "Weekly lessons", lab: "Labs", homework: "Homework", project: "Project", exam: "Exams", help: "Help" };

// h("div", {class: "x", onclick: f}, "text", child) builds an element. Text is never read as HTML.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && !["list", "form", "class"].includes(k) && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
export const show = (box, ...kids) => box.replaceChildren(...kids.flat(9).filter(Boolean));

export function explain(e) {
  const m = String(e?.message || e);
  const table = [
    [/INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND/, "The username or password is not right. If you forgot your password, ask the instructor for a new starting password."],
    [/TOO_MANY_ATTEMPTS|EXCEED|QUOTA/i, "Too many tries for now. Wait a few minutes, then try again."],
    [/TOO_OLD|TOKEN_EXPIRED|INVALID_ID_TOKEN/, "Please sign out, sign in again, and then change your password."],
    [/WEAK_PASSWORD/, "Choose a longer password."],
    [/USER_DISABLED/, "This account is turned off. Ask the instructor."],
    [/INVALID_EMAIL|MISSING_EMAIL/, "That does not look like a UNM username."],
    [/OPERATION_NOT_ALLOWED|PASSWORD_LOGIN_DISABLED|CONFIGURATION_NOT_FOUND/, "Email and password sign-in is not turned on in Firebase yet (setup step 3)."],
    [/API.key/i, "The Firebase key in portal-config.json is not right."],
    [/PERMISSION|permission/, "You do not have access to this right now."],
    [/fetch|NetworkError|Load failed/i, "No connection. Check your internet and try again."],
  ];
  return table.find(([re]) => re.test(m))?.[1] || m;
}

// ---- dates, always in the course time zone, wherever the computer is
export function zoned(tz) {
  const parts = (d) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map((p) => [p.type, p.value]));
  return {
    // "2027-02-01" + "14:00" in the course time zone -> Date
    make(day, time) {
      const want = Date.parse(`${day}T${time}:00Z`);
      let t = want;
      for (let i = 0; i < 3; i++) {
        const p = parts(new Date(t));
        t += want - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
      }
      return new Date(t);
    },
    day: (d) => { const p = parts(d); return `${p.year}-${p.month}-${p.day}`; },
    time: (d) => { const p = parts(d); return `${p.hour}:${p.minute}`; },
    text: (d) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d),
  };
}
export const isOpen = (w, now = new Date()) => !!w && w.open <= now && (!w.close || now < w.close);

// What one person can see of one item. The database makes the real decision; this only draws it.
export function windowFor(id, item, rel, who, extras) {
  if (who.role === "instructor" || (who.role === "ta" && (item.kind === "lab" || rel?.taPreview))) return { state: "staff" };
  const list = [rel?.all, who.role === "student" && rel?.sections?.[who.section], who.role === "student" && extras?.items?.[id]].filter(Boolean);
  const now = new Date();
  const open = list.find((w) => isOpen(w, now));
  if (open) return { state: "open", close: list.some((w) => isOpen(w, now) && !w.close) ? null : open.close };
  const next = list.filter((w) => w.open > now).sort((a, b) => a.open - b.open)[0];
  if (next) return { state: "later", open: next.open };
  return { state: list.length ? "closed" : "locked" };
}
