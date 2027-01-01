# CourseMap app: high-level design (HLD)

Read this first. Then [LLD.md](LLD.md) for the build details, [PLAN.md](PLAN.md) for the steps, and [db/migrations](../db/migrations) for the tables.

## 1. What it does

One main page lists every program with a link for each year. Each link opens that year's syllabus as a set of tabs. A tab is just a group of courses: Semester 1, Trimester 2, Year 1, Elective Artificial Intelligence. Every subject opens its own course page with full details. Minors work exactly the same way. One course can be used by many programs, and old years stay viewable.

It replaces hand-made syllabus PDFs. Everything is stored as data, so it can be searched, compared and corrected in one place. No files are uploaded. When a PDF is needed, the app makes one from the data (section 7).

It works for any institute. Programs, courses, codes, types and tabs are all data that the admin enters.

## 2. Who uses it

| User | Can do | Login |
|---|---|---|
| Viewer | Anyone not on the access list, signed in or not. Both can only read | Optional (SSO) |
| Editor | Draft programs and courses; propose changes to published ones | SSO |
| Admin | Publish, correct published content, import, give access | SSO |

Nothing an editor does is public until an admin publishes it. Full rules: [LLD section 4](LLD.md#4-who-can-do-what).

## 3. Version 1

**Included**
- Main page: every program with a link for each year, grouped like "4-year UG" and "2-year PG". New groups, such as "3-year Diploma", appear by themselves
- Program page: Overview, Syllabus, Outcomes, Other years
- Syllabus: a set of tabs, each with a list of courses. Any number, any names
- Each list shows the course category: Core, Basic, STEM, HASS or whatever the college uses
- Elective tracks, such as Artificial Intelligence, Cyber Security and Data Science, each as its own tab
- Placeholders such as "Professional Elective 1": a row with credits but no fixed course. It can open a tab, such as "Free Elective 1" opening Free Electives, or open nothing
- Course page with all details and an "Offered in" list
- Two PDFs of a program: **Curriculum** (every tab as a table) and **Full syllabus** (the curriculum, then every course page, each on a new page)
- Minors, with the same page and the same tabs
- Compare any two years of a program
- Search by course code, course title or program
- Editor, copy to a new year, publish checks, CSV import
- A Help page for first-time users, linked from the header and footer

**Not included:** fees, admissions, timetable, attendance, student marks.

## 4. How it is built

There is no separate backend. One Next.js app shows the pages, and its server code reads and writes the database.

```mermaid
flowchart LR
  A["Anyone"] --> P
  E["Editor / Admin"] -- "SSO" --> P
  subgraph APP["One Next.js app"]
    P["Pages"] --> S["Server code<br/>queries, saves, checks"]
  end
  S --> D[("Postgres")]
```

| Part | Choice | Why |
|---|---|---|
| Pages and server code | Next.js, React, TypeScript, Tailwind | One project to build and host |
| Database | Postgres | The data is mostly links between things |
| Database access | Plain SQL through `pg` | The queries in the LLD are used as they are; no second copy of the tables |
| Login | SSO (OpenID Connect) through `openid-client` | No passwords stored; the sign-in lives in a signed cookie |
| Phone | Installable web app | "Add to home screen" on Android and iPhone; no app store |
| Institute name and logo | Files in `institute/` | Changed once when deploying to a college; no table |
| Tests | Vitest, Playwright | Rules and full click-through flows |

## 5. Main data

**Codes start with the year.** `23BTECH-CSE` is the B.Tech CSE syllabus of 2023. `23CS202` is a course of 2023. The code alone says exactly which one it is.

**One row is one program for one year.** These two rows are the same except for the year, so the main page shows them as one line with two links:

| code | title | type | duration |
|---|---|---|---|
| `23BTECH-CSE` | B.Tech Computer Science | UG | 4 |
| `19BTECH-CSE` | B.Tech Computer Science | UG | 4 |

```mermaid
erDiagram
  PROGRAM ||--o{ TAB : "has tabs"
  TAB ||--o{ TAB_ITEM : "has rows"
  COURSE |o--o{ TAB_ITEM : "is linked from"
  TAB |o--o{ TAB_ITEM : "is opened by a placeholder"
  COURSE |o--o{ COURSE : "replaces"
```

- **`program`** is any degree, diploma or minor. They all work the same way.
- **`tab`** is just a title and a list of courses. "Semester 1", "Trimester 2", "Year 1", "Elective Artificial Intelligence" or anything else, as many as needed. Its settings are a note shown above the list, and whether to show the credit total, which is switched off for electives.
- **`tab_item`** is one row in a tab: either a link to a course, or a placeholder.
- **`course`** holds everything about a course: credits, L-T-P, units, marks, books. The program never repeats any of it.

**Electives.** Each elective track is an ordinary tab, such as "Elective Artificial Intelligence" or "Elective Cyber Security". Its note tells the student what to do, for example "Choose one track. Professional Electives 1 to 3 all come from that track." In the semester tabs, "Professional Elective 1" is a placeholder: it holds the slot's L-T-P and credits, so semester totals stay right, and opens nothing. A single list that any slot can use, such as Free Electives, is also a tab, and its placeholder can open it.

How the electives of `23BTECH-CSE` are stored:

| Tab | Row | Links to |
|---|---|---|
| Semester 5 | course | `23CS315` |
| Semester 5 | placeholder "Professional Elective 1", 3-0-0, 3 credits | nothing |
| Semester 7 | placeholder "Free Elective 1", 3-0-0, 3 credits | opens the tab "Free Electives" |
| Elective Artificial Intelligence | course | `23AI302` |
| Elective Cyber Security | course | `23CS412` |
| Free Electives | course | `23HU311` |

## 6. Main flows

**Viewing**

```mermaid
flowchart LR
  M["Main page"] -- "B.Tech CSE, 2023" --> S["23BTECH-CSE<br/>Semester 5"]
  S -- "subject" --> C["Course page"]
  S -- "tab" --> E["Elective Artificial<br/>Intelligence"]
  S -- "Free Elective 1" --> F["Free Electives"]
  E -- "subject" --> C
  F -- "subject" --> C
  C -- "Offered in" --> P2["Another program"]
  C -- "Needs first" --> C2["Prerequisite course"]
```

**Making a new year's syllabus**

```mermaid
flowchart LR
  A["Copy 23BTECH-CSE<br/>as 27BTECH-CSE"] --> B["Edit tabs and rows"]
  B --> C["Changed course?<br/>Copy it with the new year"]
  C --> D["Send for review"]
  D --> E{"Admin checks"}
  E -- "Problems" --> B
  E -- "Fine" --> F["Published"]
```

The 2023 row is not touched. It keeps linking to the 2023 courses.

**Changing a published syllabus or course**

```mermaid
flowchart LR
  A["Propose changes<br/>to 23BTECH-CSE"] --> B["Edit the copy"]
  B --> D["Send for review"]
  D --> E{"Admin checks<br/>what changed"}
  E -- "Problems" --> B
  E -- "Fine" --> F["Changes published<br/>onto 23BTECH-CSE"]
```

Students see the published one until the changes are published. The code, the address and every link stay the same.

## 7. Main screens

**Main page.** Everything is visible. Each year is a link.

```
Sample Institute                               Search a course or program [            ]
------------------------------------------------------------------------------------
5-YEAR INTEGRATED
  Integrated M.Sc Physics                IMSC-PHY       2022
4-YEAR UG
  B.Tech Computer Science                BTECH-CSE      2023   2019   2015
  B.Tech Electronics                     BTECH-ECE      2023   2019
3-YEAR DIPLOMA
  Diploma in Mechanical Engineering      DIP-MECH       2023
3-YEAR UG
  BCA                                    BCA            2024   2021
2-YEAR PG
  M.Tech Data Science                    MTECH-DS       2023
  MBA (trimesters)                       MBA            2025   2022
MINOR
  Minor in AI                            MINOR-AI       2023
```

**Program page, Syllabus**

```
B.Tech Computer Science   23BTECH-CSE           Year [2023 v]   I joined in [2024 v]
[Compare with 2019]  [Curriculum PDF]  [Full syllabus PDF]
Overview | SYLLABUS | Outcomes | Other years
------------------------------------------------------------------------------------
Sem 1 | ... | [Sem 5] | ... | Sem 8 | Elective Artificial Intelligence | Elective Cyber Security
| Elective Data Science | Elective Cloud and Systems | Free Electives
------------------------------------------------------------------------------------
Code      Title                             Category    L-T-P    Credits   Marks
23CS315   Computer Networks                 Core        3-0-2    4         70:30
23AI301   Machine Learning                  Core        3-0-2    4         50:50
23MG301   Engineering Economics             HASS        3-0-0    3         50:50
          Professional Elective 1                       3-0-0    3
                                            Total       12-0-4   14
```

An elective track tab shows its note, "Choose one track. Professional Electives 1 to 3 all come from that track.", then its courses with no total. A minor looks exactly the same, with its own tabs.

**Course page**

```
23CS202  Data Structures and Algorithms
3-1-2  |  5 credits  |  70:30  |  Core  |  Offered by Computer Science
Needs first: 23MA101 Linear Algebra            Replaced: 19CS201
------------------------------------------------------------------------------------
Objectives   Units   Outcomes and CO-PO   Marks   Books
------------------------------------------------------------------------------------
Unit 1  Arrays, linked lists, stacks and queues ...

Offered in
  23BTECH-CSE > Semester 3
  23BTECH-ECE > Elective Computing
```

On a phone, the tabs scroll sideways and each table row becomes a small card.

**Curriculum PDF and Full syllabus PDF**

Each button opens a page made for paper, and the browser's print window opens by itself. While the page is being made, the clicked button shows a spinner and "Preparing…". The student picks "Save as PDF". The file is named after the page, such as `23BTECH-CSE Curriculum.pdf`.

```
[SIT logo]  Sample Institute of Technology
            B.Tech Computer Science and Engineering
            23BTECH-CSE · 4-year UG · For students who joined in 2023 · Curriculum as on 1 Jan 2027
Curriculum
  Semester 1            table: Code, Course, Category, L-T-P, Credits, Marks, then the tab total
  ...
  Elective Artificial Intelligence   its note, then its table
  Free Electives
                                                                   Total credits: 115
---- Full syllabus only: one course per page, in syllabus order, each course once ----
23CS202 Data Structures and Algorithms
  L-T-P, credits, assessment, marks ratio, then prerequisites, objectives, units,
  outcomes and CO-PO, marks, books and extra sections, as on the course page
```

Only content is printed: no site header, buttons or tabs. Placeholders print as text, such as "Free Elective 1 (choose from Free Electives)".

## 8. Security

- Viewing needs no login. Sign-in and levels: [LLD section 7.8](LLD.md#78-login-and-permission-check). Every save checks the person's level on the server.
- Drafts, courses in review and proposed changes are visible only to editors and admins. Only an admin can publish.
- Every change to published content is logged with before and after.

## 9. Hosting

| | Online sample | Real use |
|---|---|---|
| App | Vercel free plan | Vercel paid plan or college server |
| Database | Neon free plan | Neon paid plan or college server |
| Data | Invented college, reloaded on every deploy | Real data |
| Login | "View as" picker | College SSO |

Vercel's free plan is for personal or non-commercial use only. Check that before official use.

## 10. Decisions

| Decision | Why | What we give up |
|---|---|---|
| The year is part of the code | One code says exactly which program or course it is | A college whose codes have no year adds two digits in front |
| One row per program per year | No separate syllabus or version table; years are joined only on screen | Title, type and duration repeat in each year's row; copying fills them in |
| No PDFs, only data | One correct copy that can be searched and compared | Old syllabuses must be entered once, by CSV or by hand |
| PDFs are made by the browser from a print page, not on the server | Free to host: no PDF library or headless browser on the server; any script (Tamil, Hindi) prints right | The student clicks "Save as PDF" in the print window; the look can differ slightly between browsers |
| A program only links to courses | Credits can never differ between the syllabus and the course page | The course must exist before it is added |
| A tab is only a title and a list | One design for semesters, electives and minors | The same elective list repeats across programs; a "copy tab" button helps |
| An elective track is a plain tab, and "Professional Elective 1" opens nothing | No extra tables or settings; a new track is added like any tab | The app does not know which tabs are alternatives; the tab note tells the student |
| Course page content in one JSON column | It is always read and edited together | No easy report across courses, such as "who uses this textbook" |
