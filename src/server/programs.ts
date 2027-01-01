import type pg from "pg";
import { z } from "zod";
import { row, rows, tx } from "./db";
import { audit, checkCode, fail, parse } from "./errors";
import { courseByCode, programById, syllabus, usedValues, type ProgramRow } from "./queries";
import { closeRevision, reviewStep } from "./review";
import { coursePublic, marksTotal, normCode, pickExisting } from "@/lib/rules";
import { creditsField, outcomesSchema, placeholderHours, type User } from "@/lib/types";

const programFields = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(200),
  type: z.string().trim().min(1, "Choose or type a type, such as UG.").max(40),
  duration: z.preprocess((v) => (typeof v === "string" && !v.trim() ? null : v),
    z.coerce.number("Duration must be a number of years.").gt(0, "Duration must be more than 0.").max(10, "Duration is in years, at most 10.").nullable()),
  overview: z.string().trim().max(20000).transform((s) => s || null),
  approval_note: z.string().trim().max(300).transform((s) => s || null),
});
type ProgramFields = z.input<typeof programFields>;

/** Locks the program row for this transaction and checks the person may change it. */
async function lockProgram(c: pg.PoolClient, user: User, id: number): Promise<ProgramRow> {
  await c.query("select 1 from program where id = $1 for update", [id]);
  const p = await programById(id, c);
  if (!p) fail("This program no longer exists.");
  if (p.status !== "draft" && user.level !== "admin") {
    fail(p.status === "review" ? "This program is waiting for review. Take it back to edit it." : "This program is published. Only an admin can correct it. Propose changes instead.");
  }
  return p;
}

async function programOfTab(c: pg.PoolClient, tabId: number) {
  const r = await row<{ program_id: number }>("select program_id from tab where id = $1", [tabId], c);
  if (!r) fail("This tab no longer exists.");
  return r.program_id;
}

async function touch(c: pg.PoolClient, programId: number) {
  await c.query("update program set updated_at = now() where id = $1", [programId]);
}

export async function createProgram(user: User, input: { code: string; start?: { count: number; label: string } } & ProgramFields) {
  const code = checkCode(input.code);
  const f = parse(programFields, input);
  const count = Math.min(Math.max(Math.trunc(input.start?.count ?? 0), 0), 20);
  const label = (input.start?.label ?? "").trim().slice(0, 40);
  if (Boolean(count) !== Boolean(label)) fail("To start with tabs, enter both how many and their name, such as 8 and Semester.");
  return tx(async (c) => {
    const type = pickExisting(f.type, await usedValues("program.type", c))!;
    const p = await row<{ id: number }>(
      `insert into program (code, title, type, duration, overview, approval_note) values ($1,$2,$3,$4,$5,$6) returning id`,
      [code, f.title, type, f.duration, f.overview, f.approval_note], c);
    for (let i = 1; i <= count; i++) await c.query("insert into tab (program_id, title, sort) values ($1, $2, $3)", [p!.id, `${label} ${i}`, i]);
    await audit(c, user, "create", "program", p!.id, null, { code, ...f, type });
    return p!.id;
  });
}

export async function saveProgram(user: User, id: number, input: ProgramFields & { code?: string; version: string }) {
  const f = parse(programFields, input);
  return tx(async (c) => {
    const before = await lockProgram(c, user, id);
    if (before.version !== input.version) fail("Someone else changed this program. Reload the page to see their changes.");
    let code = before.code;
    if (!before.revises_id && input.code !== undefined && normCode(input.code) !== before.code) {
      if (before.status === "published") fail("A published program keeps its code. Copy it to a new code instead.");
      code = checkCode(input.code);
    }
    const type = pickExisting(f.type, await usedValues("program.type", c))!;
    await c.query(
      `update program set code = $2, title = $3, type = $4, duration = $5, overview = $6, approval_note = $7, updated_at = now() where id = $1`,
      [id, code, f.title, type, f.duration, f.overview, f.approval_note]);
    await audit(c, user, before.status === "published" ? "correct" : "edit", "program", id,
      { code: before.code, title: before.title, type: before.type, duration: before.duration, overview: before.overview, approval_note: before.approval_note },
      { code, ...f, type });
  });
}

