import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSample } from "../../db/sample.ts";
import { adminCourses, listAccess, listLog, resetSignIn, saveAccess } from "@/server/admin";
import * as C from "@/server/courses";
import { pool, row, rows } from "@/server/db";
import { messageOf } from "@/server/errors";
import * as P from "@/server/programs";
import { exportCsv } from "@/server/csv";
import {
  courseByCode, courseById, courseChanges, courseHistory, groupTabs, liveChanged, offeredIn, prerequisites, prerequisitesOf, programByCode, programById, programChanges,
  programCodes, programCourses, renamedTo, search, syllabus,
} from "@/server/queries";
import { reviewStep } from "@/server/review";
import type { User } from "@/lib/types";

const admin: User = { username: "admin@sample.edu", level: "admin" };
const editor: User = { username: "editor@sample.edu", level: "editor" };

/** The message a form would show for this call. */
async function msg(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return messageOf(e);
  }
  throw new Error("Expected an error");
}

async function program(code: string) {
  const p = await programByCode(code);
  if (!p) throw new Error(`No program ${code}`);
  return p;
}

async function course(code: string) {
  const c = await courseByCode(code);
  if (!c) throw new Error(`No course ${code}`);
  return c;
}

async function tabs(programId: number) {
  return groupTabs(await syllabus(programId));
}

const courseInput = (o: Partial<C.CourseFields> = {}): C.CourseFields => ({
  title: "Test Course", category: "core", offered_by: "", l: 3, t: 0, p: 0, credits: 3, credit_type: "graded", code_pending: false, replaces: "", ...o,
});

beforeAll(async () => {
  const c = await pool().connect();
  try { await loadSample(c); } finally { c.release(); }
});

afterAll(async () => {
  await pool().end();
});

describe("sample data", () => {
  it("loads programs with tabs and placeholders", async () => {
    const p = await program("23BTECH-CSE");
    const t = await tabs(p.id);
    expect(t.length).toBeGreaterThan(8);
    expect(t.flatMap((x) => x.items).some((r) => r.placeholder && r.opens_tab_id)).toBe(true);
  });

  it("has no published program that the publish checks would block", async () => {
    for (const p of await rows<{ id: number; code: string }>("select id, code from program where status = 'published'")) {
      expect((await P.publishChecks(p.id, false)).blocks, p.code).toEqual([]);
    }
  });

  it("lists each course of a program once, in syllabus order, with prerequisites, for the full syllabus", async () => {
    const p = await program("23BTECH-CSE");
    const inOrder = [...new Set((await syllabus(p.id)).flatMap((r) => (r.course_id ? [r.course_id] : [])))];
    const listed = await programCourses(p.id, true);
    expect(listed.map((c) => c.id)).toEqual(inOrder);
    const pre = await prerequisitesOf(listed.map((c) => c.id), true);
    expect(pre.get((await course("23CS416")).id)?.map((x) => x.code)).toEqual(["23CS315"]);
  });
});

