import type pg from "pg";
import Papa from "papaparse";
import { findReplaces, sameMarks } from "./courses";
import { row, rows, tx } from "./db";
import { audit, fail, messageOf } from "./errors";
import { courseByCode, usedValues } from "./queries";
import { codeProblem, coursePublic, marksTotal, normCode, oneDecimal, pickExisting, toCsv } from "@/lib/rules";
import { cleanDetails, detailsSchema, type Details, type User } from "@/lib/types";

export const csvKinds = {
  programs: ["code", "title", "type", "duration"],
  courses: ["code", "title", "category", "offered_by", "l", "t", "p", "credits", "credit_type", "replaces"],
  details: ["course", "part", "no", "title", "text", "hours", "side", "value"],
  syllabus: ["program", "tab", "tab_sort", "show_total", "sort", "course", "placeholder", "l", "t", "p", "credits", "opens_tab"],
} as const;
export type CsvKind = keyof typeof csvKinds;

export type ImportReport = { added: number; changed: number; unchanged: number; errors: string[]; warnings: string[]; saved: boolean };

type Line = { n: number; get: (col: string) => string };

const blank = (r?: Record<string, unknown>) => !r || Object.values(r).every((v) => !String(v ?? "").trim());

/**
 * Reads CSV text. A leading ' that export added before = + - @ is removed again.
 * Blank lines are left out but still counted, so "Line 12" is row 12 in the spreadsheet.
 */
export function readCsv(text: string, kind: CsvKind): { lines: Line[]; errors: string[] } {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0];
  const parsed = Papa.parse<Record<string, string>>(clean, {
    header: true, delimiter: [",", ";", "\t"].find((d) => firstLine.includes(d)) ?? ",", transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });
  const errors = parsed.errors.filter((e) => e.row === undefined || !blank(parsed.data[e.row])).slice(0, 5).map((e) => `Line ${(e.row ?? 0) + 2}: ${e.message}`);
  const header = parsed.meta.fields ?? [];
  const missing = csvKinds[kind].filter((c) => !header.includes(c));
  if (missing.length) errors.push(`Missing columns: ${missing.join(", ")}. The first line must be: ${csvKinds[kind].join(",")}`);
  const lines = parsed.data.map((r, i) => ({ r, n: i + 2 })).filter(({ r }) => !blank(r)).map(({ r, n }) => ({
    n,
    get: (col: string) => (r[col] ?? "").trim().replace(/^'(?=[=+\-@])/, ""),
  }));
  if (!lines.length && !missing.length) errors.push("The file has no rows.");
  if (lines.length > 20000) errors.push("The file has more than 20,000 rows. Split it into smaller files.");
  return { lines, errors };
}

class LineError extends Error {}
function bad(msg: string): never {
  throw new LineError(msg);
}

function num(v: string, what: string, opts: { int?: boolean; min?: number; max?: number; oneDecimal?: boolean } = {}): number | null {
  if (v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) bad(`${what} "${v}" is not a number.`);
  if (opts.int && !Number.isInteger(n)) bad(`${what} must be a whole number.`);
  if (opts.oneDecimal && !oneDecimal(n)) bad(`${what} can have at most one decimal place, such as 2.5.`);
  if (opts.min !== undefined && n < opts.min) bad(`${what} cannot be below ${opts.min}.`);
  if (opts.max !== undefined && n > opts.max) bad(`${what} cannot be above ${opts.max}.`);
  return n;
}

/** The same length limits as the forms, so an imported row can still be saved from its page. */
function limit(v: string, what: string, max: number) {
  if (v.length > max) bad(`${what} is longer than ${max} characters.`);
  return v;
}

function code(v: string, what: string) {
  const c = normCode(v);
  const p = codeProblem(c);
  if (p) bad(`${what} "${v}": ${p}`);
  return c;
}

/**
 * Saved details come back from jsonb with their keys in another order, and a blank note may be "" or left out.
 * Compares what they say, so a re-imported export counts as unchanged.
 */
