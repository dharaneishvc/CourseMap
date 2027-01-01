import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSample } from "../../db/sample.ts";
import { listLog } from "@/server/admin";
import { exportCsv, importCsv, readCsv, type CsvKind } from "@/server/csv";
import { pool, row } from "@/server/db";
import * as P from "@/server/programs";
import { courseByCode, groupTabs, programByCode, syllabus } from "@/server/queries";
import type { User } from "@/lib/types";

const admin: User = { username: "admin@sample.edu", level: "admin" };
const editor: User = { username: "editor@sample.edu", level: "editor" };
const kinds: CsvKind[] = ["programs", "courses", "details", "syllabus"];

beforeAll(async () => {
  const c = await pool().connect();
  try { await loadSample(c); } finally { c.release(); }
});

afterAll(async () => {
  await pool().end();
});

describe("CSV", () => {
  it("imports its own export with no changes", async () => {
    for (const kind of kinds) {
      const text = await exportCsv(kind);
      const r = await importCsv(admin, kind, text, false);
      expect(r.errors, kind).toEqual([]);
      expect(r.added + r.changed, kind).toBe(0);
    }
  });

  it("only lets admins import", async () => {
    await expect(importCsv(editor, "programs", "code,title,type,duration\n", false)).rejects.toThrow(/Only an admin/);
  });

  it("reports missing columns and empty files", () => {
    expect(readCsv("code,title\n30X,Y\n", "programs").errors[0]).toMatch(/Missing columns: type, duration/);
    expect(readCsv("code,title,type,duration\n", "programs").errors[0]).toMatch(/no rows/);
    expect(readCsv("\uFEFFCode, Title ,TYPE,Duration\n30X,Y,UG,4\n", "programs").errors).toEqual([]);
  });

  it("checks without saving, then saves", async () => {
    const text = "code,title,type,duration\n30BSC-CSV,B.Sc CSV,ug,3\n";
    const check = await importCsv(admin, "programs", text, false);
    expect(check).toMatchObject({ added: 1, saved: false, errors: [] });
    expect(await programByCode("30BSC-CSV")).toBeUndefined();
    const save = await importCsv(admin, "programs", text, true);
    expect(save).toMatchObject({ added: 1, saved: true });
    expect((await programByCode("30BSC-CSV"))!.type).toBe("UG");
  });

  it("saves nothing when one line is wrong", async () => {
    const text = [
      "code,title,category,offered_by,l,t,p,credits,credit_type,replaces",
      "30CSV101,Good One,Core,,3,0,0,3,graded,",
      "30CSV102,Bad L,Core,,x,0,0,3,graded,",
      "CSV103,No Year,Core,,3,0,0,3,graded,",
      "30CSV104,Bad type,Core,,3,0,0,3,maybe,",
      "30CSV101,Twice,Core,,3,0,0,3,graded,",
      "30CSV105,Credits,Core,,3,0,0,2.25,graded,",
      `30CSV106,${"x".repeat(201)},Core,,3,0,0,3,graded,`,
    ].join("\n");
    const r = await importCsv(admin, "courses", text, true);
    expect(r.saved).toBe(false);
    expect(r.errors.length).toBe(6);
    expect(r.errors[0]).toMatch(/^Line 3:/);
    expect(r.errors[4]).toMatch(/^Line 7: Credits can have at most one decimal place/);
    expect(r.errors[5]).toMatch(/^Line 8: Title is longer than 200/);
    expect(await courseByCode("30CSV101")).toBeUndefined();
  });

  it("refuses locked changes to published courses", async () => {
    const r = await importCsv(admin, "courses", "code,title,category,offered_by,l,t,p,credits,credit_type,replaces\n23CS202,Data Structures and Algorithms,Core,,4,1,2,5,graded,19CS201\n", false);
    expect(r.errors.join()).toMatch(/23CS202/);
  });

  it("counts blank lines, so the line in a message is the row in the spreadsheet", async () => {
    const r = await importCsv(admin, "programs", "code,title,type,duration\n30BSC-A,Fine,UG,3\n\n,,,\nNOYEAR,Bad,UG,3\n", false);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^Line 5: Program "NOYEAR"/);
  });

  it("locks the marks of a published course as strictly as the form does", async () => {
    const rows = (await courseByCode("23CS202"))!.details.marks!.map((m) => `23CS202,marks,,${m.name},Changed note,,${m.side},${m.weight}`);
    const r = await importCsv(admin, "details", ["course,part,no,title,text,hours,side,value", ...rows].join("\n"), false);
    expect(r.errors.join()).toMatch(/marks cannot change/);
    const bare = (await row<{ code: string }>("select code from course where status = 'published' and not details ? 'marks' order by code limit 1"))!.code;
    const first = await importCsv(admin, "details", `course,part,no,title,text,hours,side,value\n${bare},marks,,End exam,,,external,60\n`, false);
    expect(first.errors.join()).toMatch(/add up to 60, not 100. On a published course/);
  });

  it("audits a changed published prerequisite without logging a repeated import", async () => {
    const course = (await courseByCode("23CS202"))!;
    const text = "course,part,no,title,text,hours,side,value\n23CS202,prerequisite,,,Prior programming experience,,,\n";
    expect(await importCsv(admin, "details", text, true)).toMatchObject({ saved: true, changed: 1 });
    expect(await importCsv(admin, "details", text, true)).toMatchObject({ saved: true, changed: 0 });
    const log = await pool().query("select after from audit_log where action = 'correct' and entity = 'course' and entity_id = $1", [course.id]);
    expect(log.rows).toMatchObject([{ after: { prerequisites: [{ code: null, note: "Prior programming experience" }] } }]);
  });

  it("keeps a prerequisite note next to its course code on import", async () => {
    const course = (await courseByCode("23CS202"))!;
    const text = "course,part,no,title,text,hours,side,value\n23CS202,prerequisite,,19CS201,or an equal course,,,\n";
    expect(await importCsv(admin, "details", text, true)).toMatchObject({ saved: true, changed: 1, errors: [] });
    expect(await importCsv(admin, "details", text, true)).toMatchObject({ changed: 0 });
    const r = await row<{ note: string }>("select note from course_prerequisite where course_id = $1", [course.id]);
    expect(r!.note).toBe("or an equal course");
    expect((await importCsv(admin, "details", "course,part,no,title,text,hours,side,value\n23CS202,prerequisite,,,,,,\n", false)).errors[0]).toMatch(/needs a course code/);
  });

  it("refuses the same outcome code twice for one course", async () => {
    const text = "course,part,no,title,text,hours,side,value\n23CS202,outcome,CO1,Apply,One,,,\n23CS202,outcome,co1,Apply,Two,,,\n";
    const r = await importCsv(admin, "details", text, false);
    expect(r.errors.join()).toMatch(/Line 3: outcome CO1 is listed twice/);
  });

  it("imports CO-PO rows alone against the saved outcomes, and refuses an unknown outcome", async () => {
    const before = (await courseByCode("23CS202"))!.details;
    const head = "course,part,no,title,text,hours,side,value\n";
    expect(await importCsv(admin, "details", `${head}23CS202,copo,co1,po2,,,,3\n`, true)).toMatchObject({ saved: true, changed: 1, errors: [] });
    const after = (await courseByCode("23CS202"))!.details;
    expect(after.copo).toEqual({ CO1: { PO2: 3 } });
    expect(after.outcomes).toEqual(before.outcomes);
    const r = await importCsv(admin, "details", `${head}23CS202,copo,CO1,PO1,,,,2\n23CS202,copo,CO9,PO1,,,,2\n`, false);
    expect(r.errors.join()).toMatch(/copo rows for CO9 need an outcome/);
  });

  it("links imported versions regardless of CSV row order, and rejects a circular chain", async () => {
    const header = "code,title,category,offered_by,l,t,p,credits,credit_type,replaces";
    const records = ["30CSV440,New,Core,,3,0,0,3,graded,", "29CSV440,Old,Core,,3,0,0,3,graded,"];
    expect(await importCsv(admin, "courses", [header, ...records].join("\n"), true)).toMatchObject({ saved: true, added: 2 });
    const old = (await courseByCode("29CSV440"))!;
    expect(await courseByCode("30CSV440")).toMatchObject({ replaces_id: old.id });

    const cycle = await importCsv(admin, "courses", [header, `${records[1]}30CSV440`].join("\n"), true);
    expect(cycle.saved).toBe(false);
    expect(cycle.errors.join()).toMatch(/already comes after/);
    expect(await courseByCode(old.code)).toMatchObject({ replaces_id: null });
  });

  it("imports a course with details and a syllabus with a placeholder", async () => {
    const courses = "code,title,category,offered_by,l,t,p,credits,credit_type,replaces\n30CSV201,Imported,Core,,3,0,0,3,graded,\n30CSV202,Imported Two,Elective,,3,0,0,3,graded,\n";
    expect((await importCsv(admin, "courses", courses, true)).saved).toBe(true);
    const details = [
      "course,part,no,title,text,hours,side,value",
      "30CSV201,objective,,,Learn things,,,",
      "30CSV201,unit,1,Basics,Intro topics,10,,",
      "30CSV201,outcome,,CO1,Do a thing,,,Apply",
      "30CSV201,mark,,End exam,,,external,60",
      "30CSV201,mark,,Quizzes,,,internal,40",
    ].join("\n");
    const d = await importCsv(admin, "details", details, true);
    expect(d.errors).toEqual([]);
    const c = (await courseByCode("30CSV201"))!;
    expect(c.details.units?.[0]).toMatchObject({ no: 1, title: "Basics", hours: 10 });
    expect(c.details.marks?.length).toBe(2);

    const syl = [
      "program,tab,tab_sort,show_total,sort,course,placeholder,l,t,p,credits,opens_tab",
      "30BSC-CSV,Semester 1,1,yes,1,30CSV201,,,,,,",
      "30BSC-CSV,Semester 1,1,yes,2,,Elective 1,3,0,0,3,Electives",
      "30BSC-CSV,Electives,2,no,1,30CSV202,,,,,,",
    ].join("\n");
    const s = await importCsv(admin, "syllabus", syl, true);
    expect(s.errors).toEqual([]);
    const p = (await programByCode("30BSC-CSV"))!;
    const tabs = groupTabs(await syllabus(p.id));
    expect(tabs.map((t) => [t.title, t.showTotal, t.items.length])).toEqual([["Semester 1", true, 2], ["Electives", false, 1]]);
    expect(tabs[0].items[1].opens_tab_id).toBe(tabs[1].id);

    // The file has no column for the note of a tab, so importing a change must not lose it.
    await P.saveTab(admin, tabs[1].id, { title: "Electives", show_total: false, note: "Choose one." });
    expect(await importCsv(admin, "syllabus", syl.replace("Elective 1,3,0,0,3", "Elective 1,2,0,2,3"), true)).toMatchObject({ saved: true, changed: 1 });
    expect(groupTabs(await syllabus(p.id)).map((t) => t.note)).toEqual([null, "Choose one."]);
  });

  it("does not let a placeholder open its own tab or an unknown one", async () => {
    const syl = [
      "program,tab,tab_sort,show_total,sort,course,placeholder,l,t,p,credits,opens_tab",
      "30BSC-CSV,Semester 1,1,yes,1,,Elective 1,3,0,0,3,Semester 1",
      "30BSC-CSV,Semester 2,2,yes,1,,Elective 2,3,0,0,3,Nowhere",
    ].join("\n");
    const r = await importCsv(admin, "syllabus", syl, false);
    expect(r.errors.length).toBe(2);
  });

  it("reports the real mistake of every row, also after a wrong first row of a tab", async () => {
    const syl = [
      "program,tab,tab_sort,show_total,sort,course,placeholder,l,t,p,credits,opens_tab",
      "30BSC-CSV,Semester 1,1,yes,1,99NOPE,,,,,,",
      "30BSC-CSV,Semester 1,1,yes,2,30CSV201,,,,,,",
      "30BSC-CSV,Semester 1,1,yes,3,,Elective 1,x,0,0,3,",
    ].join("\n");
    const r = await importCsv(admin, "syllabus", syl, false);
    expect(r.errors).toEqual([expect.stringMatching(/^Line 2: There is no course 99NOPE/), expect.stringMatching(/^Line 4: L "x" is not a number/)]);
  });

  it("does not replace the syllabus of a published program", async () => {
    const r = await importCsv(admin, "syllabus", "program,tab,tab_sort,show_total,sort,course,placeholder,l,t,p,credits,opens_tab\n23BTECH-CSE,Semester 1,1,yes,1,23CS202,,,,,,\n", false);
    expect(r.errors.join()).toMatch(/23BTECH-CSE/);
  });

  it("protects spreadsheet users from formulas and reads them back", async () => {
    await pool().query("update course set title = '=HYPERLINK(\"x\")' where code = '30CSV202'");
    const text = await exportCsv("courses");
    expect(text).toContain(`'=HYPERLINK`);
    const r = await importCsv(admin, "courses", text, false);
    expect(r.errors).toEqual([]);
    expect(r.changed).toBe(0);
  });

  it("logs a saved import and finds it under the Imports filter", async () => {
    const { list } = await listLog({ entity: "import", username: "", q: "", page: 1 });
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((l) => l.action === "import")).toBe(true);
  });
});
