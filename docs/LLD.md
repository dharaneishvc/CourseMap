# CourseMap app: low-level design (LLD)

Everything needed to build it. The exact tables are in [001_schema.sql](../db/migrations/001_schema.sql), [002_revisions.sql](../db/migrations/002_revisions.sql) and [003_no_inactive.sql](../db/migrations/003_no_inactive.sql).

## 1. Code layout

```
coursemap/
  docs/                 these documents
  institute/            institute.json and logo.svg: name, logo, colour. Changed once per college
  db/                   migrations and sample data
  src/app/              pages, see section 5; server actions in src/app/admin/actions.ts
  src/server/           db, auth, queries, services
  src/lib/rules.ts      pure rules, shared by server, browser and tests
  src/components/       tables, tabs, forms
  tests/                rules, database and click-through tests
```

## 2. Tables

| Table | Holds | Important rules in the database |
|---|---|---|
| `access` | Username, level (editor or admin) and linked SSO ID | One row per username. Only editors and admins (section 4) |
| `program` | One program for one year: code, title, type, duration, status | Code is unique and starts with two digits. A row of proposed changes has no code and `revises_id` set (section 8) |
| `course` | Everything about one course for one year | Code is unique and starts with two digits. A deleted course stays in programs and prerequisites as plain text marked "course removed". Proposed changes as for `program` |
| `course_prerequisite` | Courses needed first | A link to a course, or plain words |
| `tab` | A title, an optional note and a list of courses: "Semester 1", "Trimester 2", "Year 1", "Elective Artificial Intelligence", anything | Title is unique within a program. The app also refuses one that differs only in capitals, since both would open with the same `?tab=` link |
| `tab_item` | A course link **or** a placeholder | A course row cannot hold credits. A placeholder opens nothing or one tab of the same program. A course appears once per tab |
| `audit_log` | Who changed what | |

**Codes.** The first two digits are the year. The database reads the rest from the code, so nothing is typed twice:

| `code` | `year` | `base_code` |
|---|---|---|
| `23BTECH-CSE` | 2023 | `BTECH-CSE` |
| `23CS202` | 2023 | `CS202` |
| `98BSC-PHY` | 1998 | `BSC-PHY` |

`70` to `99` mean 1970 to 1999. The form shows the year it read next to the code, so a typing mistake is easy to see.

## 3. The `details` column of a course

```json
{
  "objectives": ["Understand common data structures"],
  "units": [{ "no": 1, "title": "Linear structures", "content": "Arrays, linked lists...", "hours": 9 }],
  "outcomes": [{ "code": "CO1", "text": "Choose the right structure", "level": "Apply" }],
  "copo": { "CO1": { "PO1": 3, "PO2": 2, "PSO1": 1 } },
  "marks": [
    { "name": "Midterm", "side": "internal", "weight": 20, "note": "" },
    { "name": "End exam", "side": "external", "weight": 30, "note": "2 hours" }
  ],
  "textbooks": ["..."],
  "references": ["..."],
  "extra": [{ "title": "Lab experiments", "content": "..." }]
}
```

Every part is optional. A missing part shows as "Not added yet" to editors and is hidden from the public. The shape is checked with Zod before saving.

`program.outcomes` holds the program's own lists in the same way: `{ "peo": [], "po": [{ "code": "PO1", "text": "..." }], "pso": [] }`.

## 4. Who can do what

| Action | Viewer | Editor | Admin |
|---|---|---|---|
| View published pages | Yes | Yes | Yes |
| View, create and edit drafts | No | Yes | Yes |
| Send for review, take back to edit | No | Yes | Yes |
| Propose changes to published content | No | Yes | Yes |
| Discard proposed changes | No | While a draft | Yes |
| Publish, send back | No | No | Yes |
| Correct published content | No | No | Yes, logged |
| Delete a program | No | Drafts | Any |
| Delete a course | No | Drafts, if only draft programs list it and no published course needs it | Any |
| Import, access, log | No | No | Yes |

Any editor can edit any draft. Nothing becomes public without an admin. Viewer: anyone not on the access list, signed in or not. Both can only read. A signed-in viewer sees a notice under the header with a link to `/account`.

## 5. Pages

