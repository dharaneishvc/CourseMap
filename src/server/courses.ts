import type pg from "pg";
import { z } from "zod";
import { row, rows, tx } from "./db";
import { audit, checkCode, fail, parse } from "./errors";
import { courseById, courseByCode, courseLabel, liveCourse, liveProgram, programLabel, usedValues, type CourseRow } from "./queries";
import { closeRevision } from "./review";
import { coursePublic, marksTotal, normCode, pickExisting } from "@/lib/rules";
import { cleanDetails, courseHours, creditsField, detailsSchema, type Details, type User } from "@/lib/types";

const courseFields = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(200),
  category: z.string().trim().max(40),
  offered_by: z.string().trim().max(100),
  l: courseHours, t: courseHours, p: courseHours,
  credits: creditsField,
  credit_type: z.enum(["graded", "pass_fail", "non_credit"]),
  code_pending: z.boolean(),
  replaces: z.string().trim().max(40),
});
export type CourseFields = z.input<typeof courseFields>;

function parseDetails(json: string | undefined | null): Details {
  if (!json) return {};
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { fail("The course details could not be read."); }
  const d = cleanDetails(parse(detailsSchema, raw));
  if (d.marks?.some((m) => !m.name)) fail("Every marks row needs a name.");
  if (d.extra?.some((e) => !e.title)) fail("Every extra section needs a title.");
  const codes = (d.outcomes ?? []).map((o) => o.code.toUpperCase()).filter(Boolean);
  if (new Set(codes).size !== codes.length) fail("Each outcome code can be used once.");
  return d;
}

/** Marks are locked on a published course once entered, whether they come from the form or a CSV file. */
export function sameMarks(a: Details["marks"], b: Details["marks"]) {
  const key = (marks: Details["marks"]) => JSON.stringify((marks ?? []).map((m) => [m.name, m.side, Number(m.weight), m.note ?? ""]));
  return key(a) === key(b);
}

async function dropdowns(c: pg.PoolClient, f: { category: string; offered_by: string }) {
  return {
    category: pickExisting(f.category, await usedValues("course.category", c)),
    offered_by: pickExisting(f.offered_by, await usedValues("course.offered_by", c)),
  };
}

/** The course this one replaces: typed code, or the newest earlier course with the same base code (7.5). */
export async function findReplaces(c: pg.PoolClient, code: string, typed: string, selfId?: number): Promise<number | null> {
  const replacement = typed ? await courseByCode(normCode(typed), c) : await row<{ id: number; code: string }>(
    `select id, code from course where base_code = substr($1, 3) and year < (left($1, 2)::int + case when left($1, 2) >= '70' then 1900 else 2000 end)
     order by year desc limit 1`, [code], c);
  if (!replacement) {
    if (typed) fail(`There is no course ${normCode(typed)} to replace.`);
    return null;
  }
  if (replacement.id === selfId) fail("A course cannot replace itself.");
  if (selfId) {
    const loop = await row(`
      with recursive ch as (select id, replaces_id from course where id = $1
        union select c.id, c.replaces_id from course c join ch on c.id = ch.replaces_id)
      select 1 from ch where id = $2`, [replacement.id, selfId], c);
    if (loop) fail(`${replacement.code} already comes after this course, so it cannot be the one replaced.`);
  }
  return replacement.id;
}

async function lockCourse(c: pg.PoolClient, user: User, id: number): Promise<CourseRow> {
  await c.query("select 1 from course where id = $1 for update", [id]);
  const course = await courseById(id, c);
  if (!course) fail("This course no longer exists.");
  if (course.status !== "draft" && user.level !== "admin") {
    fail(course.status === "review" ? "This course is waiting for review. Take it back to edit it." : "This course is published. Only an admin can correct it. Propose changes instead.");
  }
  return course;
}

/** On a published course, and on proposed changes to one, these stay as they are. */
function checkLocks(live: CourseRow, next: Pick<CourseRow, "l" | "t" | "p" | "credits" | "credit_type"> & { details: Details }) {
  const locked: string[] = [];
  if (live.l !== next.l || live.t !== next.t || live.p !== next.p) locked.push("L-T-P");
  if ((live.credits ?? null) !== (next.credits ?? null)) locked.push("credits");
  if (live.credit_type !== next.credit_type) locked.push("credit type");
  if (live.details.marks?.length && !sameMarks(live.details.marks, next.details.marks)) locked.push("marks");
  if (locked.length) fail(`On a published course these cannot change: ${locked.join(", ")}. Copy it as a new course with the new year instead, so older programs keep the old one.`);
  if (!live.details.marks?.length && next.details.marks?.length && marksTotal(next.details.marks) !== 100) {
    fail(`The marks add up to ${marksTotal(next.details.marks)}, not 100. On a published course they are locked once saved, so they must be complete.`);
  }
}