export async function saveOutcomes(user: User, id: number, json: string, version: string) {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { fail("The outcomes could not be read."); }
  const o = parse(outcomesSchema, raw);
  const clean = {
    peo: o.peo.filter((x) => x.code || x.text),
    po: o.po.filter((x) => x.code || x.text),
    pso: o.pso.filter((x) => x.code || x.text),
  };
  for (const list of [clean.peo, clean.po, clean.pso]) {
    const codes = list.map((x) => x.code.toUpperCase()).filter(Boolean);
    if (new Set(codes).size !== codes.length) fail("Each outcome code can be used once in its list.");
  }
  return tx(async (c) => {
    const before = await lockProgram(c, user, id);
    if (before.outcomes_version !== version) fail("Someone else changed these outcomes. Reload the page to see their changes.");
    await c.query("update program set outcomes = $2, updated_at = now() where id = $1", [id, clean]);
    await audit(c, user, "edit outcomes", "program", id, before.outcomes, clean);
  });
}

/** Copies the tabs and rows of one program into another that has none. Placeholders point at the new tab with the same title. */
async function copyTabs(c: pg.PoolClient, fromId: number, toId: number) {
  await c.query(
    `insert into tab (program_id, title, sort, show_total, note) select $2, title, sort, show_total, note from tab where program_id = $1`,
    [fromId, toId]);
  await c.query(`
    insert into tab_item (program_id, tab_id, sort, course_id, placeholder, l, t, p, credits, opens_tab_id)
    select $2, nt.id, i.sort, i.course_id, i.placeholder, i.l, i.t, i.p, i.credits, no.id
    from tab_item i
    join tab ot on ot.id = i.tab_id
    join tab nt on nt.program_id = $2 and nt.title = ot.title
    left join tab oo on oo.id = i.opens_tab_id
    left join tab no on no.program_id = $2 and no.title = oo.title
    where i.program_id = $1`, [fromId, toId]);
}

/** Copies the program, its tabs and rows as a new draft. */
export async function copyProgram(user: User, fromId: number, newCode: string) {
  const code = checkCode(newCode);
  return tx(async (c) => {
    const from = await programById(fromId, c);
    if (!from || from.revises_id) fail("The program to copy no longer exists.");
    const p = await row<{ id: number }>(
      `insert into program (code, title, type, duration, overview, outcomes, approval_note)
       select $2, title, type, duration, overview, outcomes, null from program where id = $1 returning id`, [fromId, code], c);
    await copyTabs(c, fromId, p!.id);
    await audit(c, user, "copy", "program", p!.id, { from: from.code }, { code });
    return p!.id;
  });
}

/** Deleting a revision discards the proposed changes. Returns the live id then. */
export async function deleteProgram(user: User, id: number) {
  return tx(async (c) => {
    const p = await lockProgram(c, user, id);
    await c.query("delete from program where id = $1", [id]);
    if (p.revises_id) await closeRevision(c, user, "discard changes", "program", id, p.revises_id, { revision: id }, null);
    else await audit(c, user, "delete", "program", id, { code: p.code, title: p.title, status: p.status }, null);
    return p.revises_id;
  });
}

export const sendForReview = (user: User, id: number) => reviewStep(user, "program", id, "review");
export const sendBack = (user: User, id: number, note: string) => reviewStep(user, "program", id, "back", note);
export const takeBack = (user: User, id: number) => reviewStep(user, "program", id, "take back");