| Address | Shows |
|---|---|
| `/` | Main page: every program with a link for each year, grouped by type and duration (section 7.1). Search box on top |
| `/programs/23BTECH-CSE` | Overview, Syllabus, Outcomes, Other years. `?tab=semester-3` opens a tab directly |
| `/programs/BTECH-CSE` | Without a year: goes to the newest one, or the one for `?joined=2024` |
| `/programs/23BTECH-CSE/curriculum` | Curriculum PDF page: every tab as a table (section 7.3). Opens the print window |
| `/programs/23BTECH-CSE/full-syllabus` | Full syllabus PDF page: the curriculum, then every course page. Opens the print window |
| `/courses/23CS202` | The course page |
| `/courses/CS202` | Without a year: goes to the newest one |
| `/compare?from=19BTECH-CSE&to=23BTECH-CSE` | Two years side by side |
| `/search?q=` | Courses and programs |
| `/help` | Guide for first-time users: reading, levels and what each can do, how-to steps, FAQ, whom to contact. Static, linked from the header and footer |
| `/login` | SSO, or the "view as" picker on the sample site |
| `/account` | Signed in only. Your email, your level among all levels with what each can do, and the admins to ask for more. The header's account menu links here |
| `/admin` | Drafts, waiting for review, proposed changes, warnings |
| `/admin/programs`, `/admin/programs/[id]` | Program list; editor with details, tabs and rows. For proposed changes, also what changes against the published one |
| `/admin/courses`, `/admin/courses/[id]` | Course list; editor. For proposed changes, also what changes |
| `/admin/import` | CSV import with preview |
| `/admin/access`, `/admin/log` | Permission levels, change history |

An address is looked up as a full code first, then as a base code. All tabs of a program load together, so switching tabs is instant. Pages are rendered on each request from the database, so a publish or correction shows at once. The service worker keeps a copy of every page a student opened, for offline reading. When a link is tapped, the browser loads only the part that changes, so the service worker asks for the whole page once more to keep it.

## 6. Save actions

| Action | Who | Checks | Result |
|---|---|---|---|
| `createProgram` | Editor, admin | Code is free. Tabs to start with need both a number and a name | Empty draft. The editor can start with a set of tabs, such as 8 x Semester, 6 x Trimester or 4 x Year, or add them one by one |
| `copyProgram` | Editor, admin | New code is free | Full draft copy, for example `23BTECH-CSE` to `27BTECH-CSE` |
| `saveProgram` | Editor, admin | Draft only, unless admin. Proposed changes keep the code | Title, type, duration, overview, outcomes |
| `saveCourse` | Editor, admin | Code is free. Credits have at most one decimal place, such as 2.5, as on placeholders and in CSV files. On a published course these are locked: L-T-P, credits, credit type, marks once entered, and the code unless it is temporary. So the first marks entered on a published course must add to 100. Proposed changes to a course have the same locks and keep the code | Saved and logged |
| `copyCourse` | Editor, admin | New code is free | Draft copy, for example `19CS201` to `23CS202`, with `replaces_id` set. Can switch chosen draft programs to it |
| `publishCourse`, `withdrawCourse` | Admin | Marks, if entered, add to 100 | `published` or `withdrawn`. Used, for example, before adding a new elective to a published program |
| `proposeChanges` | Editor, admin | Published program or course. One open proposal each | A draft copy with no code: fields, outcomes, tabs and rows, or course details and prerequisites. Students keep seeing the published one. Logged |
| `publishChanges` | Admin | The published one is still published. Section 7.6 on the copy | The copy is written onto the published one, same ID, so addresses and links stay. The copy is removed. Can publish draft courses in the same step. Logged with before and after |
| `deleteProgram` | Editor: draft. Admin: any, published too. Proposed changes: "Discard changes" | The confirm message warns when students may be following it | Program and its tabs removed; courses stay. Logged |
| `deleteCourse` | Editor: draft, if every program listing it is a draft and no published course needs it. Admin: any | The confirm message lists the programs and prerequisites that use it | Course removed. Each row that listed it becomes plain text "CODE Title (course removed)", no link, with its L-T-P and credits, so totals stay. Prerequisites keep it as plain text. Logged |
| `saveTab`, `deleteTab`, `moveTab` | Editor, admin | Draft only, unless admin. A tab that a placeholder opens cannot be deleted | |
| `saveItem`, `deleteItem`, `moveItem` | Editor, admin | Same | |
| `copyTab` | Editor, admin | Title is free | Copies a tab from any program, for example the same elective list |
| `sendForReview` | Editor, admin | Program or course | Status `review` |
| `takeBack` | Editor, admin | In review | Status `draft`, to edit again |
| `publishProgram` | Admin | Section 7.6 | Status `published`; can publish its draft courses in the same step |
| `sendBack` | Admin | Note is required | Program or course: status `draft` with the note |
| `unpublishProgram` | Admin | | Status `draft`; its page is hidden from the public again |
| `importCsv` | Admin | Section 10 | All rows saved, or none |
| `saveAccess` | Admin | Level viewer, editor or admin. The last admin cannot be lowered. "Add a person" takes editor or admin only and refuses an email already in the list, so it never changes someone by mistake | Viewer deletes the row ("remove access"); others add or change it. Logged |
| `resetSignIn` | Admin | The account is linked (`sso_id` is set) | Clears `access.sso_id`, so the next sign-in links the new SSO account. For a changed SSO ID. Logged |

