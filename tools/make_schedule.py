#!/usr/bin/env python3
"""Writes docs/schedule.md from course.json. For a new term, change the dates in
course.json and run:  python3 tools/make_schedule.py"""
import json
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOPICS = [
    "First programs", "Variables, types, input", "Decisions", "Loops", "Functions", "Arrays",
    "Two-dimensional arrays, review", "Exam 1, first pointers", "Pointers and functions",
    "Dynamic memory", "Strings", "Structures", "Files and larger programs",
    "Bits and device registers", "Linked lists, demos"]
READING = ["1, 2", "3", "5", "4", "7 (first part)", "6, 7 (arrays)", "6, 7 (2-D arrays)", "17, 10 (start)",
           "10", "16 (dynamic memory)", "9", "8", "14, 15", "11", "10 (linked lists)"]
QUIZZES = {2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 9: 7, 11: 8, 12: 9, 13: 10, 14: 11, 15: 12}


def fmt(d):
    return f"{d:%b} {d.day}"


def main():
    c = json.loads((ROOT / "course.json").read_text())
    start = date.fromisoformat(c["first_monday"])
    pause = c["break_after_week"]
    monday = lambda w: start + timedelta(weeks=w - 1 + (w > pause))
    hw = {}
    for n, w in c["homework_due_week"].items():
        hw.setdefault(w, []).append(n)
    rows = []
    for w in range(1, 16):
        first = monday(w)
        lab = "none" if w == 1 else "Project demos" if w == 15 else f"[Lab {w - 1}](materials.md#lab-{w - 1:02d})"
        due = [f"Quiz {QUIZZES[w]}"] if w in QUIZZES else []
        due += [f"[Homework {n}](materials.md#hw-{int(n):02d})" for n in hw.get(w, [])]
        due += [f"[Project](materials.md#project): {k.lower()}" for k, v in c["project_due_week"].items() if v == w]
        rows.append(f"| [{w}](materials.md#week-{w:02d}) | {fmt(first)} to {fmt(first + timedelta(days=4))} "
                    f"| {TOPICS[w - 1]} | {READING[w - 1]} | {lab} | {'; '.join(due) or 'nothing'} |")
        if w == pause:
            b = first + timedelta(weeks=1)
            rows.append(f"| | {fmt(b)} to {fmt(b + timedelta(days=4))} | **Break** | | | |")
    exam1 = monday(c["exam_1_week"]) + timedelta(days=1)
    notes = "\n".join(f"- **Week {w}:** {t}" for w, t in c["notes"].items())
    text = f"""# Schedule: {c['term']}

<!-- Written by tools/make_schedule.py. Edit course.json, not this file. -->

Quizzes and homework are due **Friday at 11:59 pm** of the week shown. Labs are done and checked during your lab.

- **Exam 1:** Tuesday, {exam1:%B} {exam1.day}, in class
- **Exam 2:** {c['exam_2']}

| Week | Dates | Topic | Kochan (4th ed.) | Lab | Due |
|---|---|---|---|---|---|
{chr(10).join(rows)}

## Notes

{notes}

Links open once the instructor has opened that item, and after you sign in.

Chapter numbers are for the **4th edition**. Other editions number the chapters differently, so match by title.
"""
    (ROOT / "docs" / "schedule.md").write_text(text, encoding="utf-8")
    print("Wrote docs/schedule.md")


if __name__ == "__main__":
    main()