/** Starts a revision of a published program: a draft copy without a code, which students do not see. */
export async function proposeProgramChanges(user: User, liveId: number) {
  return tx(async (c) => {
    await c.query("select 1 from program where id = $1 for update", [liveId]);
    const live = await programById(liveId, c);
    if (!live || live.revises_id) fail("This program no longer exists.");
    if (live.status !== "published") fail("This program is not published. Edit it directly.");
    const r = await row<{ id: number }>(
      `insert into program (revises_id, title, type, duration, overview, outcomes, approval_note)
       select id, title, type, duration, overview, outcomes, approval_note from program where id = $1 returning id`, [liveId], c);
    await copyTabs(c, liveId, r!.id);
    await audit(c, user, "propose changes", "program", liveId, null, { revision: r!.id });
    return r!.id;
  });
}

/** What the log keeps of a program when changes are published onto it. */
async function snapshot(c: pg.PoolClient, id: number) {
  return row(`
    select title, type, duration, overview, outcomes, approval_note,
      (select json_agg(json_build_object('tab', t.title, 'rows',
        (select json_agg(coalesce(co.code, i.placeholder) order by i.sort, i.id) from tab_item i left join course co on co.id = i.course_id where i.tab_id = t.id))
        order by t.sort, t.id) from tab t where t.program_id = p.id) as tabs
    from program p where id = $1`, [id], c);
}

/** Copies a revision onto the live program, keeping the live id so links stay, then deletes the revision. */
async function publishChanges(c: pg.PoolClient, user: User, rev: ProgramRow, withCourses: boolean) {
  const liveId = rev.revises_id!;
  const live = (await programById(liveId, c))!;
  if (live.status !== "published") fail(`${live.code} is no longer published. Edit it directly instead.`);
  const check = await publishChecks(rev.id, withCourses, c);
  if (check.blocks.length) fail(`Cannot publish yet: ${check.blocks.join(" ")}`);
  await publishCourses(c, user, withCourses ? check.draftCourses : [], live.code);
  const before = await snapshot(c, liveId);
  await c.query(
    `update program l set title = r.title, type = r.type, duration = r.duration, overview = r.overview, outcomes = r.outcomes,
       approval_note = r.approval_note, updated_at = now() from program r where l.id = $1 and r.id = $2`, [liveId, rev.id]);
  await c.query("update tab_item set opens_tab_id = null where program_id = $1", [liveId]);
  await c.query("delete from tab where program_id = $1", [liveId]);
  await copyTabs(c, rev.id, liveId);
  await c.query("delete from program where id = $1", [rev.id]);
  await closeRevision(c, user, "publish changes", "program", rev.id, liveId, before, await snapshot(c, liveId));
  return check.warnings;
}

export async function unpublishProgram(user: User, id: number) {
  if (user.level !== "admin") fail("Only an admin can unpublish.");
  return tx(async (c) => {
    const p = await lockProgram(c, user, id);
    if (p.status !== "published") fail("This program is not published.");
    await c.query("update program set status = 'draft', updated_at = now() where id = $1", [id]);
    await audit(c, user, "unpublish", "program", id, { status: "published" }, { status: "draft" });
  });
}

type PublishCheck = {
  blocks: string[];
  warnings: string[];
  draftCourses: { id: number; code: string; title: string; status: string }[];
};