**Dropdowns.** Program type, course category and "offered by" are plain text on the row, not separate tables. The form lists the values already in use, and a new one can be typed in. Typing "ug" picks the existing "UG", so the same value is not added twice.

## 7. Rules and queries

### 7.1 The main page

Every published program on one page. Rows with the same base code, type and duration become one line, with a link for each year. Groups are not stored anywhere. They come from the type and the duration, so a new kind of program makes its own group. The longest programs come first.

```sql
select p.type, p.duration, p.base_code,
       (array_agg(p.title order by p.year desc))[1] as title,
       array_agg(p.year order by p.year desc) as years,
       array_agg(p.code order by p.year desc) as codes
from program p
where p.status = 'published'
group by p.type, p.duration, p.base_code
order by p.duration desc nulls last, p.type, title
```

| Type | Duration | Heading |
|---|---|---|
| UG | 4 | 4-year UG |
| UG | 3 | 3-year UG |
| Integrated | 5.5 | 5.5-year Integrated |
| Certificate | 0.5 | 6-month Certificate |
| Minor | empty | Minor |

If only the title changed over the years, it is still one line, with the newest title. If the duration or type changed, such as BCA going from 3 to 4 years, each part appears in its own group.

### 7.2 Which year applies to a student

The newest published year that is not after their joining year. If there is none, show the oldest one.

```sql
select code from program
where base_code = $1 and status = 'published' and year <= $2
order by year desc
limit 1
```

### 7.3 The whole program page

One query, in the order the editor set.

```sql
select t.id as tab_id, t.title as tab, t.show_total, t.note, i.id as item_id,
       c.code, c.category, c.credit_type, c.code_pending,
       coalesce(c.title, i.placeholder) as title,
       coalesce(c.l, i.l) as l, coalesce(c.t, i.t) as t, coalesce(c.p, i.p) as p,
       coalesce(c.credits, i.credits) as credits,
       c.details -> 'marks' as marks, jsonb_array_length(c.details -> 'units') as units, i.opens_tab_id
from tab t
left join tab_item i on i.tab_id = t.id
left join course c on c.id = i.course_id
where t.program_id = $1
order by t.sort, t.id, i.sort, i.id
```

- **Tab total:** add the credits and L-T-P of its rows. Hidden when `show_total` is off, as for electives, because nobody takes every course in the list.
- **Placeholders:** a placeholder's L-T-P and credits count in its tab's total, so "Professional Elective 1" keeps the semester total right. One that opens a tab is a button to that tab; one that opens nothing is plain text. Elective tracks are ordinary tabs whose note says "Choose one track".
- **Program total:** add the tabs that show a total.
- **No credits:** if nothing in the program has credits, as in many yearly programs, the credits column is hidden.
- **Marks ratio:** add `weight` by `side`. 70 internal and 30 external shows as `70:30`. It is never typed.
- **Pass/fail and non-credit courses** show `P/F` or `NC`. If they carry credits, the number is shown too: `2 P/F`.

**PDF pages.** The curriculum page uses the same query, with every tab shown at once and every column shown at any screen size. The full syllabus page adds two queries, so it is three in total however many courses there are:

- **Courses:** every course in the program once, in the order of its first row, with full details. Draft courses only for editors.
- **Prerequisites:** of all those courses in one query (`course_id = any($1)`).

The browser makes the PDF: the page opens its print window after loading, print CSS hides the site header, buttons and tabs, and each course starts on a new page. The page title, such as `23BTECH-CSE Curriculum`, becomes the file name. These pages are not indexed by search engines, as the program page already is.

### 7.4 Offered in

```sql
select p.code, p.title, t.title as tab
from course c
join tab_item i on i.course_id = c.id
join tab t on t.id = i.tab_id
join program p on p.id = i.program_id
where c.code = $1 and p.status = 'published'
order by p.base_code, p.year desc, t.sort
```

### 7.5 Copying

- **`copyProgram`** copies the row, its tabs and their rows in one transaction, with the new code. Placeholder links are pointed at the new tab by matching its title.
- **`copyCourse`** copies the course and its prerequisites, sets `replaces_id` to the old one, then switches only the chosen **draft** programs. Published programs are never switched.
- **`replaces_id` is always filled.** When a course is created or imported and the same base code exists in an earlier year, it points to that one. When the base code itself changes, the editor picks the old course.