describe("programs", () => {
  let id: number;

  it("checks the code and reuses existing types", async () => {
    expect(await msg(P.createProgram(editor, { code: "BTECH-X", title: "X", type: "UG", duration: "4", overview: "", approval_note: "" }))).toMatch(/two-digit year/);
    expect(await msg(P.createProgram(editor, { code: "30BTECH-X", title: "X", type: "UG", duration: "abc", overview: "", approval_note: "" }))).toBe("Duration must be a number of years.");
    id = await P.createProgram(editor, { code: "30btech-test", title: "Test", type: "ug", duration: "4", overview: "", approval_note: "", start: { count: 8, label: "Semester" } });
    const p = await program("30BTECH-TEST");
    expect(p.type).toBe("UG");
    expect(p.status).toBe("draft");
    expect((await tabs(id)).map((t) => t.title)).toEqual(Array.from({ length: 8 }, (_, i) => `Semester ${i + 1}`));
  });

  it("refuses a code that is taken", async () => {
    expect(await msg(P.createProgram(editor, { code: "30BTECH-TEST", title: "Again", type: "UG", duration: "", overview: "", approval_note: "" })))
      .toBe("That program code is already used.");
  });

  it("refuses a stale save, but only when the same form was changed", async () => {
    const p = await program("30BTECH-TEST");
    await P.saveTab(editor, (await tabs(id))[0].id, { title: "Semester 1", show_total: true, note: "Changed" });
    await P.saveProgram(editor, id, { code: p.code, title: "Test 2", type: "UG", duration: "4", overview: "**Hi**", approval_note: "", version: p.version });
    expect(await msg(P.saveProgram(editor, id, { title: "Old tab", type: "UG", duration: "4", overview: "", approval_note: "", version: p.version })))
      .toMatch(/Someone else changed/);
  });

  it("validates outcomes", async () => {
    const version = (await program("30BTECH-TEST")).outcomes_version;
    expect(await msg(P.saveOutcomes(editor, id, "{bad", version))).toMatch(/could not be read/);
    expect(await msg(P.saveOutcomes(editor, id, JSON.stringify({ po: [{ code: "PO1", text: "a" }, { code: "po1", text: "b" }] }), version))).toMatch(/once/);
    await P.saveOutcomes(editor, id, JSON.stringify({ po: [{ code: "PO1", text: "a" }, { code: "", text: "" }] }), version);
    await expect(P.saveOutcomes(editor, id, JSON.stringify({ po: [{ code: "PO1", text: "obsolete" }] }), version)).rejects.toThrow(/Someone else changed/);
    expect((await program("30BTECH-TEST")).outcomes).toEqual({ peo: [], po: [{ code: "PO1", text: "a" }], pso: [] });
  });

  it("keeps editors out of published programs", async () => {
    const p = await program("23BTECH-CSE");
    expect(await msg(P.saveProgram(editor, p.id, { title: "x", type: "UG", duration: "4", overview: "", approval_note: "", version: p.version }))).toMatch(/Only an admin/);
    expect(await msg(P.saveProgram(admin, p.id, { code: "23BTECH-CSX", title: p.title, type: "UG", duration: "4", overview: "", approval_note: "", version: p.version })))
      .toMatch(/keeps its code/);
    expect(await msg(P.deleteProgram(editor, p.id))).toMatch(/Only an admin/);
  });

  it("lets an admin delete a published program with its tabs, and keeps its courses", async () => {
    const id = await P.copyProgram(admin, (await program("23BTECH-CSE")).id, "39BTECH-DEL");
    await P.publishProgram(admin, id, false);
    expect((await program("39BTECH-DEL")).status).toBe("published");
    expect(await msg(P.deleteProgram(editor, id))).toMatch(/Only an admin/);
    await P.deleteProgram(admin, id);
    expect(await programByCode("39BTECH-DEL")).toBeFalsy();
    expect(await row("select 1 from tab where program_id = $1", [id])).toBeFalsy();
    expect(await row("select 1 from tab_item where program_id = $1", [id])).toBeFalsy();
    expect(await course("23CS202")).toBeTruthy();
    expect((await tabs((await program("23BTECH-CSE")).id)).length).toBeGreaterThan(8);
    expect(await row("select 1 from audit_log where action = 'delete' and entity = 'program' and entity_id = $1", [id])).toBeTruthy();
    const { list } = await listLog({ entity: "program", username: "", q: "39BTECH-DEL", page: 1 });
    expect(list.map((l) => [l.action, l.code, l.deleted_code])).toEqual(["delete", "publish", "copy"].map((action) => [action, null, "39BTECH-DEL"]));
    expect(await msg(P.deleteProgram(admin, id))).toMatch(/no longer exists/);
  });

  it("does not create a program without the tabs that were half filled in", async () => {
    const input = { code: "39BTECH-TABS", title: "Tabs", type: "UG", duration: "4", overview: "", approval_note: "" };
    for (const start of [{ count: 8, label: " " }, { count: 0, label: "Semester" }]) expect(await msg(P.createProgram(editor, { ...input, start }))).toMatch(/both how many and their name/);
    expect(await programByCode("39BTECH-TABS")).toBeFalsy();
  });

  it("handles tab titles, sets and order", async () => {
    const [s1, s2] = await tabs(id);
    expect(await msg(P.addTab(editor, id, { title: "Semester 1", show_total: true, note: "" }))).toBe("This program already has a tab with that title.");
    expect(await msg(P.addTab(editor, id, { title: "semester 1", show_total: true, note: "" }))).toBe("This program already has a tab with that title.");
    expect(await msg(P.saveTab(editor, s2.id, { title: "SEMESTER 1", show_total: true, note: "" }))).toBe("This program already has a tab with that title.");
    expect(await msg(P.copyTab(editor, id, s2.id, "Semester 1"))).toBe("This program already has a tab with that title.");
    await P.saveTab(editor, s2.id, { title: "semester 2", show_total: true, note: "" });
    await P.addTabSet(editor, id, 9, "Semester");
    expect((await tabs(id)).length).toBe(9);
    await P.saveTab(editor, s2.id, { title: "Semester 2", show_total: true, note: "" });
    await P.moveTab(editor, s2.id, -1);
    expect((await tabs(id)).slice(0, 2).map((t) => t.id)).toEqual([s2.id, s1.id]);
    await P.moveTab(editor, s2.id, -1);
    expect((await tabs(id))[0].id).toBe(s2.id);
  });

  it("adds courses and placeholders with their rules", async () => {
    const t = await tabs(id);
    const [a, b] = [t[0], t[1]];
    await P.addCourseToTab(editor, a.id, " 23cs202 ");
    expect(await msg(P.addCourseToTab(editor, a.id, "23CS202"))).toBe("That course is already in this tab.");
    expect(await msg(P.addCourseToTab(editor, a.id, "99NOPE"))).toMatch(/There is no course 99NOPE/);
    expect(await msg(P.addCourseToTab(editor, a.id, "19CS414"))).toMatch(/no longer offered/);

    const other = (await tabs((await program("23BTECH-ECE")).id))[0];
    const ph = { placeholder: "Elective 1", l: "3", t: "0", p: "0", credits: "3" };
    expect(await msg(P.addPlaceholder(editor, a.id, { ...ph, opens_tab_id: String(a.id) }))).toMatch(/own tab/);
    expect(await msg(P.addPlaceholder(editor, a.id, { ...ph, opens_tab_id: String(other.id) }))).toMatch(/same program/);
    expect(await msg(P.addPlaceholder(editor, a.id, { ...ph, credits: "2.25", opens_tab_id: "" }))).toMatch(/one decimal place/);
    expect(await msg(P.addPlaceholder(editor, a.id, { ...ph, l: "1.5", opens_tab_id: "" }))).toBe("Hours are whole numbers.");
    await P.addPlaceholder(editor, a.id, { ...ph, opens_tab_id: String(b.id) });

    const item = (await tabs(id))[0].items.find((r) => r.placeholder)!;
    expect(await msg(P.moveItem(editor, item.item_id!, { toTab: b.id }))).toMatch(/into the tab it opens/);
    expect(await msg(P.moveItem(editor, item.item_id!, { toTab: other.id }))).toMatch(/same program/);
    expect(await msg(P.deleteTab(editor, b.id))).toMatch(/opens this tab/);

    await P.moveItem(editor, item.item_id!, -1);
    expect((await tabs(id))[0].items.map((r) => r.title)).toEqual(["Elective 1", "Data Structures and Algorithms"]);
    const dsa = (await tabs(id))[0].items[1];
    expect(await msg(P.savePlaceholder(editor, dsa.item_id!, { ...ph, opens_tab_id: "" }))).toMatch(/takes its credits/);
  });

  it("does not move a course into a tab that already has it", async () => {
    const t = await tabs(id);
    await P.addCourseToTab(editor, t[2].id, "23CS202");
    const row2 = (await tabs(id))[2].items[0];
    expect(await msg(P.moveItem(editor, row2.item_id!, { toTab: t[0].id }))).toBe("That course is already in this tab.");
  });

  it("copies a tab with placeholders pointing inside the program", async () => {
    const src = (await tabs((await program("23BTECH-CSE")).id)).find((t) => t.title === "Free Electives")!;
    const newTab = await P.copyTab(editor, id, src.id, "Free Electives");
    const copied = (await tabs(id)).find((t) => t.id === newTab)!;
    expect(copied.items.map((r) => r.code)).toEqual(src.items.map((r) => r.code));
  });

  it("copies a whole program with placeholder links", async () => {
    const from = await program("23BTECH-CSE");
    const newId = await P.copyProgram(editor, from.id, "31btech-cse");
    const [a, b] = [await tabs(from.id), await tabs(newId)];
    expect(b.map((t) => [t.title, t.items.length])).toEqual(a.map((t) => [t.title, t.items.length]));
    const newTabIds = new Set(b.map((t) => t.id));
    for (const r of b.flatMap((t) => t.items)) if (r.opens_tab_id) expect(newTabIds.has(r.opens_tab_id)).toBe(true);
    expect((await program("31BTECH-CSE")).status).toBe("draft");
    expect(await msg(P.copyProgram(editor, from.id, "31BTECH-CSE"))).toBe("That program code is already used.");
  });
});

