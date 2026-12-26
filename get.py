#!/usr/bin/env python3
"""Gets course files that are open to you, into this folder.

    python3 get.py              show what is open now
    python3 get.py lab-03       get the files for lab 3
    python3 get.py all          get everything that is open

You sign in with the same username and password as on the course website.
A file you already have is never replaced.
"""
import getpass, json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CFG = json.loads((ROOT / "docs" / "portal-config.json").read_text(encoding="utf-8-sig"))


def web(url, body=None, token=None, soft=False):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):
            return None
        try:
            text = json.load(e)["error"]["message"]
        except (ValueError, KeyError, TypeError):
            text = f"error {e.code}"
        if "INVALID" in text or "NOT_FOUND" in text:
            if soft:
                return None
            sys.exit("The username or password is not right.")
        sys.exit("The course server answered: " + text)
    except urllib.error.URLError as e:
        sys.exit(f"No connection: {e.reason}")


def value(v):
    if "mapValue" in v:
        return {k: value(x) for k, x in v["mapValue"].get("fields", {}).items()}
    if "timestampValue" in v:
        return datetime.fromisoformat(v["timestampValue"][:19]).replace(tzinfo=timezone.utc)
    if "integerValue" in v:
        return int(v["integerValue"])
    if "nullValue" in v:
        return None
    return next(iter(v.values()))


class Course:
    def __init__(self, user, password):
        self.email = user if "@" in user else f"{user}@{CFG['emailDomain']}"
        base = CFG.get("authBase", "https://identitytoolkit.googleapis.com")
        self.base = (CFG.get("dbBase", "https://firestore.googleapis.com")
                     + f"/v1/projects/{CFG['projectId']}/databases/(default)/documents/")
        own = "@" + CFG["emailDomain"]
        name = self.email[:-len(own)] if self.email.endswith(own) else self.email.replace("@", "_at_")
        tries = [f"{name}.{n}@{CFG['projectId']}.firebaseapp.com" for n in range(1, 7)]
        if self.email == CFG["instructor"]:
            tries = [self.email]
        for address in tries:
            r = web(f"{base}/v1/accounts:signInWithPassword?key={CFG['apiKey']}",
                    {"email": address, "password": password, "returnSecureToken": True}, soft=True)
            if not r:
                continue
            self.token = r["idToken"]
            if self.email == CFG["instructor"]:
                return
            login = self.doc("logins/" + r["localId"])
            if login:
                self.email = login["email"]
                if not login.get("changed"):
                    sys.exit("First sign in on the course website and choose your own password. Then run this again.")
                return
        sys.exit("The username or password is not right. If you forgot it, ask the instructor for a new starting password.")

    def doc(self, path):
        r = web(self.base + urllib.parse.quote(path), token=self.token)
        return {k: value(v) for k, v in r.get("fields", {}).items()} if r else None

    def every(self, name):
        out, page = {}, ""
        while True:
            r = web(f"{self.base}{name}?pageSize=300&pageToken={urllib.parse.quote(page)}", token=self.token)
            if r is None:
                sys.exit("You are signed in, but not on the class list. Ask the instructor.")
            for d in r.get("documents", []):
                out[d["name"].split("/")[-1]] = {k: value(v) for k, v in d.get("fields", {}).items()}
            page = r.get("nextPageToken", "")
            if not page:
                return out


def is_open(w):
    now = datetime.now(timezone.utc)
    return bool(w) and w["open"] <= now and (w["close"] is None or now < w["close"])


def open_items(course):
    items, releases = course.every("items"), course.every("releases")
    if course.email == CFG["instructor"]:
        return items, set(items)
    ta = course.doc("staff/" + course.email)
    me = course.doc("roster/" + course.email) or {}
    extra = (course.doc("extras/" + course.email) or {}).get("items", {})
    can = set()
    for i, item in items.items():
        r = releases.get(i, {})
        if (is_open(r.get("all")) or (ta and (item["kind"] == "lab" or r.get("taPreview")))
                or is_open(r.get("sections", {}).get(me.get("section"))) or is_open(extra.get(i))):
            can.add(i)
    return items, can


def main():
    if "-h" in sys.argv or "--help" in sys.argv:
        sys.exit(__doc__)
    if "PASTE" in CFG["projectId"] + CFG["apiKey"]:
        sys.exit("Course sign-in is not set up yet.")
    user = os.environ.get("ECE131L_USER") or input("UNM username: ").strip().lower()
    course = Course(user, os.environ.get("ECE131L_PASSWORD") or getpass.getpass("Password for the course site: "))
    items, can = open_items(course)
    order = sorted(items, key=lambda i: items[i]["order"])
    wanted = sys.argv[1:]
    if not wanted:
        print("\nOpen to you now:" if can else "\nNothing is open to you right now.")
        for i in order:
            if i in can:
                print(f"  {i:18}{items[i]['title']}")
        return
    if wanted == ["all"]:
        wanted = [i for i in order if i in can]
    for i in wanted:
        page = course.doc("content/" + i) if i in items else None
        if page is None:
            print(f"{i}: " + ("not open to you right now" if i in items else "no such item. Run  python3 get.py  to see the names"))
            continue
        files = json.loads(page.get("files") or "[]")
        for f in files:
            target = (ROOT / f["path"]).resolve()
            if ROOT not in target.parents:
                continue
            if target.exists():
                print(f"  kept yours  {f['path']}")
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(f["text"], encoding="utf-8", newline="\n")
            print(f"  new         {f['path']}")
        print(f"{i}: " + ("done" if files else "this page has no files; read it on the website"))


if __name__ == "__main__":
    main()