### 7.6 Publish checks

| Blocks publishing | Only warns |
|---|---|
| A course is still a draft or in review and is not being published now | A placeholder opens no tab (expected for "Professional Elective 1" when its tracks are separate tabs) |
| Marks of a course are entered but do not add to 100 | A course has a temporary code, no units or no marks |

Old years are entered as data too. The basics are enough to publish one: code, title, L-T-P and credits, if used. Units, marks and books can be added later.

### 7.7 Comparing two years

1. List the courses of both programs. A course in two tabs is listed once, with both tabs.
2. From each new course, follow `replaces_id` back until it meets a course in the old program. This also works when a year in between is skipped.
3. Result per course:

| Result | Meaning |
|---|---|
| Same | Same course, same tabs |
| Moved | Same course, different tab |
| Changed | A replaced course, showing old and new code, credits, L-T-P and marks |
| Added / Removed | Only in the new / only in the old |

```sql
with recursive
old as (
  select i.course_id, array_agg(t.title order by t.sort) as tabs
  from tab_item i join tab t on t.id = i.tab_id
  where i.program_id = $1 and i.course_id is not null group by 1),
new as (
  select i.course_id, array_agg(t.title order by t.sort) as tabs
  from tab_item i join tab t on t.id = i.tab_id
  where i.program_id = $2 and i.course_id is not null group by 1),
chain as (
  select course_id as new_id, course_id as at_id, 0 as step from new
  union all
  select ch.new_id, c.replaces_id, ch.step + 1
  from chain ch join course c on c.id = ch.at_id
  where c.replaces_id is not null and ch.step < 20),
pair as (
  select distinct on (new_id) new_id, at_id as old_id
  from chain join old on old.course_id = chain.at_id
  order by new_id, step)
select case when p.old_id is null then 'added'
            when p.old_id <> n.course_id then 'changed'
            when o.tabs <> n.tabs then 'moved'
            else 'same' end as what,
       p.old_id, n.course_id as new_id, o.tabs as old_tabs, n.tabs as new_tabs
from new n
left join pair p on p.new_id = n.course_id
left join old o on o.course_id = p.old_id
union all
select 'removed', o.course_id, null, o.tabs, null
from old o where not exists (select 1 from pair p where p.old_id = o.course_id)
```

This is why `replaces_id` is always filled (section 7.5).

### 7.8 Login and permission check

1. SSO returns an email and a permanent ID. Only the college's own SSO is accepted. Anyone it lets in with an email gets a session. Otherwise the person is sent back to `/login` with an error: `noemail` (no email from SSO), `mismatch` (a different SSO account than the one linked), `failed` (SSO error) or `expired` (the sign-in took too long).
2. For a listed person, the first sign-in saves the ID in `access.sso_id`. Later sign-ins must match it. If the college changes someone's SSO account, an admin uses **Reset sign-in** on the Access page. For someone not listed nothing is saved.
3. The level is read from `access` on every request, so a change works at once. Viewer: anyone not on the access list, signed in or not. Both can only read. Every admin page sends a signed-in viewer to `/account`.

## 8. Status flow

A program:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> draft
  draft --> review : send for review
  review --> draft : send back with a note, or take back
  review --> published : publish
  draft --> published : admin publishes directly
  published --> draft : admin unpublishes
```

A course:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> draft
  draft --> review : send for review
  review --> draft : send back with a note, or take back
  review --> published : publish
  draft --> published : admin publishes directly
  published --> withdrawn : admin withdraws
  withdrawn --> published : offered again
```

Withdrawn courses keep their page with a "No longer offered" label, because old programs still link to them.

**Proposed changes.** To change a published program or course, an editor uses "Propose changes". This makes a copy with no code and `revises_id` pointing to the published one, so public pages, search, CSV, pickers and compare never see it. The copy goes through draft and review like any draft. "Publish changes" writes it onto the published one and removes the copy. An admin can still correct published content directly.

## 9. Edge cases