describe("review and publish", () => {
  it("keeps draft courses out of live syllabuses and public course relationships", async () => {
    const liveProgram = await program("23BTECH-CSE");
    const draftId = await C.createCourse(editor, { ...courseInput(), code: "28TEST-PRIVATE" });
    const liveId = await C.createCourse(editor, { ...courseInput({ replaces: "28TEST-PRIVATE" }), code: "29TEST-PRIVATE" });
    await C.addPrerequisite(editor, liveId, { code: "28TEST-PRIVATE", note: "" });
    await C.setCourseStatus(admin, liveId, "publish");
    const publishedCourse = await course("29TEST-PRIVATE");
    expect(await prerequisites(liveId, false)).toEqual([]);
    expect(await prerequisites(liveId, true)).toMatchObject([{ required_id: draftId }]);
    expect((await courseHistory(publishedCourse, false)).older).toBeUndefined();
    expect((await courseHistory(publishedCourse, true)).older?.code).toBe("28TEST-PRIVATE");
    const [target] = await tabs(liveProgram.id);
    await expect(P.addCourseToTab(admin, target.id, "28TEST-PRIVATE")).rejects.toThrow(/Publish it first/);
    const draftProgram = await program("26MTECH-DS");
    const [source] = await tabs(draftProgram.id);
    await P.addCourseToTab(admin, source.id, "28TEST-PRIVATE");
    expect((await programCourses(draftProgram.id, false)).map((c) => c.code)).not.toContain("28TEST-PRIVATE");
    expect((await programCourses(draftProgram.id, true)).map((c) => c.code)).toContain("28TEST-PRIVATE");
    expect((await prerequisitesOf([liveId], false)).get(liveId)).toBeUndefined();
    expect((await prerequisitesOf([liveId], true)).get(liveId)).toMatchObject([{ required_id: draftId }]);
    await expect(P.copyTab(admin, liveProgram.id, source.id, "Draft courses")).rejects.toThrow(/Publish the draft courses/);
  });

  it("logs what moved and what a deleted tab held on a published syllabus", async () => {
    const p = await program("19BTECH-CSE");
    const [first, second] = await tabs(p.id);
    const [a, b] = second.items;
    await P.moveTab(admin, first.id, 1);
    await P.moveItem(admin, a.item_id!, 1);
    await P.moveItem(admin, b.item_id!, { toTab: first.id });
    await P.deleteTab(admin, second.id);
    const log = await rows("select action, before, after from audit_log where entity = 'program' and entity_id = $1 order by id", [p.id]);
    expect(log).toMatchObject([
      { action: "move tab", before: { tab: first.title, position: 1 }, after: { tab: first.title, position: 2 } },
      { action: "move row", before: { row: a.code, tab: second.title, position: 1 }, after: { row: a.code, position: 2 } },
      { action: "move row", before: { row: b.code, tab: second.title }, after: { row: b.code, tab: first.title } },
      { action: "delete tab", before: { title: second.title, rows: [a.code, ...second.items.slice(2).map((r) => r.code)] } },
    ]);
  });

  it("blocks an empty program and lets admins send back with a note", async () => {
    const id = await P.createProgram(editor, { code: "30MINOR-EMPTY", title: "Empty", type: "Minor", duration: "", overview: "", approval_note: "" });
    expect((await P.publishChecks(id, true)).blocks).toContain("The syllabus has no courses yet.");
    await P.sendForReview(editor, id);
    expect(await msg(P.saveProgram(editor, id, { title: "x", type: "Minor", duration: "", overview: "", approval_note: "", version: "" }))).toMatch(/waiting for review/);
    expect(await msg(P.sendBack(editor, id, "no"))).toMatch(/Only an admin/);
    expect(await msg(P.sendBack(admin, id, "  "))).toMatch(/what needs to change/);
    await P.sendBack(admin, id, "Add the courses");
    expect((await programByCode("30MINOR-EMPTY"))!.review_note).toBe("Add the courses");
    expect(await msg(P.publishProgram(admin, id, true))).toMatch(/no courses yet/);
  });

  it("publishes draft courses together, and blocks bad marks", async () => {
    const id = await P.createProgram(editor, { code: "30MINOR-PUB", title: "Pub", type: "Minor", duration: "", overview: "", approval_note: "" });
    const tab = await P.addTab(editor, id, { title: "Courses", show_total: true, note: "" });
    const cid = await C.createCourse(editor, { code: "30PUB101", ...courseInput() });
    await P.addCourseToTab(editor, tab, "30PUB101");
    expect((await P.publishChecks(id, false)).blocks.join()).toMatch(/still a draft/);
    expect(await msg(P.publishProgram(editor, id, true))).toMatch(/Only an admin/);

    const c = await course("30PUB101");
    await C.saveCourse(editor, cid, { code: c.code, ...courseInput(), version: c.version,
      details: JSON.stringify({ marks: [{ name: "End", side: "external", weight: 60 }] }) });
    expect(await msg(P.publishProgram(admin, id, true))).toMatch(/add up to 60/);

    const c2 = await course("30PUB101");
    await C.saveCourse(editor, cid, { code: c2.code, ...courseInput(), version: c2.version,
      details: JSON.stringify({ marks: [{ name: "End", side: "external", weight: 60 }, { name: "Mid", side: "internal", weight: 40 }] }) });
    const warnings = await P.publishProgram(admin, id, true);
    expect(warnings).toContain("30PUB101 has no units yet.");
    expect((await course("30PUB101")).status).toBe("published");
    expect((await programByCode("30MINOR-PUB"))!.status).toBe("published");

    await P.unpublishProgram(admin, id);
    expect((await programByCode("30MINOR-PUB"))!.status).toBe("draft");
  });
});

