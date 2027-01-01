import { row, rows, type Db, pool } from "./db";
import type { CourseStatus, Details, ProgramOutcomes, ProgramStatus } from "@/lib/types";
import { contains, type CreditType } from "@/lib/rules";

// A revision (proposed changes to a published row) has revises_id set, and no code, year or base code.
export type ProgramRow = {
  id: number; code: string; year: number; base_code: string; title: string; type: string; duration: number | null;
  status: ProgramStatus; overview: string | null; outcomes: ProgramOutcomes; approval_note: string | null;
  review_note: string | null; published_at: Date | null; version: string; outcomes_version: string; revises_id: number | null;
};

export type CourseRow = {
  id: number; code: string; year: number; base_code: string; title: string; category: string | null; offered_by: string | null;
  l: number; t: number; p: number; credits: number | null; credit_type: CreditType; code_pending: boolean;
  replaces_id: number | null; status: CourseStatus; details: Details; version: string; review_note: string | null; revises_id: number | null;
};

export type SyllabusRow = {
  tab_id: number; tab: string; tab_sort: number; show_total: boolean; note: string | null;
  item_id: number | null; course_id: number | null; code: string | null; category: string | null; credit_type: CreditType | null;
  code_pending: boolean | null; course_status: CourseStatus | null; title: string | null; l: number | null; t: number | null;
  p: number | null; credits: number | null; marks: Details["marks"] | null; units: number | null; opens_tab_id: number | null; placeholder: string | null;
};

// A version covers only what its form edits, so adding a tab or a prerequisite does not make an open form out of date.
const programCols = `id, code, year, base_code, title, type, duration, status, overview, outcomes, approval_note, review_note, published_at,
  md5(row(code, title, type, duration, overview, approval_note)::text) as version, md5(outcomes::text) as outcomes_version, revises_id`;
const courseCols = `id, code, year, base_code, title, category, offered_by, l, t, p, credits, credit_type, code_pending, replaces_id, status, details,
  md5(row(code, title, category, offered_by, l, t, p, credits, credit_type, code_pending, replaces_id, details)::text) as version, review_note, revises_id`;

/** For admin lists that show revisions: "23BTECH-CSE · proposed changes". Use with the table alias p or c and the join. */
export const liveProgram = "left join program lp on lp.id = p.revises_id";
export const programLabel = "coalesce(p.code, lp.code || ' · proposed changes')";
export const liveCourse = "left join course lc on lc.id = c.revises_id";
export const courseLabel = "coalesce(c.code, lc.code || ' · proposed changes')";

/** 7.1 Every published program; rows with the same base code, type and duration become one line. */
export async function mainPage() {
  return rows<{ type: string; duration: number | null; base_code: string; title: string; years: number[]; codes: string[] }>(`
    select p.type, p.duration, p.base_code,
           (array_agg(p.title order by p.year desc))[1] as title,
           array_agg(p.year order by p.year desc) as years,
           array_agg(p.code order by p.year desc) as codes
    from program p
    where p.status = 'published'
    group by p.type, p.duration, p.base_code
    order by p.duration desc nulls last, p.type, title`);
}

export async function programByCode(code: string, db: Db = pool()) {
  return row<ProgramRow>(`select ${programCols} from program where code = $1`, [code], db);
}

export async function programById(id: number, db: Db = pool()) {
  return row<ProgramRow>(`select ${programCols} from program where id = $1`, [id], db);
}

/** 7.2 The newest published year that is not after the joining year; the oldest if there is none. Without a year: the newest. */
export async function programForBase(base: string, joined?: number) {
  if (joined) {
    const r = await row<{ code: string }>(
      `select code from program where base_code = $1 and status = 'published' and year <= $2 order by year desc limit 1`, [base, joined]);
    if (r) return r.code;
    return (await row<{ code: string }>(
      `select code from program where base_code = $1 and status = 'published' order by year limit 1`, [base]))?.code;
  }
  return (await row<{ code: string }>(
    `select code from program where base_code = $1 and status = 'published' order by year desc limit 1`, [base]))?.code;
}

