# CourseMap app: build plan

Design: [HLD.md](HLD.md) and [LLD.md](LLD.md). How to run: [../README.md](../README.md).

## Status

Steps 1 to 5 are built and tested with rule, database and CSV tests (`npm test`) and browser tests on desktop, tablet and phone sizes (`npm run test:e2e`). Steps 6 and 7 wait for the accounts listed in section 6. SSO login code is in place and switches on when the `SSO_*` settings are filled.

Stack as built: Next.js 16 with React 19, Postgres through `pg` with plain SQL, sign-in cookie signed with `jose`, college SSO with `openid-client`, Tailwind CSS, a service worker for install and offline reading.

## 1. Please check these first

These are my defaults. Change any of them before the build starts.

| # | Topic | Default |
|---|---|---|
| 1 | Codes | Programs and courses start with the year: `23BTECH-CSE`, `23CS202` |
| 2 | Program and syllabus | One row is one program for one year. The main page joins the years into one line when code, type and duration are the same |
| 3 | Main page | Every published program and year on one page, grouped by type and duration, longest first |
| 4 | Tabs | One design for semesters, trimesters, years, electives and minors: a title and a list of courses. "Copy tab" reuses a list |
| 5 | Credit totals | Shown on every tab unless switched off, as for electives. The program total adds the tabs that show one |
| 6 | A course's credits or marks change | Saved as a new course with the new year; old programs keep the old one |
| 7 | Old syllabuses | Entered as data, no PDFs. Code, title, L-T-P and credits are enough to publish; the rest can follow |
| 8 | Who publishes | Only an admin. Any editor can edit any draft and send it for review |
| 9 | Program type, course category, offered by | Dropdown of values already used, or type a new one |
| 10 | Import and export | CSV files, which open in Excel |

## 2. Build steps

| Step | Build | Done when |
|---|---|---|
| 1. Setup | Next.js app, local Postgres through npm, tables, sample data, "view as" picker | The app starts with sample data, and an editor cannot open an admin page |
| 2. Public pages | Main page, program page with tabs, course page, search, joining year | The main page links to every published year. Typing the type "Diploma" makes a new group without changing code. Every subject in every tab opens a page. A placeholder that has a tab opens it. A shared maths course lists several programs. Semester, trimester and yearly programs and a minor all use the same page |
| 3. Compare | "Other years" tab and compare page | 2019 against 2023 shows changed, moved, added and removed courses, including a course whose code changed |
| 4. Editor | Program and course editors, copy to a new year, review, publish checks, access, log | `27BTECH-CSE` is copied from `23BTECH-CSE`, edited and published, and 2023 is unchanged. A course still in draft blocks publishing |
| 5. Import | CSV with preview | A program with complete course pages is imported from CSV files. A file with one bad row saves nothing |
| 6. Online sample | Vercel and Neon; the sample is reloaded on every deploy | The public link works on a phone and a computer |
| 7. Real login | College SSO | Real accounts sign in; anyone not on the access list only reads |

I stop after each step so you can check it.

## 3. Tests

| Kind | Covers |
|---|---|
| Rules | Year read from the code, totals with `P/F`, marks ratio, joining year, publish checks, permission by level |
| Database | The design checks listed in the LLD, plus import saving all or nothing |
| Click-through | Main page to program to course to another program; placeholder to its tab to course; copy, edit and publish; curriculum and full syllabus PDF pages hold every tab and every course; a signed-in viewer can't edit and sees whom to ask; phone size |

## 4. Sample data

One invented college:

| Item | Amount |
|---|---|
| Programs | B.Tech CSE (2019 and 2023), B.Tech ECE, BCA, Integrated M.Sc, M.Tech Data Science, MBA with trimesters, a yearly program without credits, a diploma, Minor in AI |
| Courses | About 120, a few with complete pages |
| Special cases | Shared maths courses, a course with a temporary code, a pass/fail course, a course whose code changed |

## 5. Going online (free sample)

See [Free hosting: Vercel + Neon](../README.md#free-hosting-vercel--neon) in the README.

## 6. What I need from you

| When | What |
|---|---|
| Now | Your changes to section 1 |
| Step 6 | Vercel and Neon accounts |
| Step 7 | Which SSO the college uses, and its client ID and secret. Put these in the settings file, not in chat |
| Real use | Program and course data as CSV, including the content of the current PDFs |