describe("courses", () => {
  it("creates with checks and finds the course it replaces", async () => {
    expect(await msg(C.createCourse(editor, { code: "CS1", ...courseInput() }))).toMatch(/two-digit year/);
    expect(await msg(C.createCourse(editor, { code: "30CS1", ...courseInput({ credits: "-1" }) }))).toMatch(/negative/);
    expect(await msg(C.createCourse(editor, { code: "23CS202", ...courseInput() }))).toMatch(/already used/);
    expect(await msg(C.createCourse(editor, { code: "30CS9", ...courseInput({ replaces: "99NONE" }) }))).toMatch(/no course 99NONE/);
    expect(await msg(C.createCourse(editor, { code: "30CS9", ...courseInput({ credits: "2.25" }) }))).toMatch(/one decimal place/);
    expect(await msg(C.createCourse(editor, { code: "30CS9", ...courseInput({ l: "2.5" }) }))).toBe("Hours are whole numbers.");
    expect(await msg(C.createCourse(editor, { code: "30CS9", ...courseInput({ t: "-1" }) }))).toBe("Hours cannot be negative.");
    await C.createCourse(editor, { code: "30CS202", ...courseInput({ category: "CORE " }) });
    const c = await course("30CS202");
    expect(c.replaces_id).toBe((await course("23CS202")).id);
    expect(c.category).toBe("Core");
  });

  it("validates details", async () => {
    const c = await course("30CS202");
    const save = (d: unknown) => C.saveCourse(editor, c.id, { code: c.code, ...courseInput(), version: c.version, details: JSON.stringify(d) });
    expect(await msg(save({ marks: [{ name: "", side: "internal", weight: 10 }] }))).toMatch(/needs a name/);
    expect(await msg(save({ marks: [{ name: "x", side: "internal", weight: -5 }] }))).toMatch(/negative/);
    expect(await msg(save({ outcomes: [{ code: "CO1", text: "a" }, { code: "co1", text: "b" }] }))).toMatch(/once/);
    expect(await msg(save({ extra: [{ title: "", content: "x" }] }))).toMatch(/needs a title/);
  });

  it("locks L-T-P, credits and marks on a published course", async () => {
    const c = await course("23CS202");
    const base = { code: c.code, title: c.title, category: c.category ?? "", offered_by: c.offered_by ?? "", l: c.l, t: c.t, p: c.p, credits: c.credits,
      credit_type: c.credit_type, code_pending: false, replaces: "19CS201", version: c.version };
    expect(await msg(C.saveCourse(editor, c.id, { ...base, details: JSON.stringify(c.details) }))).toMatch(/Only an admin/);
    expect(await msg(C.saveCourse(admin, c.id, { ...base, l: 4, details: JSON.stringify(c.details) }))).toMatch(/L-T-P/);
    expect(await msg(C.saveCourse(admin, c.id, { ...base, details: JSON.stringify({ ...c.details, marks: [] }) }))).toMatch(/marks/);
    expect(await msg(C.saveCourse(admin, c.id, { ...base, code: "23CS299", details: JSON.stringify(c.details) }))).toMatch(/keeps its code/);
    await C.saveCourse(admin, c.id, { ...base, title: "Data Structures & Algorithms", details: JSON.stringify(c.details) });
    expect((await course("23CS202")).title).toBe("Data Structures & Algorithms");

    const bare = await course((await row<{ code: string }>("select code from course where status = 'published' and not details ? 'marks' order by code limit 1"))!.code);
    const first = (weight: number) => C.saveCourse(admin, bare.id, { code: bare.code, title: bare.title, category: bare.category ?? "", offered_by: bare.offered_by ?? "",
      l: bare.l, t: bare.t, p: bare.p, credits: bare.credits, credit_type: bare.credit_type, code_pending: bare.code_pending, replaces: "", version: bare.version,
      details: JSON.stringify({ ...bare.details, marks: [{ name: "End exam", side: "external", weight }] }) });
    expect(await msg(first(60))).toMatch(/add up to 60, not 100/);
    await first(100);
    expect((await course(bare.code)).details.marks).toHaveLength(1);
  });

  it("lets a pending code change after publishing", async () => {
    const c = await course("23TMP-01");
    await C.saveCourse(admin, c.id, { code: "23HU150", title: c.title, category: c.category ?? "", offered_by: c.offered_by ?? "", l: c.l, t: c.t, p: c.p,
      credits: c.credits, credit_type: c.credit_type, code_pending: false, replaces: "", version: c.version, details: JSON.stringify(c.details) });
    expect((await course("23HU150")).code_pending).toBe(false);
    expect(await renamedTo("course", "23TMP-01", false)).toBe("23HU150");
    expect(await renamedTo("course", "23NONE-01", true)).toBeUndefined();
  });

  it("finds a renamed draft program only for editors", async () => {
    const id = await P.createProgram(editor, { code: "30BSC-OLD", title: "Rename me", type: "UG", duration: "3", overview: "", approval_note: "", start: { count: 0, label: "" } });
    const p = (await programByCode("30BSC-OLD"))!;
    await P.saveProgram(editor, id, { code: "30BSC-NEW", title: p.title, type: p.type, duration: "3", overview: "", approval_note: "", version: p.version });
    expect(await renamedTo("program", "30BSC-OLD", true)).toBe("30BSC-NEW");
    expect(await renamedTo("program", "30BSC-OLD", false)).toBeUndefined();
    await P.deleteProgram(editor, id);
  });

  it("stops replace loops", async () => {
    const old = await course("23CS202");
    expect(await msg(C.saveCourse(admin, old.id, { code: old.code, title: old.title, category: old.category ?? "", offered_by: old.offered_by ?? "",
      l: old.l, t: old.t, p: old.p, credits: old.credits, credit_type: old.credit_type, code_pending: false, replaces: "30CS202", version: old.version,
      details: JSON.stringify(old.details) }))).toMatch(/already comes after/);
  });

  it("copies a course and switches draft programs to it", async () => {
    const draft = await program("26MTECH-DS");
    const used = (await tabs(draft.id)).flatMap((t) => t.items).find((r) => r.course_id && r.course_status === "published")!;
    const progs = await C.draftProgramsUsing(used.course_id!);
    expect(progs.map((p) => p.code)).toContain("26MTECH-DS");
    const newId = await C.copyCourse(editor, used.course_id!, `30${used.code!.slice(2)}`, [draft.id]);
    const after = (await tabs(draft.id)).flatMap((t) => t.items).map((r) => r.course_id);
    expect(after).toContain(newId);
    expect(after).not.toContain(used.course_id);
    expect((await C.draftProgramsUsing(used.course_id!)).map((p) => p.code)).not.toContain("26MTECH-DS");
    const published = await program("23BTECH-CSE");
    expect(await msg(C.copyCourse(editor, (await course("23CS201")).id, "30CS201", [published.id]))).toMatch(/not a draft/);
    expect(await courseByCode("30CS201")).toBeUndefined();
  });

  it("deletes a course and leaves plain text wherever it was listed", async () => {
    expect(await msg(C.deleteCourse(editor, (await course("23CS201")).id))).toMatch(/Only an admin/);
    const id = await C.createCourse(editor, { code: "30DEL1", ...courseInput({ l: 2, t: 1, p: 2, credits: 4 }) });
    const needs = await C.createCourse(editor, { code: "30DEL2", ...courseInput() });
    await C.addPrerequisite(editor, needs, { code: "30DEL1", note: "" });
    const p = await program("30BTECH-TEST");
    await P.addCourseToTab(editor, (await tabs(p.id))[3].id, "30DEL1");
    expect(await C.deleteImpact(id)).toEqual({ programs: ["30BTECH-TEST"], prerequisiteOf: ["30DEL2"] });
    await C.deleteCourse(editor, id);
    expect(await courseByCode("30DEL1")).toBeUndefined();
    const left = (await tabs(p.id))[3].items.at(-1)!;
    expect(left).toMatchObject({ course_id: null, placeholder: "30DEL1 Test Course (course removed)", l: 2, t: 1, p: 2, credits: 4 });
    expect(await rows("select required_id, note from course_prerequisite where course_id = $1", [needs]))
      .toEqual([{ required_id: null, note: "30DEL1 Test Course (course removed)" }]);
    await P.deleteItem(editor, left.item_id!);
    await C.deleteCourse(editor, needs);

    const pub = await C.createCourse(admin, { code: "30DEL3", ...courseInput() });
    await C.setCourseStatus(admin, pub, "publish");
    const live = await program("23BTECH-CSE");
    await P.addCourseToTab(admin, (await tabs(live.id))[0].id, "30DEL3");
    expect(await msg(C.deleteCourse(editor, pub))).toMatch(/Only an admin/);
    await C.deleteCourse(admin, pub);
    const row = (await tabs(live.id))[0].items.find((r) => r.placeholder?.startsWith("30DEL3"))!;
    expect(row).toMatchObject({ course_id: null, title: "30DEL3 Test Course (course removed)" });
    await P.deleteItem(admin, row.item_id!);
  });

  it("lets only an admin delete a draft course listed in a program under review", async () => {
    const id = await C.createCourse(editor, { code: "30DEL4", ...courseInput() });
    const p = await program("30BTECH-TEST");
    await P.addCourseToTab(editor, (await tabs(p.id))[3].id, "30DEL4");
    await pool().query("update program set status = 'review' where id = $1", [p.id]);
    expect(await msg(C.deleteCourse(editor, id))).toMatch(/not a draft/);
    await C.deleteCourse(admin, id);
    await pool().query("update program set status = 'draft' where id = $1", [p.id]);
    const left = (await tabs(p.id))[3].items.at(-1)!;
    expect(left.placeholder).toBe("30DEL4 Test Course (course removed)");
    await P.deleteItem(editor, left.item_id!);
  });

  it("lets only an admin delete a draft course that a published course needs", async () => {
    const id = await C.createCourse(editor, { code: "30DEL5", ...courseInput() });
    const live = await course("23CS202");
    await C.addPrerequisite(admin, live.id, { code: "30DEL5", note: "" });
    expect(await msg(C.deleteCourse(editor, id))).toMatch(/23CS202 is published.*Only an admin/);
    await C.deleteCourse(admin, id);
    const left = await row<{ id: number; note: string }>("select id, note from course_prerequisite where course_id = $1 and note like '30DEL5%'", [live.id]);
    expect(left!.note).toBe("30DEL5 Test Course (course removed)");
    await C.removePrerequisite(admin, left!.id);
  });

  it("handles prerequisites", async () => {
    const c = await course("30CS202");
    expect(await msg(C.addPrerequisite(editor, c.id, { code: "", note: " " }))).toMatch(/Type a course code/);
    expect(await msg(C.addPrerequisite(editor, c.id, { code: "30CS202", note: "" }))).toMatch(/cannot need itself/);
    await C.addPrerequisite(editor, c.id, { code: "23CS201", note: "or equivalent" });
    expect(await msg(C.addPrerequisite(editor, c.id, { code: "23cs201", note: "" }))).toBe("That prerequisite is already listed.");
    await C.addPrerequisite(editor, c.id, { code: "", note: "Basic calculus" });
    expect(await msg(C.addPrerequisite(editor, c.id, { code: "", note: " basic CALCULUS " }))).toBe("That prerequisite is already listed.");
    await row("delete from course_prerequisite where course_id = $1 and required_id is null", [c.id]);
    const list = await rows<{ id: number; note: string | null }>("select id, note from course_prerequisite where course_id = $1", [c.id]);
    expect(list[0].note).toBe("or equivalent");
    await C.removePrerequisite(editor, list[0].id);
    expect(await row("select 1 from course_prerequisite where course_id = $1", [c.id])).toBeUndefined();
  });

  it("publishes, withdraws and restores", async () => {
    const c = await course("30CS202");
    expect(await msg(C.setCourseStatus(editor, c.id, "publish"))).toMatch(/Only an admin/);
    expect(await msg(C.setCourseStatus(admin, c.id, "withdraw"))).toMatch(/Only a published/);
    expect(await msg(C.setCourseStatus(admin, c.id, "anything" as "publish"))).toMatch(/Unknown action/);
    await C.setCourseStatus(admin, c.id, "publish");
    await C.setCourseStatus(admin, c.id, "withdraw");
    await C.setCourseStatus(admin, c.id, "restore");
    expect((await course("30CS202")).status).toBe("published");
  });
});