export async function createCourse(user: User, input: CourseFields & { code: string; details?: string }) {
  const code = checkCode(input.code);
  const f = parse(courseFields, input);
  const details = parseDetails(input.details);
  return tx(async (c) => {
    const existing = await courseByCode(code, c);
    if (existing) fail(`${code} is already used by "${existing.title}".`);
    const dd = await dropdowns(c, f);
    const replaces = await findReplaces(c, code, f.replaces);
    const r = await row<{ id: number }>(
      `insert into course (code, title, category, offered_by, l, t, p, credits, credit_type, code_pending, replaces_id, details)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
      [code, f.title, dd.category, dd.offered_by, f.l, f.t, f.p, f.credits, f.credit_type, f.code_pending, replaces, details], c);
    await audit(c, user, "create", "course", r!.id, null, { code, ...f, ...dd });
    return r!.id;
  });
}

export async function saveCourse(user: User, id: number, input: CourseFields & { code: string; details: string; version: string }) {
  const f = parse(courseFields, input);
  const details = parseDetails(input.details);
  return tx(async (c) => {
    const before = await lockCourse(c, user, id);
    if (before.version !== input.version) fail("Someone else changed this course. Reload the page to see their changes.");
    let code = before.code;
    if (!before.revises_id && normCode(input.code) !== before.code) {
      if (coursePublic(before.status) && !before.code_pending) fail("A published course keeps its code. Copy it as a new course instead.");
      code = checkCode(input.code);
      const other = await courseByCode(code, c);
      if (other) fail(`${code} is already used by "${other.title}".`);
    }
    const live = before.revises_id ? (await courseById(before.revises_id, c))! : before;
    if (coursePublic(live.status)) checkLocks(live, { ...f, details });
    const dd = await dropdowns(c, f);
    const replaces = f.replaces ? await findReplaces(c, code, f.replaces, live.id) : null;
    await c.query(
      `update course set code = $2, title = $3, category = $4, offered_by = $5, l = $6, t = $7, p = $8, credits = $9,
         credit_type = $10, code_pending = $11, replaces_id = $12, details = $13, updated_at = now() where id = $1`,
      [id, code, f.title, dd.category, dd.offered_by, f.l, f.t, f.p, f.credits, f.credit_type, before.revises_id ? before.code_pending : f.code_pending, replaces, details]);
    await audit(c, user, coursePublic(before.status) ? "correct" : "edit", "course", id, { ...before, version: undefined },
      { code, ...f, ...dd, replaces_id: replaces, details });
  });
}

/** Copies a course as a new draft with replaces set, and switches the chosen draft programs to it. */
export async function copyCourse(user: User, fromId: number, newCode: string, switchPrograms: number[] = []) {
  const code = checkCode(newCode);
  return tx(async (c) => {
    const from = await courseById(fromId, c);
    if (!from || from.revises_id) fail("The course to copy no longer exists.");
    const existing = await courseByCode(code, c);
    if (existing) fail(`${code} is already used by "${existing.title}".`);
    const r = await row<{ id: number }>(
      `insert into course (code, title, category, offered_by, l, t, p, credits, credit_type, replaces_id, details)
       select $2, title, category, offered_by, l, t, p, credits, credit_type, id, details from course where id = $1 returning id`,
      [fromId, code], c);
    const newId = r!.id;
    await c.query(
      `insert into course_prerequisite (course_id, required_id, note) select $2, required_id, note from course_prerequisite where course_id = $1`,
      [fromId, newId]);
    const switched: string[] = [];
    for (const pid of switchPrograms) {
      const p = await row<{ code: string; status: string }>(
        `select ${programLabel} as code, p.status from program p ${liveProgram} where p.id = $1 for update of p`,
        [pid], c);
      if (!p) continue;
      if (p.status !== "draft") fail(`${p.code} is not a draft. Published programs keep the old course.`);
      await c.query("update tab_item set course_id = $3 where program_id = $1 and course_id = $2", [pid, fromId, newId]);
      await c.query("update program set updated_at = now() where id = $1", [pid]);
      switched.push(p.code);
    }
    await audit(c, user, "copy", "course", newId, { from: from.code }, { code, switched });
    return newId;
  });
}

const courseSteps = {
  publish: { from: ["draft", "review"], to: "published", refuse: "This course is already published." },
  withdraw: { from: ["published"], to: "withdrawn", refuse: "Only a published course can be withdrawn." },
  restore: { from: ["withdrawn"], to: "published", refuse: "Only a withdrawn course can be offered again." },
};

/** Publishing a revision publishes its changes onto the live course. */
export async function setCourseStatus(user: User, id: number, action: keyof typeof courseSteps) {
  if (user.level !== "admin") fail("Only an admin can publish or withdraw a course.");
  const { from, to, refuse } = courseSteps[action] ?? fail("Unknown action.");
  return tx(async (c) => {
    // The live course and its revision, in id order, as every other step locks them.
    await c.query("select 1 from course where id = $1 or id = (select revises_id from course where id = $1) order by id for update", [id]);
    const course = await lockCourse(c, user, id);
    if (!from.includes(course.status)) fail(refuse);
    if (action === "publish" && course.details.marks?.length && marksTotal(course.details.marks) !== 100) {
      fail(`The marks add up to ${marksTotal(course.details.marks)}, not 100.`);
    }
    if (course.revises_id) return publishChanges(c, user, course);
    await c.query("update course set status = $2, review_note = null, updated_at = now() where id = $1", [id, to]);
    await audit(c, user, action, "course", id, { status: course.status }, { status: to });
  });
}

/** Starts a revision of a published course: a draft copy without a code, which students do not see. */
export async function proposeCourseChanges(user: User, liveId: number) {
  return tx(async (c) => {
    await c.query("select 1 from course where id = $1 for update", [liveId]);
    const live = await courseById(liveId, c);
    if (!live || live.revises_id) fail("This course no longer exists.");
    if (live.status !== "published") fail("This course is not published. Edit it directly.");
    const r = await row<{ id: number }>(
      `insert into course (revises_id, title, category, offered_by, l, t, p, credits, credit_type, code_pending, replaces_id, details)
       select id, title, category, offered_by, l, t, p, credits, credit_type, code_pending, replaces_id, details from course where id = $1 returning id`,
      [liveId], c);
    await c.query(
      `insert into course_prerequisite (course_id, required_id, note) select $2, required_id, note from course_prerequisite where course_id = $1`,
      [liveId, r!.id]);
    await audit(c, user, "propose changes", "course", liveId, null, { revision: r!.id });
    return r!.id;
  });
}

/** What the log keeps of a course when changes are published onto it. */
async function snapshot(c: pg.PoolClient, id: number) {
  return row(`
    select title, category, offered_by, l, t, p, credits, credit_type, replaces_id, details,
      (select json_agg(coalesce(r.code, cp.note) order by cp.id) from course_prerequisite cp left join course r on r.id = cp.required_id where cp.course_id = c.id) as prerequisites
    from course c where id = $1`, [id], c);
}

/** Copies a revision onto the live course, keeping the live id and code so links stay, then deletes the revision. */
async function publishChanges(c: pg.PoolClient, user: User, rev: CourseRow) {
  const live = (await courseById(rev.revises_id!, c))!;
  if (live.status !== "published") fail(`${live.code} is no longer published. Edit it directly instead.`);
  checkLocks(live, rev);
  const before = await snapshot(c, live.id);
  await c.query(
    `update course l set title = r.title, category = r.category, offered_by = r.offered_by, l = r.l, t = r.t, p = r.p, credits = r.credits,
       credit_type = r.credit_type, replaces_id = r.replaces_id, details = r.details, updated_at = now() from course r where l.id = $1 and r.id = $2`,
    [live.id, rev.id]);
  await c.query("delete from course_prerequisite where course_id = $1", [live.id]);
  await c.query(
    `insert into course_prerequisite (course_id, required_id, note) select $1, required_id, note from course_prerequisite where course_id = $2`,
    [live.id, rev.id]);
  await c.query("delete from course where id = $1", [rev.id]);
  await closeRevision(c, user, "publish changes", "course", rev.id, live.id, before, await snapshot(c, live.id));
}

/** What deleting a course would change, for the confirm message. */
export async function deleteImpact(courseId: number) {
  const [programs, prerequisiteOf] = await Promise.all([
    rows<{ code: string }>(`select distinct ${programLabel} as code from tab_item i join program p on p.id = i.program_id ${liveProgram} where i.course_id = $1 order by code`, [courseId]),
    rows<{ code: string }>(`select ${courseLabel} as code from course_prerequisite cp join course c on c.id = cp.course_id ${liveCourse} where cp.required_id = $1 order by code`, [courseId]),
  ]);
  return { programs: programs.map((p) => p.code), prerequisiteOf: prerequisiteOf.map((c) => c.code) };
}

/**
 * An editor deletes a draft that no published program or course uses; an admin any course. Wherever it was listed, the row stays as plain text
 * ("23CS202 Data Structures (course removed)") with its L-T-P and credits, so totals do not change.
 */
export async function deleteCourse(user: User, id: number) {
  return tx(async (c) => {
    const programsUsing = () => rows<{ id: number; code: string; status: string }>(
      `select distinct p.id, ${programLabel} as code, p.status from tab_item i join program p on p.id = i.program_id ${liveProgram} where i.course_id = $1 order by p.id`, [id], c);
    // Programs first, then the course: the same order as publishing a program, so the two cannot deadlock.
    await c.query("select 1 from program where id = any($1) order by id for update", [(await programsUsing()).map((p) => p.id)]);
    const course = await lockCourse(c, user, id);
    const used = await programsUsing();
    await c.query("select 1 from program where id = any($1) order by id for update", [used.map((p) => p.id)]);
    if (user.level !== "admin") {
      const locked = used.find((p) => p.status !== "draft");
      if (locked) fail(`It is in ${locked.code}, which is not a draft. Only an admin can delete it.`);
      const needs = await row<{ code: string }>(
        `select c.code from course c where c.status in ('published', 'withdrawn')
           and (c.replaces_id = $1 or exists (select 1 from course_prerequisite cp where cp.course_id = c.id and cp.required_id = $1))
         order by c.code limit 1`, [id], c);
      if (needs) fail(`${needs.code} is published and points to it as a prerequisite or the course it replaces. Only an admin can delete it.`);
    }
    const label = `${course.code} ${course.title} (course removed)`;
    await c.query("update tab_item set course_id = null, placeholder = $2, l = $3, t = $4, p = $5, credits = $6 where course_id = $1",
      [id, label, course.l, course.t, course.p, course.credits]);
    await c.query("update course_prerequisite set required_id = null, note = left($2 || coalesce(', ' || note, ''), 300) where required_id = $1", [id, label]);
    await c.query("update course set replaces_id = null where replaces_id = $1", [id]);
    await c.query("update program set updated_at = now() where id = any($1)", [used.map((p) => p.id)]);
    for (const p of used) await audit(c, user, "remove course", "program", p.id, { course: course.code }, { placeholder: label });
    await c.query("delete from course where id = $1", [id]);
    if (course.revises_id) await closeRevision(c, user, "discard changes", "course", id, course.revises_id, { revision: id }, null);
    else await audit(c, user, "delete", "course", id, { code: course.code, title: course.title, status: course.status }, null);
    return course.revises_id;
  });
}

export async function addPrerequisite(user: User, courseId: number, input: { code: string; note: string }) {
  const code = normCode(input.code);
  const note = input.note.trim().slice(0, 300) || null;
  if (!code && !note) fail("Type a course code, or plain words when there is no course to link.");
  return tx(async (c) => {
    const course = await lockCourse(c, user, courseId);
    let requiredId: number | null = null;
    if (code) {
      const r = await courseByCode(code, c);
      if (!r) fail(`There is no course ${code}. Type it as plain words instead.`);
      if (r.id === courseId || r.id === course.revises_id) fail("A course cannot need itself.");
      requiredId = r.id;
    } else if (await row("select 1 from course_prerequisite where course_id = $1 and required_id is null and lower(note) = lower($2)", [courseId, note], c)) {
      fail("That prerequisite is already listed.");
    }
    await c.query("insert into course_prerequisite (course_id, required_id, note) values ($1, $2, $3)", [courseId, requiredId, note]);
    await c.query("update course set updated_at = now() where id = $1", [courseId]);
    await audit(c, user, "add prerequisite", "course", course.id, null, { code: code || null, note });
  });
}

export async function removePrerequisite(user: User, prereqId: number) {
  return tx(async (c) => {
    const pr = await row<{ course_id: number; required_id: number | null; note: string | null }>(
      "select course_id, required_id, note from course_prerequisite where id = $1", [prereqId], c);
    if (!pr) return;
    await lockCourse(c, user, pr.course_id);
    await c.query("delete from course_prerequisite where id = $1", [prereqId]);
    await c.query("update course set updated_at = now() where id = $1", [pr.course_id]);
    await audit(c, user, "remove prerequisite", "course", pr.course_id, pr, null);
  });
}

/** Draft programs that use a course: the ones that can be switched to its copy. */
export async function draftProgramsUsing(courseId: number) {
  return rows<{ id: number; code: string; title: string }>(
    `select distinct p.id, ${programLabel} as code, p.title from tab_item i join program p on p.id = i.program_id ${liveProgram}
     where i.course_id = $1 and p.status = 'draft' order by code`, [courseId]);
}