| Case | What happens |
|---|---|
| A code is typed without the year | Refused, with a reminder that `CS202` should be `23CS202` |
| The college's own codes have no year | Add the two digits in front: `CS301` becomes `23CS301` |
| A subject has no official code yet | It gets a temporary code such as `23TMP-01` and is marked "Code pending". Changing it later breaks nothing, because rows link by ID |
| The same code is already used for another subject | Refused, naming the existing course |
| A 2023 program uses a course from 2022 | Fine. A program can link to a course of any year |
| Trimester or yearly program | Name the tabs "Trimester 1" or "Year 1". Leave credits empty if the program does not use them |
| A new kind of program, such as a diploma | Type it in the dropdown once. Its group appears on the main page by itself |
| A minor | A program like any other: same page, same tabs, own years |
| Prerequisite has no course page | Type it as plain words; editors see it flagged |
| Two editors save the same program or course at once | The second one is told it has changed and is asked to reload. Each form is compared with what it was opened with, so adding a tab or a prerequisite meanwhile is fine |
| The connection drops while saving | The form says so and keeps everything that was typed |
| A signed-out person asks for part of an admin page | Every admin page checks the person itself, not only the shared layout |
| Elective added to a published program | Admin adds it; the log records it |
| A program or course code is changed | The old address opens the new code, found in the log |
| Someone asks who deleted a course or program | The log keeps its code, so it is shown and can be searched |
| A course is deleted while someone links it | The link is refused with "That course was just deleted. Reload the page." |
| Changes are proposed twice | Refused. The published page links to the open proposal |
| An admin corrects the published one while changes are proposed | The proposal warns, with a link to the log, so the correction is not lost by mistake when publishing |
| The published one is unpublished or withdrawn before the changes are published | Publishing them is refused: edit it directly instead |
| The published one is deleted | Its proposed changes go with it; the confirm message says so |
| Someone was added by mistake, or should lose access | Set them to Viewer on the Access page (section 4). Their row goes; the log keeps what they changed |

## 10. CSV import

Preview shows new rows, changed rows and errors. Nothing is saved until there are no errors. Every code includes the year. Blank lines are skipped but counted, so a line number in a message is the row in the spreadsheet. Files saved as plain "CSV" by Excel work as well as "CSV UTF-8". Numbers and lengths are checked as in the forms, so an imported row can be saved again from its page. A file exported here and imported unchanged reports every row as unchanged.

| File | Columns |
|---|---|
| Programs | `code, title, type, duration` |
| Courses | `code, title, category, offered_by, l, t, p, credits, credit_type, replaces` |
| Course details | `course, part, no, title, text, hours, side, value` |
| Syllabus | `program, tab, tab_sort, show_total, sort, course, placeholder, l, t, p, credits, opens_tab` |

**Syllabus** has no column for the note of a tab. A tab that keeps its title keeps its note.

**Course details** has one row per item, so many courses fit in one sheet. This is how the content of the old PDFs comes in:

| `part` | Example row |
|---|---|
| `objective` | no 1, text "Understand common data structures" |
| `unit` | no 1, title "Linear structures", text "Arrays, linked lists...", hours 9 |
| `outcome` | no CO1, title "Apply" (its level), text "Choose the right structure". Each code once per course |
| `copo` | no CO1, title PO1, value 3. CO1 must be an outcome in the file or already saved, so a file of only copo rows works |
| `marks` | title "End exam", side external, value 30, text "2 hours" |
| `textbook`, `reference` | text with the full book name |
| `extra` | title "Lab experiments", text with the content |
| `prerequisite` | title 23MA101, with an optional note in text; or only text when there is no course to link |

## 11. Settings

`DATABASE_URL`, `AUTH_SECRET`, `APP_URL`, `SSO_ISSUER`, `SSO_CLIENT_ID`, `SSO_CLIENT_SECRET`. All stay on the server, in `.env.local` or the host's settings.

**Institute details are files, not a table.** The `institute/` folder holds `institute.json` (name, short name, colour, `sample`) and `logo.svg`. Change them once when deploying to a college. The phone app icon is made from the logo.

The "view as" picker works only when `sample` is true **and** no SSO is set, so a real site can never show it.

## 12. Already tested

The tables and the queries above were run on Postgres 19 with made-up data. All 36 checks passed:

- **Codes:** year and base code read from the code, including a syllabus from 1998.
- **Main page:** exactly as drawn in the HLD, with the years of one program on one line; a changed title; a program that went from 3 to 4 years; a new type added by typing it.
- **Program page:** semesters, trimesters, years and a minor in one design; totals; placeholders; marks ratio; a program without credits.
- **Years:** joining year, copying to a new year, comparing (including skipping a year), and a changed course switching only the draft.
- **Import:** full course details survive the CSV sheet unchanged.
- **Bad data:** ten kinds refused, such as a code without a year, a repeated code, credits typed on a course row, and an editor deleting a course that a non-draft program lists.

Speed, database time only, with about 1,500 program rows: the main page took about 6 ms and a full program page of 234 rows about 2 ms.