describe("proposed changes", () => {
  const fields = (p: { title: string; type: string; duration: number | null; overview: string | null; approval_note: string | null; version: string }) => ({
    title: p.title, type: p.type, duration: p.duration === null ? "" : String(p.duration), overview: p.overview ?? "", approval_note: p.approval_note ?? "", version: p.version,
  });
  const courseSave = (c: Awaited<ReturnType<typeof course>>) => ({
    code: "", title: c.title, category: c.category ?? "", offered_by: c.offered_by ?? "", l: c.l, t: c.t, p: c.p, credits: c.credits,
    credit_type: c.credit_type, code_pending: c.code_pending, replaces: "", version: c.version, details: JSON.stringify(c.details),
  });
  const actions = async (entity: string, id: number) =>
    (await rows<{ action: string }>("select action from audit_log where entity = $1 and entity_id = $2 order by id", [entity, id])).map((r) => r.action);

  it("keeps the published program as it is while changes are made and reviewed, then publishes them onto it", async () => {
    const live = await program("21BA-ECO");
    const liveTabs = await tabs(live.id);
    expect(await msg(P.proposeProgramChanges(editor, (await program("26MTECH-DS")).id))).toMatch(/not published/);
    const revId = await P.proposeProgramChanges(editor, live.id);
    expect(await msg(P.proposeProgramChanges(admin, live.id))).toMatch(/already proposed/);
    const rev = (await programById(revId))!;
    expect(rev).toMatchObject({ code: null, revises_id: live.id, status: "draft", title: live.title });
    const revTabs = await tabs(revId);
    expect(revTabs.map((t) => [t.title, t.items.map((r) => r.course_id ?? r.placeholder)])).toEqual(liveTabs.map((t) => [t.title, t.items.map((r) => r.course_id ?? r.placeholder)]));
    const opens = revTabs.flatMap((t) => t.items).map((r) => r.opens_tab_id).filter(Boolean);
    expect(opens.every((id) => revTabs.some((t) => t.id === id))).toBe(true);
    expect(await msg(P.copyProgram(editor, revId, "30BA-ECO"))).toMatch(/no longer exists/);

    await P.saveProgram(editor, revId, { ...fields(rev), title: "B.A. Economics (new)" });
    const removed = revTabs[0].items[0];
    await P.deleteItem(editor, removed.item_id!);
    const extra = await P.addTab(editor, revId, { title: "Extra", show_total: true, note: "" });
    await C.createCourse(editor, { code: "30ECO1", ...courseInput() });
    await P.addCourseToTab(editor, extra, "30ECO1");

    // Students, search, pickers and exports see only the live program.
    expect((await program("21BA-ECO")).title).toBe(live.title);
    expect(await tabs(live.id)).toEqual(liveTabs);
    expect((await search("Economics", true)).programs.every((p) => p.code)).toBe(true);
    expect(await programCodes()).not.toContain(null);
    expect(await exportCsv("programs")).not.toContain("(new)");
    expect(await exportCsv("syllabus")).not.toContain("30ECO1");
    expect((await offeredIn((await course("30ECO1")).id, true))).toEqual([]);
    expect((await offeredIn(removed.course_id!, true)).every((o) => o.code)).toBe(true);
    expect((await adminCourses("30ECO1", "", "", 1)).list[0].used).toBe(0);
    expect(await programChanges(live, (await programById(revId))!)).toEqual(["Title", `Tab ${revTabs[0].title}`, "New tab Extra"]);

    await P.sendForReview(editor, revId);
    expect(await msg(P.saveProgram(editor, revId, { ...fields((await programById(revId))!) }))).toMatch(/waiting for review/);
    expect(await msg(P.deleteProgram(editor, revId))).toMatch(/waiting for review/);
    await P.takeBack(editor, revId);
    expect(await msg(P.takeBack(editor, revId))).toMatch(/not waiting for review/);
    await P.sendForReview(editor, revId);
    await P.sendBack(admin, revId, "Check the tab");
    expect((await programById(revId))!).toMatchObject({ status: "draft", review_note: "Check the tab" });
    await P.sendForReview(editor, revId);

    expect(await liveChanged("program", live.id)).toBe(false);
    await P.saveProgram(admin, live.id, { ...fields(live), approval_note: "Academic Council" });
    expect(await liveChanged("program", live.id)).toBe(true);

    expect(await msg(P.publishProgram(editor, revId, true))).toMatch(/Only an admin/);
    expect(await msg(P.publishProgram(admin, revId, false))).toMatch(/30ECO1 .* still a draft/);
    await P.publishProgram(admin, revId, true);
    expect(await programById(revId)).toBeUndefined();
    const after = await program("21BA-ECO");
    expect(after).toMatchObject({ id: live.id, status: "published", title: "B.A. Economics (new)", approval_note: live.approval_note });
    expect(after.version).not.toBe(live.version);
    const afterTabs = await tabs(live.id);
    expect(afterTabs.map((t) => t.title)).toEqual([...liveTabs.map((t) => t.title), "Extra"]);
    expect(afterTabs[0].items.map((r) => r.course_id ?? r.placeholder)).toEqual(liveTabs[0].items.slice(1).map((r) => r.course_id ?? r.placeholder));
    expect(afterTabs.flatMap((t) => t.items).map((r) => r.opens_tab_id).filter(Boolean).every((id) => afterTabs.some((t) => t.id === id))).toBe(true);
    expect((await course("30ECO1")).status).toBe("published");
    expect(await actions("program", revId)).toEqual([]);
    expect(await actions("program", live.id)).toEqual(expect.arrayContaining(["propose changes", "edit", "send for review", "take back", "send back", "correct", "publish changes"]));
    const log = await row<{ before: { title: string }; after: { title: string } }>(
      "select before, after from audit_log where entity = 'program' and entity_id = $1 and action = 'publish changes'", [live.id]);
    expect([log!.before.title, log!.after.title]).toEqual([live.title, "B.A. Economics (new)"]);
  });

  it("discards changes, and does not publish them onto a program that is no longer published", async () => {
    const live = await program("24CERT-DA");
    const first = await P.proposeProgramChanges(editor, live.id);
    expect(await P.deleteProgram(editor, first)).toBe(live.id);
    expect(await actions("program", live.id)).toEqual(expect.arrayContaining(["propose changes", "discard changes"]));
    const revId = await P.proposeProgramChanges(editor, live.id);
    await P.unpublishProgram(admin, live.id);
    expect(await msg(P.publishProgram(admin, revId, true))).toMatch(/no longer published. Edit it directly/);
    await P.sendForReview(editor, revId);
    expect(await P.deleteProgram(admin, revId)).toBe(live.id);
    await P.publishProgram(admin, live.id, false);
    expect((await program("24CERT-DA")).status).toBe("published");
  });

  it("keeps the same locks on proposed course changes and publishes them onto the live course", async () => {
    const live = await course("22MB102");
    const revId = await C.proposeCourseChanges(editor, live.id);
    expect(await msg(C.proposeCourseChanges(editor, live.id))).toMatch(/already proposed/);
    const rev = (await courseById(revId))!;
    expect(rev).toMatchObject({ code: null, revises_id: live.id, status: "draft", title: live.title });
    expect(await msg(C.saveCourse(editor, revId, { ...courseSave(rev), l: rev.l + 1 }))).toMatch(/L-T-P/);
    expect(await msg(C.saveCourse(editor, revId, { ...courseSave(rev), details: JSON.stringify({ ...rev.details, marks: [] }) }))).toMatch(/marks/);
    expect(await msg(C.addPrerequisite(editor, revId, { code: "22MB102", note: "" }))).toMatch(/cannot need itself/);
    await C.saveCourse(editor, revId, { ...courseSave(rev), title: "Managerial Economics II", details: JSON.stringify({ ...rev.details, objectives: ["New aims"] }) });
    await C.addPrerequisite(editor, revId, { code: "", note: "Basic maths" });
    expect(await courseChanges(live, (await courseById(revId))!)).toEqual(["Title", "Objectives", "Prerequisites"]);

    expect((await course("22MB102")).title).toBe(live.title);
    expect((await search("Managerial Economics", true)).courses.map((c) => c.code)).toEqual(["22MB102"]);
    expect(await exportCsv("courses")).not.toContain("Economics II");
    expect(await exportCsv("details")).not.toContain("New aims");

    await reviewStep(editor, "course", revId, "review");
    expect(await msg(C.saveCourse(editor, revId, courseSave((await courseById(revId))!)))).toMatch(/waiting for review/);
    expect(await msg(C.setCourseStatus(editor, revId, "publish"))).toMatch(/Only an admin/);
    await C.setCourseStatus(admin, revId, "publish");
    expect(await courseById(revId)).toBeUndefined();
    const after = await course("22MB102");
    expect(after).toMatchObject({ id: live.id, status: "published", title: "Managerial Economics II" });
    expect(after.details.objectives).toEqual(["New aims"]);
    expect((await prerequisites(live.id, false)).map((r) => r.note)).toContain("Basic maths");
    expect(await actions("course", live.id)).toEqual(expect.arrayContaining(["propose changes", "edit", "add prerequisite", "send for review", "publish changes"]));
  });

  it("does not publish course changes onto a withdrawn course", async () => {
    const live = await course("23MG301");
    const revId = await C.proposeCourseChanges(editor, live.id);
    await C.setCourseStatus(admin, live.id, "withdraw");
    expect(await msg(C.setCourseStatus(admin, revId, "publish"))).toMatch(/no longer published/);
    expect(await C.deleteCourse(editor, revId)).toBe(live.id);
    await C.setCourseStatus(admin, live.id, "restore");
    expect(await actions("course", live.id)).toContain("discard changes");
  });

  it("sends courses for review like programs, and keeps them from students until published", async () => {
    const id = await C.createCourse(editor, { code: "30REV1", ...courseInput() });
    await reviewStep(editor, "course", id, "review");
    expect(await msg(reviewStep(editor, "course", id, "review"))).toMatch(/Only a draft/);
    expect(await msg(reviewStep(editor, "course", id, "back", "x"))).toMatch(/Only an admin/);
    await reviewStep(editor, "course", id, "take back");
    await reviewStep(editor, "course", id, "review");
    await reviewStep(admin, "course", id, "back", "Add units");
    expect(await course("30REV1")).toMatchObject({ status: "draft", review_note: "Add units" });
    await reviewStep(editor, "course", id, "review");
    expect((await search("30REV1", false)).courses).toEqual([]);

    const p = await P.createProgram(editor, { code: "30MINOR-REV", title: "Rev", type: "Minor", duration: "", overview: "", approval_note: "" });
    await P.addCourseToTab(editor, await P.addTab(editor, p, { title: "Courses", show_total: true, note: "" }), "30REV1");
    expect((await P.publishChecks(p, false)).blocks.join()).toMatch(/30REV1 .* still in review/);
    await P.publishProgram(admin, p, true);
    expect(await course("30REV1")).toMatchObject({ status: "published", review_note: null });
    expect(await msg(C.setCourseStatus(admin, id, "publish"))).toMatch(/already published/);
  });

  it("allows one revision per row, without a code, never published", async () => {
    const live = await program("23MINOR-AI");
    const revId = await P.proposeProgramChanges(admin, live.id);
    const bad = (sql: string, params: unknown[]) => pool().query(sql, params).then(() => "", (e: { constraint?: string }) => e.constraint);
    expect(await bad("insert into program (revises_id, title, type) values ($1, 'x', 'Minor')", [live.id])).toBe("program_revises_id_key");
    expect(await msg(pool().query("insert into program (revises_id, title, type) values ($1, 'x', 'Minor')", [live.id]))).toMatch(/already proposed/);
    expect(await bad("insert into program (title, type) values ('x', 'Minor')", [])).toBe("program_revision_check");
    expect(await bad("update program set code = '30MINOR-X' where id = $1", [revId])).toBe("program_revision_check");
    expect(await bad("update program set status = 'published' where id = $1", [revId])).toBe("program_revision_check");
    expect(await bad("update program set revises_id = id where id = $1", [live.id])).toBe("program_revision_check");
    const c = await course("23CS202");
    expect(await bad("insert into course (title, l, t, p) values ('x', 1, 0, 0)", [])).toBe("course_revision_check");
    expect(await bad("insert into course (revises_id, title, l, t, p, status) values ($1, 'x', 1, 0, 0, 'published')", [c.id])).toBe("course_revision_check");
    expect(await bad("update course set status = 'hidden' where id = $1", [c.id])).toBe("course_status_check");
    await P.deleteProgram(admin, revId);
  });
});