function sameContent(a: unknown, b: unknown) {
  const norm = (v: unknown): unknown => Array.isArray(v) ? v.map(norm)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v)
      .filter(([, x]) => x !== null && x !== undefined && x !== "")
      .sort(([x], [y]) => (x < y ? -1 : 1))
      .map(([k, x]) => [k, norm(x)]))
    : v;
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

function bool(v: string, fallback: boolean) {
  if (v === "") return fallback;
  if (/^(yes|y|true|1)$/i.test(v)) return true;
  if (/^(no|n|false|0)$/i.test(v)) return false;
  return bad(`"${v}" should be yes or no.`);
}

/** Runs the whole import in one transaction. Preview rolls it back; commit keeps it only when there are no errors. */
export async function importCsv(user: User, kind: CsvKind, text: string, commit: boolean): Promise<ImportReport> {
  if (user.level !== "admin") fail("Only an admin can import.");
  if (!csvKinds[kind]) fail("Choose what the file contains.");
  const { lines, errors } = readCsv(text, kind);
  const report: ImportReport = { added: 0, changed: 0, unchanged: 0, errors, warnings: [], saved: false };
  if (errors.length) return report;
  const Rollback = Symbol("rollback");
  try {
    await tx(async (c) => {
      const each = async (line: Line, fn: () => Promise<void>) => {
        try {
          await c.query("savepoint line");
          await fn();
          await c.query("release savepoint line");
        } catch (e) {
          await c.query("rollback to savepoint line");
          report.errors.push(`Line ${line.n}: ${e instanceof LineError ? e.message : messageOf(e)}`);
          if (report.errors.length >= 200) throw new LineError("Too many errors; stopped.");
        }
      };
      await importers[kind](c, user, lines, report, each);
      if (!commit || report.errors.length) throw Rollback;
      await audit(c, user, "import", kind, 0, null, { added: report.added, changed: report.changed, rows: lines.length });
    });
    report.saved = true;
  } catch (e) {
    if (e !== Rollback) {
      if (e instanceof LineError) report.errors.push(e.message);
      else throw e;
    }
  }
  return report;
}

type Each = (line: Line, fn: () => Promise<void>) => Promise<void>;
type Importer = (c: pg.PoolClient, user: User, lines: Line[], r: ImportReport, each: Each) => Promise<void>;

const importPrograms: Importer = async (c, _user, lines, r, each) => {
  const types = await usedValues("program.type", c);
  const seen = new Set<string>();
  for (const line of lines) {
    await each(line, async () => {
      const pc = code(line.get("code"), "Program");
      if (seen.has(pc)) bad(`${pc} appears twice in the file.`);
      seen.add(pc);
      const title = limit(line.get("title"), "Title", 200) || bad("Title is empty.");
      const type = pickExisting(limit(line.get("type"), "Type", 40), types) ?? bad("Type is empty.");
      if (!types.includes(type)) types.push(type);
      const duration = num(line.get("duration"), "Duration", { min: 0.01, max: 10 });
      const old = await row<{ id: number; title: string; type: string; duration: number | null; status: string }>(
        "select id, title, type, duration, status from program where code = $1", [pc], c);
      if (!old) {
        await c.query("insert into program (code, title, type, duration) values ($1, $2, $3, $4)", [pc, title, type, duration]);
        r.added++;
      } else if (old.title === title && old.type === type && old.duration === duration) {
        r.unchanged++;
      } else {
        if (old.status !== "draft") bad(`${pc} is ${old.status}. Change it on its page instead.`);
        await c.query("update program set title = $2, type = $3, duration = $4, updated_at = now() where id = $1", [old.id, title, type, duration]);
        r.changed++;
      }
    });
  }
};