/** 7.3 The whole program page in one query, in the order the editor set. */
export async function syllabus(programId: number, db: Db = pool()) {
  return rows<SyllabusRow>(`
    select t.id as tab_id, t.title as tab, t.sort as tab_sort, t.show_total, t.note, i.id as item_id, c.id as course_id,
           c.code, c.category, c.credit_type, c.code_pending, c.status as course_status,
           coalesce(c.title, i.placeholder) as title, i.placeholder,
           coalesce(c.l, i.l) as l, coalesce(c.t, i.t) as t, coalesce(c.p, i.p) as p,
           coalesce(c.credits, i.credits) as credits,
           c.details -> 'marks' as marks, jsonb_array_length(c.details -> 'units') as units, i.opens_tab_id
    from tab t
    left join tab_item i on i.tab_id = t.id
    left join course c on c.id = i.course_id
    where t.program_id = $1
    order by t.sort, t.id, i.sort, i.id`, [programId], db);
}

/** Every course in a program, once each, in syllabus order: for the full syllabus PDF. Drafts only for editors. */
export async function programCourses(programId: number, withDrafts: boolean) {
  return rows<CourseRow>(`
    select ${courseCols}
    from course c
    join (
      select i.course_id, min(array[t.sort, t.id, i.sort, i.id]) as pos
      from tab_item i join tab t on t.id = i.tab_id
      where t.program_id = $1 and i.course_id is not null
      group by i.course_id
    ) s on s.course_id = c.id
    where $2 or c.status in ('published', 'withdrawn')
    order by s.pos`, [programId, withDrafts]);
}

/** Prerequisites of many courses in one query, keyed by course id. */
export async function prerequisitesOf(courseIds: number[], withDrafts: boolean) {
  const list = await rows<{ course_id: number; id: number; required_id: number | null; code: string | null; title: string | null; note: string | null; status: CourseStatus | null }>(`
    select cp.course_id, cp.id, cp.required_id, c.code, c.title, cp.note, c.status
    from course_prerequisite cp left join course c on c.id = cp.required_id
    where cp.course_id = any($1::int[]) and (c.id is null or $2 or c.status in ('published', 'withdrawn'))
    order by c.code nulls last, cp.id`, [courseIds, withDrafts]);
  const by = new Map<number, typeof list>();
  for (const r of list) by.set(r.course_id, [...(by.get(r.course_id) ?? []), r]);
  return by;
}

/** Every program, and the tabs of one: for "Copy a tab from another program". */
export async function programCodes() {
  return (await rows<{ code: string }>("select code from program where code is not null order by base_code, year desc")).map((p) => p.code);
}

export async function programTabs(code: string) {
  return rows<{ id: number; title: string }>("select t.id, t.title from tab t join program p on p.id = t.program_id where p.code = $1 order by t.sort, t.id", [code]);
}

export type Tab = {
  id: number; title: string; sort: number; showTotal: boolean; note: string | null;
  items: SyllabusRow[];
};

export function groupTabs(list: SyllabusRow[]): Tab[] {
  const tabs: Tab[] = [];
  for (const r of list) {
    let tab = tabs.at(-1);
    if (!tab || tab.id !== r.tab_id) {
      tab = { id: r.tab_id, title: r.tab, sort: r.tab_sort, showTotal: r.show_total, note: r.note, items: [] };
      tabs.push(tab);
    }
    if (r.item_id) tab.items.push(r);
  }
  return tabs;
}

/** Every year of a program. Drafts only for editors. */
export async function otherYears(base: string, withDrafts: boolean) {
  return rows<{ code: string; year: number; title: string; status: ProgramStatus; type: string; duration: number | null }>(
    `select code, year, title, status, type, duration from program
     where base_code = $1 and ($2 or status = 'published') order by year desc`, [base, withDrafts]);
}

export async function courseByCode(code: string, db: Db = pool()) {
  return row<CourseRow>(`select ${courseCols} from course where code = $1`, [code], db);
}

export async function courseById(id: number, db: Db = pool()) {
  return row<CourseRow>(`select ${courseCols} from course where id = $1`, [id], db);
}