/** 7.6 What stops publishing, and what only warns. */
export async function publishChecks(programId: number, withCourses: boolean, db?: pg.PoolClient): Promise<PublishCheck> {
  const list = await syllabus(programId, db);
  const blocks: string[] = [];
  const warnings: string[] = [];
  const items = list.filter((r) => r.item_id);
  if (!items.some((r) => r.course_id)) blocks.push("The syllabus has no courses yet.");
  const seen = new Set<number>();
  const draftCourses: PublishCheck["draftCourses"] = [];
  for (const r of items) {
    if (!r.course_id) {
      if (!r.opens_tab_id) warnings.push(`"${r.title}" in ${r.tab} opens no tab.`);
      continue;
    }
    if (seen.has(r.course_id)) continue;
    seen.add(r.course_id);
    if (r.course_status === "draft" || r.course_status === "review") {
      draftCourses.push({ id: r.course_id, code: r.code!, title: r.title!, status: r.course_status });
      if (!withCourses) blocks.push(`${r.code} ${r.title} is still ${r.course_status === "draft" ? "a draft" : "in review"}. Publish it first, or publish it together with this program.`);
    }
    if (r.course_status === "withdrawn") warnings.push(`${r.code} ${r.title} is no longer offered.`);
    if (r.marks?.length && marksTotal(r.marks) !== 100) blocks.push(`The marks of ${r.code} add up to ${marksTotal(r.marks)}, not 100.`);
    if (r.code_pending) warnings.push(`${r.code} ${r.title} has a temporary code.`);
    if (!r.units) warnings.push(`${r.code} has no units yet.`);
    if (!r.marks?.length) warnings.push(`${r.code} has no marks yet.`);
  }
  return { blocks, warnings, draftCourses };
}

async function publishCourses(c: pg.PoolClient, user: User, courses: PublishCheck["draftCourses"], programCode: string) {
  for (const course of courses) {
    await c.query("update course set status = 'published', review_note = null, updated_at = now() where id = $1 and status in ('draft', 'review')", [course.id]);
    await audit(c, user, "publish", "course", course.id, { status: course.status }, { status: "published", with: programCode });
  }
}

/** Publishing a revision publishes its changes onto the live program. */
export async function publishProgram(user: User, id: number, withCourses: boolean) {
  if (user.level !== "admin") fail("Only an admin can publish.");
  return tx(async (c) => {
    // The live program and its revision, in id order, as every other step locks them.
    await c.query("select 1 from program where id = $1 or id = (select revises_id from program where id = $1) order by id for update", [id]);
    const p = await lockProgram(c, user, id);
    if (p.revises_id) return publishChanges(c, user, p, withCourses);
    if (p.status === "published") fail("This program is already published.");
    const check = await publishChecks(id, withCourses, c);
    if (check.blocks.length) fail(`Cannot publish yet: ${check.blocks.join(" ")}`);
    await publishCourses(c, user, withCourses ? check.draftCourses : [], p.code);
    await c.query("update program set status = 'published', review_note = null, published_at = now(), updated_at = now() where id = $1", [id]);
    await audit(c, user, "publish", "program", id, { status: p.status }, { status: "published" });
    return check.warnings;
  });
}

// ---------- Tabs ----------

const tabFields = z.object({
  title: z.string().trim().min(1, "Enter a tab title.").max(80),
  show_total: z.boolean(),
  note: z.string().trim().max(1000).transform((s) => s || null),
});

/** Tab titles are compared ignoring case: "Semester 1" and "semester 1" would share one ?tab= link. */
async function checkTabTitle(c: pg.PoolClient, programId: number, title: string, exceptId = 0) {
  if (await row("select 1 from tab where program_id = $1 and lower(title) = lower($2) and id <> $3", [programId, title, exceptId], c))
    fail("This program already has a tab with that title.");
}

export async function addTab(user: User, programId: number, input: z.input<typeof tabFields>) {
  const f = parse(tabFields, input);
  return tx(async (c) => {
    await lockProgram(c, user, programId);
    await checkTabTitle(c, programId, f.title);
    const t = await row<{ id: number }>(
      `insert into tab (program_id, title, sort, show_total, note)
       values ($1, $2, coalesce((select max(sort) from tab where program_id = $1), 0) + 1, $3, $4) returning id`,
      [programId, f.title, f.show_total, f.note], c);
    await touch(c, programId);
    await audit(c, user, "add tab", "program", programId, null, f);
    return t!.id;
  });
}