describe("database errors become messages", () => {
  it("uses the real constraint names", async () => {
    // A link saved to a course that another person deleted a moment before.
    const item = await row<{ program_id: number; tab_id: number }>("select program_id, tab_id from tab_item limit 1");
    expect(await msg(pool().query("insert into tab_item (program_id, tab_id, sort, course_id) values ($1, $2, 1, -1)", [item!.program_id, item!.tab_id])))
      .toBe("That course was just deleted. Reload the page.");
    const c = await course("23CS202");
    expect(await msg(pool().query("insert into course_prerequisite (course_id, required_id) values ($1, -1)", [c.id]))).toBe("That course was just deleted. Reload the page.");
    expect(await msg(pool().query("update course set replaces_id = -1 where id = $1", [c.id]))).toBe("The course it replaces was just deleted. Reload the page.");
    const opened = await row<{ opens_tab_id: number }>("select opens_tab_id from tab_item where opens_tab_id is not null limit 1");
    expect(await msg(pool().query("delete from tab where id = $1", [opened!.opens_tab_id]))).toBe("A placeholder opens this tab. Change that placeholder first.");
  });
});

describe("access", () => {
  const entry = async (u: string) => (await listAccess()).find((a) => a.username === u);

  it("gives and changes access, and only an admin can", async () => {
    expect(await msg(saveAccess(admin, { username: "not-an-email", level: "editor" }))).toMatch(/college email/);
    expect(await msg(saveAccess(editor, { username: "x@sample.edu", level: "editor" }))).toMatch(/Only an admin/);
    await saveAccess(admin, { username: " New.Person@Sample.edu ", level: "editor", add: true });
    expect(await entry("new.person@sample.edu")).toEqual({ username: "new.person@sample.edu", level: "editor", linked: false });
    await saveAccess(admin, { username: "new.person@sample.edu", level: "admin" });
    expect(await entry("new.person@sample.edu")).toMatchObject({ level: "admin" });
    expect(await row("select 1 from audit_log where action = 'change access' and after ->> 'level' = 'admin' and after ->> 'username' = 'new.person@sample.edu'")).toBeDefined();
  });

  it("does not let 'Add a person' change someone already in the list or add a viewer", async () => {
    expect(await msg(saveAccess(admin, { username: "Maths.Editor@sample.edu", level: "admin", add: true }))).toMatch(/already in the list/);
    expect(await entry("maths.editor@sample.edu")).toMatchObject({ level: "editor" });
    expect(await msg(saveAccess(admin, { username: "someone@sample.edu", level: "viewer", add: true }))).toBe("Choose editor or admin.");
  });

  it("lowering someone to viewer deletes their row", async () => {
    await saveAccess(admin, { username: "typo@sample.edu", level: "editor" });
    await saveAccess(admin, { username: " Typo@sample.edu ", level: "viewer" });
    expect(await entry("typo@sample.edu")).toBeUndefined();
    expect(await row("select 1 from audit_log where action = 'remove access' and before ->> 'username' = 'typo@sample.edu' and before ->> 'level' = 'editor'")).toBeDefined();
    expect(await msg(saveAccess(admin, { username: "typo@sample.edu", level: "viewer" }))).toBe("typo@sample.edu is already a viewer.");
    expect(await msg(saveAccess(admin, { username: "never.added@sample.edu", level: "viewer" }))).toBe("never.added@sample.edu is already a viewer.");
  });

  it("never lowers or removes the last admin", async () => {
    await saveAccess(admin, { username: "new.person@sample.edu", level: "viewer" });
    for (const level of ["editor", "viewer"]) {
      expect(await msg(saveAccess(admin, { username: "admin@sample.edu", level }))).toBe("This is the last admin. Make someone else an admin first.");
    }
    const other: User = { username: "other.admin@sample.edu", level: "admin" };
    await saveAccess(admin, { username: other.username, level: "admin" });
    await saveAccess(other, { username: other.username, level: "viewer" });
    expect(await entry(other.username)).toBeUndefined();
  });

  it("refuses a viewer everywhere", async () => {
    const viewer: User = { username: "viewer@sample.edu", level: "viewer" };
    expect(await msg(saveAccess(viewer, { username: "viewer@sample.edu", level: "admin" }))).toMatch(/Only an admin/);
    expect(await msg(P.createProgram(viewer, { code: "30VIEW-X", title: "X", type: "UG", duration: "4", overview: "", approval_note: "" })))
      .toBe("Only editors and admins can change things.");
    expect(await programByCode("30VIEW-X")).toBeUndefined();
  });

  it("lets an admin reset the SSO account an email is linked to", async () => {
    await saveAccess(admin, { username: "linked@sample.edu", level: "editor" });
    await pool().query("update access set sso_id = 'old-sub' where username = 'linked@sample.edu'");
    expect(await msg(resetSignIn(editor, "linked@sample.edu"))).toMatch(/Only an admin/);
    await resetSignIn(admin, " Linked@sample.edu ");
    expect((await entry("linked@sample.edu"))!.linked).toBe(false);
    expect(await msg(resetSignIn(admin, "linked@sample.edu"))).toMatch(/not linked yet/);
  });
});