/** A base code without the year: the newest published course. */
export async function courseForBase(base: string) {
  return (await row<{ code: string }>(
    `select code from course where base_code = $1 and status in ('published', 'withdrawn') order by (status = 'published') desc, year desc limit 1`, [base]))?.code;
}

/** The current code of a program or course that was renamed from `old`, so old links keep working. Drafts only for editors. */
export async function renamedTo(entity: "program" | "course", old: string, withDrafts: boolean) {
  return (await row<{ code: string }>(`
    select coalesce(p.code, c.code) as code from audit_log l
    left join program p on $1 = 'program' and p.id = l.entity_id and ($3 or p.status = 'published')
    left join course c on $1 = 'course' and c.id = l.entity_id and ($3 or c.status in ('published', 'withdrawn'))
    where l.entity = $1 and l.action in ('edit', 'correct') and l.before ->> 'code' = $2 and l.after ->> 'code' <> $2
      and coalesce(p.code, c.code) is not null and coalesce(p.code, c.code) <> $2
    order by l.id desc limit 1`, [entity, old, withDrafts]))?.code;
}

/** 7.4 Offered in. */
export async function offeredIn(courseId: number, withDrafts: boolean) {
  return rows<{ code: string; title: string; tab: string; status: ProgramStatus }>(`
    select p.code, p.title, t.title as tab, p.status
    from tab_item i
    join tab t on t.id = i.tab_id
    join program p on p.id = i.program_id
    where i.course_id = $1 and p.code is not null and ($2 or p.status = 'published')
    order by p.base_code, p.year desc, t.sort`, [courseId, withDrafts]);
}

export async function prerequisites(courseId: number, withDrafts: boolean) {
  return rows<{ id: number; required_id: number | null; code: string | null; title: string | null; note: string | null; status: CourseStatus | null }>(`
    select cp.id, cp.required_id, c.code, c.title, cp.note, c.status
    from course_prerequisite cp left join course c on c.id = cp.required_id
    where cp.course_id = $1 and (c.id is null or $2 or c.status in ('published', 'withdrawn'))
    order by c.code nulls last, cp.id`, [courseId, withDrafts]);
}

/** The course this one replaced, and the newer courses that replaced it. */
export async function courseHistory(course: CourseRow, withDrafts: boolean) {
  const older = course.replaces_id ? await row<{ code: string; title: string }>("select code, title from course where id = $1 and ($2 or status in ('published', 'withdrawn'))", [course.replaces_id, withDrafts]) : undefined;
  const newer = await rows<{ code: string; title: string; status: CourseStatus }>(
    `select code, title, status from course where replaces_id = $1 and code is not null and ($2 or status in ('published', 'withdrawn')) order by year desc`, [course.id, withDrafts]);
  return { older, newer };
}

export async function search(q: string, withDrafts: boolean) {
  const term = q.trim().slice(0, 100);
  if (!term) return { programs: [], courses: [] };
  const like = contains(term);
  const programs = await rows<{ code: string; title: string; status: ProgramStatus; type: string }>(
    `select code, title, status, type from program
     where code is not null and ($2 or status = 'published') and (code ilike $1 or title ilike $1)
     order by base_code, year desc limit 50`, [like, withDrafts]);
  const courses = await rows<{ code: string; title: string; status: CourseStatus; category: string | null; credits: number | null; credit_type: CreditType }>(
    `select code, title, status, category, credits, credit_type from course
     where code is not null and ($2 or status in ('published', 'withdrawn')) and (code ilike $1 or title ilike $1)
     order by (lower(title) = lower($3)) desc, base_code, year desc limit 100`, [like, withDrafts, term]);
  return { programs, courses };
}

/** Values already in use, for the dropdowns. */
export async function usedValues(column: "program.type" | "course.category" | "course.offered_by", db: Db = pool()) {
  const [table, col] = column.split(".");
  const r = await rows<{ v: string }>(`select distinct ${col} as v from ${table} where ${col} is not null order by 1`, [], db);
  return r.map((x) => x.v);
}