/** "8 x Semester" adds Semester 1 to Semester 8, skipping titles that already exist. */
export async function addTabSet(user: User, programId: number, count: number, label: string) {
  const n = Math.trunc(count);
  const name = label.trim();
  if (!(n >= 1 && n <= 20)) fail("Choose between 1 and 20 tabs.");
  if (!name || name.length > 60) fail("Enter a name such as Semester, Trimester or Year.");
  return tx(async (c) => {
    await lockProgram(c, user, programId);
    for (let i = 1; i <= n; i++) {
      await c.query(
        `insert into tab (program_id, title, sort)
         select $1, $2, coalesce((select max(sort) from tab where program_id = $1), 0) + 1
         where not exists (select 1 from tab where program_id = $1 and lower(title) = lower($2))`,
        [programId, `${name} ${i}`]);
    }
    await touch(c, programId);
    await audit(c, user, "add tabs", "program", programId, null, { count: n, label: name });
  });
}

export async function saveTab(user: User, tabId: number, input: z.input<typeof tabFields>) {
  const f = parse(tabFields, input);
  return tx(async (c) => {
    const programId = await programOfTab(c, tabId);
    await lockProgram(c, user, programId);
    await checkTabTitle(c, programId, f.title, tabId);
    const before = await row("select title, show_total, note from tab where id = $1", [tabId], c);
    await c.query("update tab set title = $2, show_total = $3, note = $4 where id = $1", [tabId, f.title, f.show_total, f.note]);
    await touch(c, programId);
    await audit(c, user, "edit tab", "program", programId, before, f);
  });
}

export async function deleteTab(user: User, tabId: number) {
  return tx(async (c) => {
    const programId = await programOfTab(c, tabId);
    await lockProgram(c, user, programId);
    const opener = await row<{ placeholder: string; tab: string }>(
      `select i.placeholder, t.title as tab from tab_item i join tab t on t.id = i.tab_id where i.opens_tab_id = $1 limit 1`, [tabId], c);
    if (opener) fail(`"${opener.placeholder}" in ${opener.tab} opens this tab. Change that placeholder first.`);
    const before = await row(`
      select t.title, t.show_total, t.note,
        (select json_agg(coalesce(c.code, i.placeholder) order by i.sort, i.id) from tab_item i left join course c on c.id = i.course_id where i.tab_id = t.id) as rows
      from tab t where t.id = $1`, [tabId], c);
    await c.query("delete from tab where id = $1", [tabId]);
    await touch(c, programId);
    await audit(c, user, "delete tab", "program", programId, before, null);
  });
}

/** Swaps one entry with its neighbour and saves the new order. Null when it is already at that end. */
async function swap(c: pg.PoolClient, table: "tab" | "tab_item", list: { id: number }[], id: number, dir: -1 | 1) {
  const from = list.findIndex((x) => x.id === id);
  const to = from + dir;
  if (!list[from] || !list[to]) return null;
  [list[from], list[to]] = [list[to], list[from]];
  for (const [i, x] of list.entries()) await c.query(`update ${table} set sort = $2 where id = $1`, [x.id, i + 1]);
  return { from: from + 1, to: to + 1 };
}

export async function moveTab(user: User, tabId: number, dir: -1 | 1) {
  return tx(async (c) => {
    const programId = await programOfTab(c, tabId);
    const program = await lockProgram(c, user, programId);
    const list = await rows<{ id: number; title: string }>("select id, title from tab where program_id = $1 order by sort, id", [programId], c);
    const moved = await swap(c, "tab", list, tabId, dir);
    if (!moved) return;
    await touch(c, programId);
    if (program.status === "published") {
      const tab = list[moved.to - 1].title;
      await audit(c, user, "move tab", "program", programId, { tab, position: moved.from }, { tab, position: moved.to });
    }
  });
}