const importCourses: Importer = async (c, user, lines, r, each) => {
  const cats = await usedValues("course.category", c);
  const depts = await usedValues("course.offered_by", c);
  const seen = new Set<string>();
  const replaces: { line: Line; code: string; of: string; unchanged: boolean }[] = [];
  for (const line of lines) {
    await each(line, async () => {
      const cc = code(line.get("code"), "Course");
      if (seen.has(cc)) bad(`${cc} appears twice in the file.`);
      seen.add(cc);
      const title = limit(line.get("title"), "Title", 200) || bad("Title is empty.");
      const category = pickExisting(limit(line.get("category"), "Category", 40), cats);
      if (category && !cats.includes(category)) cats.push(category);
      const offered = pickExisting(limit(line.get("offered_by"), "Offered by", 100), depts);
      if (offered && !depts.includes(offered)) depts.push(offered);
      const l = num(line.get("l"), "L", { int: true, min: 0, max: 60 }) ?? 0;
      const t = num(line.get("t"), "T", { int: true, min: 0, max: 60 }) ?? 0;
      const p = num(line.get("p"), "P", { int: true, min: 0, max: 60 }) ?? 0;
      const credits = num(line.get("credits"), "Credits", { min: 0, max: 99, oneDecimal: true });
      const ct = (line.get("credit_type") || "graded").toLowerCase().replace(/[\s/-]+/g, "_");
      const creditType = ct === "pf" || ct === "p_f" ? "pass_fail" : ct === "nc" ? "non_credit" : ct;
      if (!["graded", "pass_fail", "non_credit"].includes(creditType)) bad(`Credit type "${line.get("credit_type")}" should be graded, pass_fail or non_credit.`);
      const of = line.get("replaces") ? code(line.get("replaces"), "Replaces") : "";
      const old = await row<{ id: number; title: string; category: string | null; offered_by: string | null; l: number; t: number; p: number; credits: number | null; credit_type: string; status: string }>(
        "select id, title, category, offered_by, l, t, p, credits, credit_type, status from course where code = $1", [cc], c);
      if (!old) {
        await c.query(
          "insert into course (code, title, category, offered_by, l, t, p, credits, credit_type) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [cc, title, category, offered, l, t, p, credits, creditType]);
        replaces.push({ line, code: cc, of, unchanged: false });
        r.added++;
        return;
      }
      const lockedSame = old.l === l && old.t === t && old.p === p && old.credits === credits && old.credit_type === creditType;
      const unchanged = lockedSame && old.title === title && old.category === category && old.offered_by === offered;
      if (of) replaces.push({ line, code: cc, of, unchanged });
      if (unchanged) { r.unchanged++; return; }
      if (coursePublic(old.status) && !lockedSame) bad(`${cc} is published, so L-T-P, credits and credit type cannot change. Give the new version a new code.`);
      await c.query(
        "update course set title = $2, category = $3, offered_by = $4, l = $5, t = $6, p = $7, credits = $8, credit_type = $9, updated_at = now() where id = $1",
        [old.id, title, category, offered, l, t, p, credits, creditType]);
      if (coursePublic(old.status)) await audit(c, user, "correct", "course", old.id, old, { ...old, title, category, offered_by: offered });
      r.changed++;
    });
  }
  for (const x of replaces) {
    await each(x.line, async () => {
      const course = await courseByCode(x.code, c) ?? bad(`${x.code} could not be found.`);
      const of = await findReplaces(c, x.code, x.of, course.id);
      if (of === course.replaces_id) return;
      await c.query("update course set replaces_id = $2, updated_at = now() where id = $1", [course.id, of]);
      if (coursePublic(course.status)) await audit(c, user, "correct", "course", course.id, { replaces_id: course.replaces_id }, { replaces_id: of });
      if (x.unchanged) { r.unchanged--; r.changed++; }
    });
  }
};

const parts = ["objective", "unit", "outcome", "copo", "marks", "textbook", "reference", "extra", "prerequisite"] as const;
type Part = (typeof parts)[number];
const partKey: Record<Exclude<Part, "prerequisite">, keyof Details> = {
  objective: "objectives", unit: "units", outcome: "outcomes", copo: "copo", marks: "marks", textbook: "textbooks", reference: "references", extra: "extra",
};

/** "Units", "unit " and "mark" are all accepted. */
function partOf(raw: string): Part | null {
  const p = raw.trim().toLowerCase().replace(/s$/, "");
  if (p === "mark") return "marks";
  return (parts as readonly string[]).includes(p) ? (p as Part) : null;
}

/** Each course in the file gets exactly the parts given for it; parts not in the file are kept. */
const importDetails: Importer = async (c, user, lines, r, each) => {
  const byCourse = new Map<string, Line[]>();
  for (const line of lines) {
    await each(line, async () => {
      const cc = code(line.get("course"), "Course");
      if (!partOf(line.get("part"))) bad(`Part "${line.get("part")}" should be one of: ${parts.join(", ")}.`);
      byCourse.set(cc, [...(byCourse.get(cc) ?? []), line]);
    });
  }
  for (const [cc, list] of byCourse) {
    await each(list[0], async () => {
      const course = await row<{ id: number; status: string; details: Details }>("select id, status, details from course where code = $1 for update", [cc], c);
      if (!course) bad(`There is no course ${cc}. Import the courses file first.`);
      const d: Details = {};
      const prereqs: { code: string | null; note: string | null; line: Line }[] = [];
      for (const line of list) {
        const part = partOf(line.get("part"))!;
        const no = line.get("no"), title = line.get("title"), text = line.get("text");
        const at = `Line ${line.n}`;
        switch (part) {
          case "objective": (d.objectives ??= []).push(text || title); break;
          case "unit": (d.units ??= []).push({ no: num(no, `${at} unit no`, { int: true, min: 0, max: 99 }) ?? d.units!.length + 1, title, content: text, hours: num(line.get("hours"), `${at} hours`, { min: 0, max: 500 }) }); break;
          case "outcome": {
            const co = no.toUpperCase();
            if (co && d.outcomes?.some((o) => o.code === co)) bad(`${at}: outcome ${co} is listed twice. Each outcome code can be used once.`);
            (d.outcomes ??= []).push({ code: co, text, level: title });
            break;
          }
          case "copo": {
            if (!no || !title) bad(`${at}: a copo row needs no (CO1) and title (PO1).`);
            const v = num(line.get("value"), `${at} value`, { int: true, min: 0, max: 3 }) ?? 0;
            ((d.copo ??= {})[no.toUpperCase()] ??= {})[title.toUpperCase()] = v;
            break;
          }
          case "marks": {
            const side = line.get("side").toLowerCase();
            if (side !== "internal" && side !== "external") bad(`${at}: side should be internal or external.`);
            if (!title) bad(`${at}: a marks row needs a title, such as End exam.`);
            (d.marks ??= []).push({ name: title, side: side as "internal" | "external", weight: num(line.get("value"), `${at} value`, { min: 0, max: 100 }) ?? bad(`${at}: marks need a value.`), note: text });
            break;
          }
          case "textbook": (d.textbooks ??= []).push(text || title); break;
          case "reference": (d.references ??= []).push(text || title); break;
          case "extra": (d.extra ??= []).push({ title: title || bad(`${at}: an extra section needs a title.`), content: text }); break;
          case "prerequisite":
            if (!title && !text) bad(`${at}: a prerequisite row needs a course code in title or words in text.`);
            prereqs.push({ code: title ? code(title, `${at} prerequisite`) : null, note: text.slice(0, 300) || null, line });
            break;
        }
      }
      const check = detailsSchema.safeParse(d);
      if (!check.success) bad(`${cc}: ${check.error.issues[0]?.path.join(" ")} ${check.error.issues[0]?.message}`);
      // Cleaned only after merging: cleaning drops CO-PO rows whose outcome is not in the file, and the file may have only copo rows.
      const given = check.data;
      const old = course.details ?? {};
      if (coursePublic(course.status) && given.marks && old.marks?.length && !sameMarks(given.marks, old.marks)) bad(`${cc} is published, so its marks cannot change.`);
      if (given.marks && marksTotal(given.marks) !== 100) {
        if (coursePublic(course.status)) bad(`${cc}: marks add up to ${marksTotal(given.marks)}, not 100. On a published course they are locked once saved, so they must be complete.`);
        r.warnings.push(`${cc}: marks add up to ${marksTotal(given.marks)}, not 100. It cannot be published until they do.`);
      }
      const touched = new Set(list.map((l) => partOf(l.get("part"))!));
      const merged: Details = { ...old };
      for (const p of touched) if (p !== "prerequisite") Object.assign(merged, { [partKey[p]]: given[partKey[p]] });
      const cos = new Set(merged.outcomes?.map((o) => o.code));
      const orphans = Object.keys(given.copo ?? {}).filter((co) => !cos.has(co));
      if (orphans.length) bad(`${cc}: copo rows for ${orphans.join(", ")} need an outcome with that code, in this file or already saved.`);
      const final = cleanDetails(merged);
      const changed = !sameContent(final, cleanDetails(old));
      if (changed) await c.query("update course set details = $2, updated_at = now() where id = $1", [course.id, final]);
      let priorPrerequisites: { code: string | null; note: string | null }[] | undefined;
      if (touched.has("prerequisite")) {
        const before = await rows<{ code: string | null; note: string | null }>(
          "select c.code, cp.note from course_prerequisite cp left join course c on c.id = cp.required_id where cp.course_id = $1 order by 1, 2", [course.id], c);
        const key = (x: { code: string | null; note: string | null }) => `${x.code ?? ""}|${x.note ?? ""}`;
        if (before.map(key).sort().join() !== prereqs.map(key).sort().join()) {
          priorPrerequisites = before;
          await c.query("delete from course_prerequisite where course_id = $1", [course.id]);
          for (const p of prereqs) {
            let reqId: number | null = null;
            if (p.code) {
              if (p.code === cc) bad(`Line ${p.line.n}: a course cannot need itself.`);
              const req = await row<{ id: number }>("select id from course where code = $1", [p.code], c);
              if (!req) bad(`Line ${p.line.n}: there is no course ${p.code}. Put it in the text column instead.`);
              reqId = req.id;
            }
            await c.query("insert into course_prerequisite (course_id, required_id, note) values ($1, $2, $3)", [course.id, reqId, p.note]);
          }
        }
      }
      if (changed || priorPrerequisites) {
        if (!changed) await c.query("update course set updated_at = now() where id = $1", [course.id]);
        if (coursePublic(course.status)) {
          const nextPrerequisites = priorPrerequisites ? prereqs.map(({ code, note }) => ({ code, note })) : undefined;
          await audit(c, user, "correct", "course", course.id, { details: old, prerequisites: priorPrerequisites }, { details: final, prerequisites: nextPrerequisites });
        }
        r.changed++;
      } else r.unchanged++;
    });
  }
};

/** Each program in the file gets exactly the tabs and rows in the file. Published programs are refused. */
const importSyllabus: Importer = async (c, _user, lines, r, each) => {
  const byProgram = new Map<string, Line[]>();
  for (const line of lines) {
    await each(line, async () => {
      const pc = code(line.get("program"), "Program");
      byProgram.set(pc, [...(byProgram.get(pc) ?? []), line]);
    });
  }
  for (const [pc, list] of byProgram) {
    const program = await row<{ id: number; status: string }>("select id, status from program where code = $1 for update", [pc], c);
    if (!program) { await each(list[0], async () => bad(`There is no program ${pc}. Import the programs file first.`)); continue; }
    if (await sameSyllabus(c, program.id, list)) { r.unchanged++; continue; }
    if (program.status === "published") { await each(list[0], async () => bad(`${pc} is published and its syllabus in the file is different. Copy it to a new year, or change it on its page.`)); continue; }
    const old = await rows<{ title: string; note: string | null }>("select title, note from tab where program_id = $1", [program.id], c);
    const notes = new Map(old.map((t) => [t.title.toLowerCase(), t.note])); // not in the file: a tab with the same title keeps its note
    await c.query("update tab_item set opens_tab_id = null where program_id = $1", [program.id]);
    await c.query("delete from tab where program_id = $1", [program.id]);
    const tabs = new Map<string, number>();
    const opens: { line: Line; item: number; tab: number; title: string }[] = [];
    let tabSort = 0;
    const itemSort = new Map<number, number>();
    for (const line of list) {
      // The tab first, in its own step: a mistake in the row must not take the tab away from the rows after it.
      let found: number | undefined;
      await each(line, async () => {
        const title = limit(line.get("tab"), "Tab", 80) || bad("Tab is empty.");
        found = tabs.get(title.toLowerCase());
        if (found) return;
        const sort = num(line.get("tab_sort"), "tab_sort", { int: true, min: 0, max: 999 }) ?? tabSort + 1;
        const t = await row<{ id: number }>("insert into tab (program_id, title, sort, show_total, note) values ($1, $2, $3, $4, $5) returning id",
          [program.id, title, sort, bool(line.get("show_total"), true), notes.get(title.toLowerCase()) ?? null], c);
        tabSort = Math.max(tabSort, sort);
        found = t!.id;
        tabs.set(title.toLowerCase(), found);
      });
      const tabId = found;
      if (!tabId) continue;
      await each(line, async () => {
        const sort = num(line.get("sort"), "sort", { int: true, min: 0, max: 999 }) ?? (itemSort.get(tabId) ?? 0) + 1;
        itemSort.set(tabId, Math.max(itemSort.get(tabId) ?? 0, sort));
        const cc = line.get("course");
        const nums = ["l", "t", "p", "credits"].map((k) => line.get(k));
        if (!cc && !line.get("placeholder") && !line.get("opens_tab") && !nums.some(Boolean)) return; // an empty tab
        if (cc) {
          if (line.get("placeholder") || line.get("opens_tab") || nums.some(Boolean)) {
            bad("A course row takes its L-T-P and credits from the course. Leave placeholder, l, t, p, credits and opens_tab empty.");
          }
          const course = await row<{ id: number; status: string }>("select id, status from course where code = $1", [code(cc, "Course")], c);
          if (!course) bad(`There is no course ${normCode(cc)}. Import the courses file first.`);
          if (course.status === "withdrawn") r.warnings.push(`Line ${line.n}: ${normCode(cc)} is no longer offered.`);
          await c.query("insert into tab_item (program_id, tab_id, sort, course_id) values ($1, $2, $3, $4)", [program.id, tabId, sort, course.id]);
        } else {
          const ph = limit(line.get("placeholder"), "Placeholder", 200) || bad("Give a course code or a placeholder.");
          const [l, t, p] = nums.slice(0, 3).map((v, i) => num(v, "LTP"[i], { int: true, min: 0, max: 60 }));
          const credits = num(nums[3], "Credits", { min: 0, max: 99, oneDecimal: true });
          const it = await row<{ id: number }>(
            "insert into tab_item (program_id, tab_id, sort, placeholder, l, t, p, credits) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
            [program.id, tabId, sort, ph, l, t, p, credits], c);
          if (line.get("opens_tab")) opens.push({ line, item: it!.id, tab: tabId, title: line.get("opens_tab") });
        }
      });
    }
    for (const o of opens) {
      await each(o.line, async () => {
        const tabId = tabs.get(o.title.toLowerCase());
        if (!tabId) bad(`opens_tab "${o.title}" is not a tab of ${pc}.`);
        if (tabId === o.tab) bad("A placeholder cannot open its own tab.");
        await c.query("update tab_item set opens_tab_id = $2 where id = $1", [o.item, tabId]);
      });
    }
    await c.query("update program set updated_at = now() where id = $1", [program.id]);
    if (old.length) r.changed++; else r.added++;
  }
};

const syllabusSql = `
    select p.code as program, t.title as tab, t.sort as tab_sort, case when t.show_total then 'yes' else 'no' end as show_total,
           i.sort, c.code as course, i.placeholder, i.l, i.t, i.p, i.credits, o.title as opens_tab
    from program p join tab t on t.program_id = p.id
    left join tab_item i on i.tab_id = t.id
    left join course c on c.id = i.course_id
    left join tab o on o.id = i.opens_tab_id`;

/** True when the file lists exactly the rows the program has now, in the same order. Sort numbers are not compared. */
async function sameSyllabus(c: pg.PoolClient, programId: number, list: Line[]) {
  const n = (v: unknown) => (v === null || v === undefined || v === "" ? "" : Number.isFinite(Number(v)) ? String(Number(v)) : String(v));
  const key = (x: { tab: string; show_total: string; course: string; placeholder: string; l: unknown; t: unknown; p: unknown; credits: unknown; opens_tab: string }) =>
    JSON.stringify([x.tab.toLowerCase(), /^(no|n|false|0)$/i.test(x.show_total) ? "no" : "yes", normCode(x.course), x.placeholder,
      n(x.l), n(x.t), n(x.p), n(x.credits), x.opens_tab.toLowerCase()]);
  const now = await rows<Record<string, unknown>>(`${syllabusSql} where p.id = $1 order by t.sort, t.id, i.sort, i.id`, [programId], c);
  if (now.length !== list.length) return false;
  const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  return now.every((x, i) => key({
    tab: s(x.tab), show_total: s(x.show_total), course: s(x.course), placeholder: s(x.placeholder), l: x.l, t: x.t, p: x.p, credits: x.credits, opens_tab: s(x.opens_tab),
  }) === key({
    tab: list[i].get("tab"), show_total: list[i].get("show_total"), course: list[i].get("course"), placeholder: list[i].get("placeholder"),
    l: list[i].get("l"), t: list[i].get("t"), p: list[i].get("p"), credits: list[i].get("credits"), opens_tab: list[i].get("opens_tab"),
  }));
}

const importers: Record<CsvKind, Importer> = { programs: importPrograms, courses: importCourses, details: importDetails, syllabus: importSyllabus };

/** The same four files, so an export can be edited and imported again. */
export async function exportCsv(kind: CsvKind): Promise<string> {
  if (kind === "programs") {
    const list = await rows<{ code: string; title: string; type: string; duration: number | null }>("select code, title, type, duration from program where code is not null order by base_code, year");
    return toCsv(csvKinds.programs, list.map((p) => [p.code, p.title, p.type, p.duration]));
  }
  if (kind === "courses") {
    const list = await rows<Record<string, unknown>>(`
      select c.code, c.title, c.category, c.offered_by, c.l, c.t, c.p, c.credits, c.credit_type, r.code as replaces
      from course c left join course r on r.id = c.replaces_id where c.code is not null order by c.base_code, c.year`);
    return toCsv(csvKinds.courses, list.map((x) => csvKinds.courses.map((k) => x[k])));
  }
  if (kind === "details") {
    const out: unknown[][] = [];
    const list = await rows<{ id: number; code: string; details: Details }>("select id, code, details from course where code is not null order by base_code, year");
    const pre = Map.groupBy(await rows<{ course_id: number; code: string | null; note: string | null }>(
      "select cp.course_id, c.code, cp.note from course_prerequisite cp left join course c on c.id = cp.required_id order by cp.id"), (p) => p.course_id);
    for (const { id, code: cc, details: d } of list) {
      d.objectives?.forEach((s, i) => out.push([cc, "objective", i + 1, "", s, "", "", ""]));
      d.units?.forEach((u) => out.push([cc, "unit", u.no, u.title, u.content, u.hours ?? "", "", ""]));
      d.outcomes?.forEach((o) => out.push([cc, "outcome", o.code, o.level ?? "", o.text, "", "", ""]));
      for (const [co, row] of Object.entries(d.copo ?? {})) for (const [po, v] of Object.entries(row)) out.push([cc, "copo", co, po, "", "", "", v]);
      d.marks?.forEach((m) => out.push([cc, "marks", "", m.name, m.note ?? "", "", m.side, m.weight]));
      d.textbooks?.forEach((s, i) => out.push([cc, "textbook", i + 1, "", s, "", "", ""]));
      d.references?.forEach((s, i) => out.push([cc, "reference", i + 1, "", s, "", "", ""]));
      d.extra?.forEach((e, i) => out.push([cc, "extra", i + 1, e.title, e.content, "", "", ""]));
      pre.get(id)?.forEach((p) => out.push([cc, "prerequisite", "", p.code ?? "", p.note ?? "", "", "", ""]));
    }
    return toCsv(csvKinds.details, out);
  }
  const list = await rows<Record<string, unknown>>(`${syllabusSql} where p.code is not null order by p.base_code, p.year, t.sort, t.id, i.sort, i.id`);
  return toCsv(csvKinds.syllabus, list.map((x) => csvKinds.syllabus.map((k) => x[k])));
}