type CompareRow = {
  what: "same" | "moved" | "changed" | "added" | "removed";
  old_id: number | null; new_id: number | null; old_tabs: string[] | null; new_tabs: string[] | null;
};

/** 7.7 Two years side by side. */
export async function compare(oldProgramId: number, newProgramId: number) {
  const list = await rows<CompareRow>(`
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
    from old o where not exists (select 1 from pair p where p.old_id = o.course_id)`, [oldProgramId, newProgramId]);
  const ids = [...new Set(list.flatMap((r) => [r.old_id, r.new_id]).filter((x): x is number => x !== null))];
  const courses = await rows<{ id: number; code: string; title: string; l: number; t: number; p: number; credits: number | null; credit_type: CreditType; marks: Details["marks"] | null }>(
    `select id, code, title, l, t, p, credits, credit_type, details -> 'marks' as marks from course where id = any($1)`, [ids]);
  return { list, courses: new Map(courses.map((c) => [c.id, c])) };
}

// ---------- Proposed changes ----------

/** The open revision of a published program or course. */
export async function openRevision(entity: "program" | "course", liveId: number) {
  return row<{ id: number; status: ProgramStatus }>(`select id, status from ${entity} where revises_id = $1`, [liveId]);
}

/** The live row was changed after the changes were proposed: publishing them would undo that. */
export async function liveChanged(entity: "program" | "course", liveId: number) {
  return Boolean(await row(`
    select 1 from audit_log where entity = $1 and entity_id = $2
      and id > (select max(id) from audit_log where entity = $1 and entity_id = $2 and action = 'propose changes') limit 1`, [entity, liveId]));
}

const differs = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);

/** The parts of a program that its revision changes. Course changes are shown by compare(). */
export async function programChanges(live: ProgramRow, rev: ProgramRow) {
  const parts: string[] = ([["title", "Title"], ["type", "Type"], ["duration", "Duration"], ["overview", "Overview"], ["approval_note", "Approved by"], ["outcomes", "Outcomes"]] as const)
    .filter(([k]) => differs(live[k], rev[k])).map(([, label]) => label);
  const shape = (tabs: Tab[]) => {
    const titles = new Map(tabs.map((t) => [t.id, t.title]));
    return new Map(tabs.map((t) => [t.title, JSON.stringify([t.showTotal, t.note,
      t.items.map((r) => [r.course_id, r.placeholder, r.l, r.t, r.p, r.credits, r.opens_tab_id && titles.get(r.opens_tab_id)])])]));
  };
  const [a, b] = (await Promise.all([syllabus(live.id), syllabus(rev.id)])).map((list) => shape(groupTabs(list)));
  for (const [title, v] of b) if (!a.has(title)) parts.push(`New tab ${title}`); else if (a.get(title) !== v) parts.push(`Tab ${title}`);
  for (const title of a.keys()) if (!b.has(title)) parts.push(`Removed tab ${title}`);
  if (differs([...a.keys()].filter((t) => b.has(t)), [...b.keys()].filter((t) => a.has(t)))) parts.push("Order of tabs");
  return parts;
}

/** The parts of a course that its revision changes. */
export async function courseChanges(live: CourseRow, rev: CourseRow) {
  const fields = [["title", "Title"], ["category", "Category"], ["offered_by", "Offered by"], ["replaces_id", "Replaces"]] as const;
  const sections = [["objectives", "Objectives"], ["units", "Units"], ["outcomes", "Course outcomes"], ["copo", "CO-PO table"], ["marks", "Marks"],
    ["textbooks", "Textbooks"], ["references", "References"], ["extra", "Extra sections"]] as const;
  const pre = async (id: number) => (await prerequisites(id, true)).map((r) => [r.required_id, r.note]).sort();
  return [
    ...fields.filter(([k]) => differs(live[k], rev[k])).map(([, label]) => label),
    ...sections.filter(([k]) => differs(live.details[k], rev.details[k])).map(([, label]) => label),
    ...(differs(await pre(live.id), await pre(rev.id)) ? ["Prerequisites"] : []),
  ];
}