/** Copies a tab with its rows from any program, for example the same elective list. */
export async function copyTab(user: User, programId: number, sourceTabId: number, title: string) {
  const name = parse(tabFields.shape.title, title);
  return tx(async (c) => {
    const program = await lockProgram(c, user, programId);
    const src = await row<{ program_id: number }>("select program_id from tab where id = $1", [sourceTabId], c);
    if (!src) fail("The tab to copy no longer exists.");
    await checkTabTitle(c, programId, name);
    if (program.status === "published" && await row(
      "select 1 from tab_item i join course c on c.id = i.course_id where i.tab_id = $1 and c.status in ('draft', 'review') limit 1",
      [sourceTabId], c)) fail("Publish the draft courses before copying this tab to a published program.");
    const t = await row<{ id: number }>(
      `insert into tab (program_id, title, sort, show_total, note)
       select $1, $2, coalesce((select max(sort) from tab where program_id = $1), 0) + 1, show_total, note from tab where id = $3 returning id`,
      [programId, name, sourceTabId], c);
    await c.query(`
      insert into tab_item (program_id, tab_id, sort, course_id, placeholder, l, t, p, credits, opens_tab_id)
      select $1, $2, i.sort, i.course_id, i.placeholder, i.l, i.t, i.p, i.credits, no.id
      from tab_item i
      left join tab oo on oo.id = i.opens_tab_id
      left join tab no on no.program_id = $1 and lower(no.title) = lower(oo.title) and no.id <> $2
      where i.tab_id = $3`, [programId, t!.id, sourceTabId]);
    await touch(c, programId);
    await audit(c, user, "copy tab", "program", programId, { from_tab: sourceTabId }, { title: name });
    return t!.id;
  });
}

// ---------- Rows in a tab ----------

const placeholderFields = z.object({
  placeholder: z.string().trim().min(1, "Enter the placeholder text, such as Professional Elective 1.").max(200),
  l: placeholderHours, t: placeholderHours, p: placeholderHours,
  credits: creditsField,
  opens_tab_id: z.union([z.literal("").transform(() => null), z.coerce.number().int()]).nullable(),
});
type PlaceholderFields = z.input<typeof placeholderFields>;

async function checkOpens(c: pg.PoolClient, programId: number, tabId: number, opens: number | null) {
  if (opens === null) return;
  if (opens === tabId) fail("A placeholder cannot open its own tab.");
  const ok = await row("select 1 from tab where id = $1 and program_id = $2", [opens, programId], c);
  if (!ok) fail("A placeholder can open only a tab of the same program.");
}

export async function addCourseToTab(user: User, tabId: number, rawCode: string) {
  const code = normCode(rawCode);
  if (!code) fail("Type a course code.");
  return tx(async (c) => {
    const programId = await programOfTab(c, tabId);
    const program = await lockProgram(c, user, programId);
    const course = await courseByCode(code, c);
    if (!course) fail(`There is no course ${code}. Add it under Courses first.`);
    if (course.status === "withdrawn") fail(`${code} is no longer offered.`);
    if (program.status === "published" && !coursePublic(course.status)) fail(`${code} is not published yet. Publish it first.`);
    await c.query(
      `insert into tab_item (program_id, tab_id, sort, course_id)
       values ($1, $2, coalesce((select max(sort) from tab_item where tab_id = $2), 0) + 1, $3)`, [programId, tabId, course.id]);
    await touch(c, programId);
    await audit(c, user, "add course", "program", programId, null, { tab: tabId, course: code });
  });
}

export async function addPlaceholder(user: User, tabId: number, input: PlaceholderFields) {
  const f = parse(placeholderFields, input);
  return tx(async (c) => {
    const programId = await programOfTab(c, tabId);
    await lockProgram(c, user, programId);
    await checkOpens(c, programId, tabId, f.opens_tab_id);
    await c.query(
      `insert into tab_item (program_id, tab_id, sort, placeholder, l, t, p, credits, opens_tab_id)
       values ($1, $2, coalesce((select max(sort) from tab_item where tab_id = $2), 0) + 1, $3, $4, $5, $6, $7, $8)`,
      [programId, tabId, f.placeholder, f.l, f.t, f.p, f.credits, f.opens_tab_id]);
    await touch(c, programId);
    await audit(c, user, "add placeholder", "program", programId, null, { tab: tabId, ...f });
  });
}

