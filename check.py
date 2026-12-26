#!/usr/bin/env python3
"""ECE 131L program checker.

    python3 check.py labs/lab04/integer_range.c     check one program
    python3 check.py labs/lab04                     check every program in a lab
    python3 check.py --list labs/lab04              show the test cases, run nothing

The checker compiles your program, runs it with sample input, and looks for the
numbers and words the assignment asks for. It does not care about your exact
prompts, spacing, or capital letters.
"""
import json, os, platform, re, shutil, subprocess, sys, tempfile
from pathlib import Path

NUMBER = re.compile(r"(?<![\w.])-?\d+(?:\.\d+)?|(?<=[\w.])\d+(?:\.\d+)?")
WARN = ["-Wall", "-Wextra", "-std=c11", "-g"]
SAFE = ["-fsanitize=address,undefined", "-fno-omit-frame-pointer"]


def compiler():
    for name in (os.environ.get("CC"), "gcc", "clang", "cc"):
        if name and shutil.which(name):
            return name
    sys.exit("No C compiler found. See the setup page of the course site.")


def build(source, exe, extra):
    cc = compiler()
    files = [str(source)] + [str(source.parent / f) for f in extra]
    base = [cc, *WARN, *files, "-o", str(exe)]
    safe = subprocess.run([*base, *SAFE, "-lm"], capture_output=True, text=True)
    if safe.returncode == 0:
        return safe
    return subprocess.run([*base, "-lm"], capture_output=True, text=True)


def missing(expected, output):
    """Return the expected items that are not in the output."""
    numbers = [float(n) for n in NUMBER.findall(output)]
    text = re.sub(r"\s+", " ", output).lower()
    gone = []
    for item in expected:
        if isinstance(item, (int, float)):
            tol = 0.006 if isinstance(item, float) else 1e-9
            hit = next((i for i, n in enumerate(numbers) if abs(n - item) <= tol), None)
            if hit is None:
                gone.append(item)
            else:
                numbers.pop(hit)
        else:
            want = re.sub(r"\s+", " ", item).lower()
            if want not in text:
                gone.append(item)
    return gone


def run_case(exe, case):
    problems = []
    with tempfile.TemporaryDirectory() as tmp:
        for name, content in case.get("files", {}).items():
            Path(tmp, name).write_text(content)
        env = dict(os.environ)
        leaks = 1 if platform.system() == "Linux" else 0
        env["ASAN_OPTIONS"] = f"detect_leaks={leaks}:exitcode=99"
        env["UBSAN_OPTIONS"] = "halt_on_error=1:exitcode=98"
        try:
            p = subprocess.run([str(exe), *case.get("args", [])], input=case.get("stdin", ""),
                               capture_output=True, text=True, errors="replace",
                               timeout=5, cwd=tmp, env=env)
        except subprocess.TimeoutExpired:
            return ["The program did not finish in 5 seconds. Look for a loop that never ends,"
                    " or a scanf that waits for input the test does not provide."], ""
        out, err = p.stdout, p.stderr
        if "LeakSanitizer" in err:
            problems.append("Memory leak: something you got from malloc was never freed.")
        elif "AddressSanitizer" in err:
            kind = re.search(r"AddressSanitizer: ([\w-]+)", err)
            where = re.search(r"#\d+ .* in \w+ .*?([\w.]+\.c:\d+)", err)
            problems.append(f"Memory error ({kind.group(1) if kind else 'unknown'})"
                            + (f" at {where.group(1)}" if where else "") +
                            ". A common cause is an array index that is too large.")
        elif "runtime error" in err:
            line = next(x for x in err.splitlines() if "runtime error" in x)
            problems.append("Undefined behavior: " + line.split("/")[-1])
        elif p.returncode < 0:
            problems.append(f"The program crashed (signal {-p.returncode}).")
        want = case.get("exit")
        if not problems and want == "nonzero" and p.returncode == 0:
            problems.append("For bad input, main should return 1 (it returned 0).")
        if not problems and want == 0 and p.returncode != 0:
            problems.append(f"main should return 0 here (it returned {p.returncode}).")
        for item in missing(case.get("expect", []), out + err):
            problems.append(f"Expected to see: {item}")
        for word in case.get("forbid", []):
            if word.lower() in out.lower():
                problems.append(f"Should not print: {word}")
        for name, items in case.get("out_files", {}).items():
            f = Path(tmp, name)
            if not f.exists():
                problems.append(f"The program did not create the file {name}.")
            else:
                for item in missing(items, f.read_text(errors="replace")):
                    problems.append(f"Expected in {name}: {item}")
        return problems, out


def check(source, spec):
    print(f"\n=== {source} ===")
    if not source.exists():
        print("  File not found. Check the name and the folder.")
        return 0, len(spec["cases"])
    with tempfile.TemporaryDirectory() as tmp:
        exe = Path(tmp, "program")
        r = build(source, exe, spec.get("extra_sources", []))
        if r.returncode != 0:
            print("  It does not compile yet. Fix the FIRST error, then try again:\n")
            print("\n".join("    " + x for x in r.stderr.splitlines()[:12]))
            return 0, len(spec["cases"])
        if "warning:" in r.stderr:
            print("  Compiles, with warnings (read them, they often point at real bugs):")
            print("\n".join("    " + x for x in r.stderr.splitlines() if "warning:" in x))
        ok = 0
        for case in spec["cases"]:
            problems, out = run_case(exe, case)
            if problems:
                print(f"  [NOT YET] {case['name']}")
                for item in problems[:6]:
                    print(f"      {item}")
                if case.get("stdin"):
                    print("      Input used: " + " | ".join(case["stdin"].split("\n")).strip(" |"))
                if out:
                    print("      Your output:")
                    print("\n".join("        " + x for x in out.splitlines()[:12]))
            else:
                ok += 1
                print(f"  [PASS] {case['name']}")
        print(f"  {ok} of {len(spec['cases'])} tests pass.")
        return ok, len(spec["cases"])


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    done = total = 0
    for arg in args:
        path = Path(arg)
        folder = path if path.is_dir() else path.parent
        spec_file = folder / "tests.json"
        if not spec_file.exists():
            sys.exit(f"No tests.json in {folder}. Run this from the top folder of the course repository.")
        specs = json.loads(spec_file.read_text())
        names = list(specs) if path.is_dir() else [path.name]
        for name in names:
            if name not in specs:
                sys.exit(f"{name} has no tests. This folder has tests for: {', '.join(specs)}")
            if "--list" in sys.argv:
                print(f"\n{folder / name}")
                for c in specs[name]["cases"]:
                    print(f"  - {c['name']}: expects {c.get('expect', [])}")
                continue
            a, b = check(folder / name, specs[name])
            done, total = done + a, total + b
    if "--list" not in sys.argv:
        print(f"\nTotal: {done} of {total} tests pass.")
        sys.exit(0 if done == total else 1)


if __name__ == "__main__":
    main()
