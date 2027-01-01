import { z } from "zod";
import { oneDecimal } from "./rules";

const blank = (v: unknown) => v === undefined || (typeof v === "string" && !v.trim());
const hoursNumber = z.coerce.number("Hours must be a number.").int("Hours are whole numbers.").min(0, "Hours cannot be negative.").max(60, "Hours are at most 60 a week.");
/** L, T or P hours a week of a course, from a form field. Blank is 0. */
export const courseHours = z.preprocess((v) => (blank(v) ? 0 : v), hoursNumber);
/** L, T or P hours of a placeholder row. Blank stays empty. */
export const placeholderHours = z.preprocess((v) => (blank(v) ? null : v), hoursNumber.nullable());
/** Credits from a form field. Blank means the program does not use credits. */
export const creditsField = z.preprocess((v) => (blank(v) ? null : v),
  z.coerce.number("Credits must be a number.").min(0, "Credits cannot be negative.").max(99, "Credits are at most 99.")
    .refine(oneDecimal, "Credits can have at most one decimal place, such as 2.5.").nullable());

const text = (max = 2000) => z.string().trim().max(max);
const num = z.coerce.number().finite();

const unitSchema = z.object({
  no: z.coerce.number().int().min(0).max(99),
  title: text(300),
  content: text(10000).default(""),
  hours: num.min(0).max(500).nullable().optional(),
});
const outcomeSchema = z.object({ code: text(20), text: text(1000), level: text(40).optional().default("") });
const markSchema = z.object({
  name: text(100),
  side: z.enum(["internal", "external"]),
  weight: num.min(0, "Marks cannot be negative.").max(100),
  note: text(200).optional().default(""),
});
const extraSchema = z.object({ title: text(200), content: text(20000).default("") });

export const detailsSchema = z.object({
  objectives: z.array(text(1000)).max(50).optional(),
  units: z.array(unitSchema).max(60).optional(),
  outcomes: z.array(outcomeSchema).max(40).optional(),
  copo: z.record(z.string().max(20), z.record(z.string().max(20), z.coerce.number().int().min(0).max(3))).optional(),
  marks: z.array(markSchema).max(30).optional(),
  textbooks: z.array(text(500)).max(50).optional(),
  references: z.array(text(500)).max(80).optional(),
  extra: z.array(extraSchema).max(20).optional(),
});
export type Details = z.infer<typeof detailsSchema>;

const codeText = z.object({ code: text(20), text: text(2000) });
export const outcomesSchema = z.object({
  peo: z.array(codeText).max(30).optional().default([]),
  po: z.array(codeText).max(40).optional().default([]),
  pso: z.array(codeText).max(30).optional().default([]),
});
export type ProgramOutcomes = z.infer<typeof outcomesSchema>;

/** Drops empty rows so a half-filled form does not save blanks. */
export function cleanDetails(d: Details): Details {
  const out: Details = {};
  const objectives = d.objectives?.filter((s) => s.trim());
  if (objectives?.length) out.objectives = objectives;
  const units = d.units?.filter((u) => u.title || u.content);
  if (units?.length) out.units = units;
  const outcomes = d.outcomes?.filter((o) => o.code || o.text);
  if (outcomes?.length) out.outcomes = outcomes;
  if (d.copo && outcomes?.length) {
    const copo: Record<string, Record<string, number>> = {};
    for (const o of outcomes) {
      const row = Object.fromEntries(Object.entries(d.copo[o.code] ?? {}).filter(([k, v]) => k.trim() && v > 0));
      if (Object.keys(row).length) copo[o.code] = row;
    }
    if (Object.keys(copo).length) out.copo = copo;
  }
  const marks = d.marks?.filter((m) => m.name || m.weight);
  if (marks?.length) out.marks = marks;
  const textbooks = d.textbooks?.filter((s) => s.trim());
  if (textbooks?.length) out.textbooks = textbooks;
  const references = d.references?.filter((s) => s.trim());
  if (references?.length) out.references = references;
  const extra = d.extra?.filter((e) => e.title || e.content);
  if (extra?.length) out.extra = extra;
  return out;
}

/** Viewer: anyone not on the access list, signed in or not. Both can only read. */
export type User = { username: string; level: "viewer" | "editor" | "admin" };

export type ProgramStatus = "draft" | "review" | "published";
export type CourseStatus = "draft" | "review" | "published" | "withdrawn";

/** What every save returns to the form. */
export type Result = { ok?: string; error?: string; warnings?: string[] };