export async function savePlaceholder(user: User, itemId: number, input: PlaceholderFields) {
  const f = parse(placeholderFields, input);
  return tx(async (c) => {
    const it = await row<{ program_id: number; tab_id: number; course_id: number | null }>("select program_id, tab_id, course_id from tab_item where id = $1", [itemId], c);
    if (!it) fail("This row no longer exists.");
    if (it.course_id) fail("A course row takes its credits from the course page.");
    await lockProgram(c, user, it.program_id);
    await checkOpens(c, it.program_id, it.tab_id, f.opens_tab_id);
    const before = await row("select placeholder, l, t, p, credits, opens_tab_id from tab_item where id = $1", [itemId], c);
    await c.query("update tab_item set placeholder = $2, l = $3, t = $4, p = $5, credits = $6, opens_tab_id = $7 where id = $1",
      [itemId, f.placeholder, f.l, f.t, f.p, f.credits, f.opens_tab_id]);
    await touch(c, it.program_id);
    await audit(c, user, "edit placeholder", "program", it.program_id, before, f);
  });
}

export async function deleteItem(user: User, itemId: number) {
  return tx(async (c) => {
    const it = await row<{ program_id: number; tab: string; course: string | null; placeholder: string | null }>(`
      select i.program_id, t.title as tab, c.code as course, i.placeholder
      from tab_item i join tab t on t.id = i.tab_id left join course c on c.id = i.course_id where i.id = $1`, [itemId], c);
    if (!it) return;
    await lockProgram(c, user, it.program_id);
    await c.query("delete from tab_item where id = $1", [itemId]);
    await touch(c, it.program_id);
    await audit(c, user, "remove row", "program", it.program_id, it, null);
  });
}

/** Up or down inside its tab, or into another tab of the same program (at the end). */
export async function moveItem(user: User, itemId: number, dir: -1 | 1 | { toTab: number }) {
  return tx(async (c) => {
    const it = await row<{ program_id: number; tab_id: number; opens_tab_id: number | null; row: string; tab: string }>(`
      select i.program_id, i.tab_id, i.opens_tab_id, coalesce(c.code, i.placeholder) as row, t.title as tab
      from tab_item i join tab t on t.id = i.tab_id left join course c on c.id = i.course_id where i.id = $1`, [itemId], c);
    if (!it) fail("This row no longer exists.");
    const program = await lockProgram(c, user, it.program_id);
    let before: object, after: object;
    if (typeof dir === "object") {
      if (dir.toTab === it.tab_id) return;
      if (dir.toTab === it.opens_tab_id) fail("A placeholder cannot be moved into the tab it opens.");
      const target = await row<{ title: string }>("select title from tab where id = $1 and program_id = $2", [dir.toTab, it.program_id], c);
      if (!target) fail("Choose a tab of the same program.");
      await c.query(
        `update tab_item set tab_id = $2, sort = coalesce((select max(sort) from tab_item where tab_id = $2), 0) + 1 where id = $1`,
        [itemId, dir.toTab]);
      [before, after] = [{ row: it.row, tab: it.tab }, { row: it.row, tab: target.title }];
    } else {
      const list = await rows<{ id: number }>("select id from tab_item where tab_id = $1 order by sort, id", [it.tab_id], c);
      const moved = await swap(c, "tab_item", list, itemId, dir);
      if (!moved) return;
      [before, after] = [{ row: it.row, tab: it.tab, position: moved.from }, { row: it.row, tab: it.tab, position: moved.to }];
    }
    await touch(c, it.program_id);
    if (program.status === "published") await audit(c, user, "move row", "program", it.program_id, before, after);
  });
}
