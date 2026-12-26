# ECE 131L Programming Fundamentals

The public part of the course website, and the tools students use. Taught by Dr. Petro M. Tshakwanda, Department of Electrical and Computer Engineering, The University of New Mexico.

**Students: go to <https://petro-tshakwanda.github.io/ece131l/>.** Grades, quizzes, and submissions are in UNM Canvas.

## Work in your browser

Press the green **Code** button, then **Codespaces**, then **Create codespace on main**. In the terminal:

```bash
python3 get.py            # what is open to you now
python3 get.py week-01    # get the files for week 1
python3 check.py labs/lab01/temperature.c   # test a program
```

## What is here

| Item | What it does |
|---|---|
| `docs/` | the public pages, and the sign-in and instructor pages |
| `get.py` | brings the lessons, labs, and homework that are open to you |
| `check.py` | tests your program |
| `portal/src/` | source of the sign-in and instructor pages. After a change: `npm install`, then `npm run build` in `portal/` |
| `firebase/` | the rules that decide who can open what, and 37 tests of them |
| `course.json` | dates of the term. After a change: `python3 tools/make_schedule.py` |

Lessons, labs, and exams are **not** in this repository, because everything here is public. Do not add them. `docs/portal-config.json` holds the public address of the course database; it is not a password.

© Petro M. Tshakwanda. Written permission is needed to republish these materials.
