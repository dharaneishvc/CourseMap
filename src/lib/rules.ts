// Pure rules, used on the server, in the browser and in tests. No database here.

const CODE_RE = /^[0-9]{2}[A-Z0-9-]+$/;

/** Editors and admins can change things. A viewer only reads. */
export function canEdit(user: { level: string }) {
  return user.level === "editor" || user.level === "admin";
}

/** What each level can do, lowest first. Shown on the account page; the access page uses the same words. */
export const levels = [
  { level: "viewer", name: "Viewer", can: "Anyone not on the access list, signed in or not. Both can only read." },
  { level: "editor", name: "Editor", can: "Also changes drafts and sends them for review." },
  { level: "admin", name: "Admin", can: "Also publishes, corrects published pages, imports, and manages access." },
] as const;

export function levelName(level: string) {
  return levels.find((l) => l.level === level)?.name ?? level;
}

/** Upper case, no spaces. "23 cs202 " becomes "23CS202". */
export function normCode(raw: string) {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

/** Why a code is not accepted, or null when it is fine. */
export function codeProblem(code: string): string | null {
  if (!code) return "Enter a code.";
  if (!/^[0-9]{2}/.test(code)) {
    const yy = String(new Date().getFullYear()).slice(2);
    return `The code must start with the two-digit year, for example ${yy}${code.replace(/^[^A-Z0-9]+/, "")}.`;
  }
  if (code.length < 3) return "Add the code after the year.";
  if (!CODE_RE.test(code)) return "Use only capital letters, digits and dashes.";
  if (code.length > 40) return "The code is too long.";
  return null;
}

/** Same as the generated column: 70 to 99 mean 1970 to 1999. */
export function yearOf(code: string) {
  const yy = Number(code.slice(0, 2));
  return yy + (yy >= 70 ? 1900 : 2000);
}

export function baseOf(code: string) {
  return code.slice(2);
}

/** "ug " typed when "UG" exists picks "UG", so the same value is not added twice. */
export function pickExisting(value: string | null | undefined, existing: readonly string[]): string | null {
  const v = (value ?? "").trim().replace(/\s+/g, " ");
  if (!v) return null;
  const key = v.toLowerCase();
  return existing.find((e) => e.toLowerCase() === key) ?? v;
}

/** Students see published and withdrawn courses. Drafts and courses in review only editors see. */
export const coursePublic = (s: string | null) => s === "published" || s === "withdrawn";
/** The badge of a course students do not see yet. */
export const draftLabel = (s: string | null) => (s === "draft" ? "Draft" : s === "review" ? "In review" : "");

export type CreditType = "graded" | "pass_fail" | "non_credit";

export function creditLabel(credits: number | null | undefined, type: CreditType | null | undefined) {
  const n = credits === null || credits === undefined ? "" : fmtNum(credits);
  if (type === "pass_fail") return n ? `${n} P/F` : "P/F";
  if (type === "non_credit") return n && credits !== 0 ? `${n} NC` : "NC";
  return n;
}

/** Credits are stored with one decimal place, so 2.25 would quietly become 2.3. */
export function oneDecimal(n: number) {
  return Math.abs(n * 10 - Math.round(n * 10)) < 1e-9;
}

export function fmtNum(n: number) {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

export function ltp(l: number | null, t: number | null, p: number | null) {
  if (l === null && t === null && p === null) return "";
  return `${l ?? 0}-${t ?? 0}-${p ?? 0}`;
}

export type Mark = { name: string; side: "internal" | "external"; weight: number; note?: string };

/** Rounded, so 6.2 + 32.5 + 27.1 + 34.2 is 100 and not 100.00000000000001. */
export function marksTotal(marks: readonly Mark[] | null | undefined) {
  return Math.round((marks ?? []).reduce((s, m) => s + (Number(m.weight) || 0), 0) * 1000) / 1000;
}

/** 70 internal and 30 external shows as "70:30". Never typed. */
export function marksRatio(marks: readonly Mark[] | null | undefined) {
  if (!marks || marks.length === 0) return "";
  let i = 0, e = 0;
  for (const m of marks) {
    if (m.side === "external") e += Number(m.weight) || 0;
    else i += Number(m.weight) || 0;
  }
  return `${fmtNum(i)}:${fmtNum(e)}`;
}

type TotalRow = { l: number | null; t: number | null; p: number | null; credits: number | null };

export function addRows(list: readonly TotalRow[]) {
  const out = { l: 0, t: 0, p: 0, credits: 0, hasCredits: false };
  for (const r of list) {
    out.l += r.l ?? 0;
    out.t += r.t ?? 0;
    out.p += r.p ?? 0;
    if (r.credits !== null && r.credits !== undefined) {
      out.credits += Number(r.credits);
      out.hasCredits = true;
    }
  }
  return out;
}

/** Heading on the main page: "4-year UG", "6-month Certificate", "Minor". */
export function groupHeading(type: string, duration: number | null) {
  if (duration === null || duration === undefined) return type;
  if (duration < 1) return `${Math.round(duration * 12)}-month ${type}`;
  return `${fmtNum(duration)}-year ${type}`;
}

/** "Semester 3" becomes "semester-3", for ?tab= in the address. Letters of every language stay, so each tab has its own address. */
export function slugify(s: string) {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "tab";
}

/** Only for paths on this site, so a link cannot send people elsewhere after sign-in. Read the way a browser reads it. */
export function safeNext(next: string | null | undefined) {
  const here = "http://this.site";
  const url = next?.startsWith("/") && URL.canParse(next, here) ? new URL(next, here) : null;
  return url?.origin === here ? url.pathname + url.search + url.hash : "/admin";
}

/** Where to go after signing in. A viewer can't open admin pages, so they see their account page instead. */
export function landing(next: string, level: string) {
  return !canEdit({ level }) && /^\/admin(\/|\?|#|$)/.test(next) ? "/account" : next;
}

/** A CSV cell that Excel would run as a formula gets a leading quote. */
export function safeCell(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function toCsv(header: readonly string[], data: readonly (readonly unknown[])[]) {
  const cell = (v: unknown) => {
    const s = safeCell(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...data].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** One value from the address, cut to a sensible length. Missing or repeated values count as empty. */
export function one(v: string | string[] | undefined, max = 200) {
  return typeof v === "string" ? v.slice(0, max) : "";
}

/** A page number from the address. Anything else means the first page. */
export function pageNo(v: string | string[] | undefined) {
  return /^[1-9]\d{0,5}$/.test(one(v)) ? Number(v) : 1;
}

/** An id from the address. 0 is never used, so a mistyped address is "not found" and not an error. */
export function idFrom(v: string) {
  return /^\d{1,9}$/.test(v) ? Number(v) : 0;
}

/** For ILIKE: finds the text anywhere, with % and _ taken as typed. */
export function contains(s: string) {
  return `%${s.trim().replace(/[\\%_]/g, "\\$&")}%`;
}
