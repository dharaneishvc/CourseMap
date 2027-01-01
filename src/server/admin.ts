import { row, rows, tx, type Db } from "./db";
import { audit, fail } from "./errors";
import { courseLabel, liveCourse, liveProgram, programLabel } from "./queries";
import { contains } from "@/lib/rules";
import type { User } from "@/lib/types";

type AccessRow = { username: string; level: "editor" | "admin"; linked: boolean };

/** Everyone raised above viewer. Anyone not listed is a viewer. */
export async function listAccess() {
  return rows<AccessRow>("select username, level, sso_id is not null as linked from access order by level, username");
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Shown on the account page, so a viewer or editor knows whom to ask for more. */
export async function adminEmails() {
  return (await rows<{ username: string }>("select username from access where level = 'admin' order by username")).map((r) => r.username);
}

async function keepAnAdmin(c: Db, username: string) {
  const others = await row<{ n: number }>("select count(*) as n from access where level = 'admin' and username <> $1", [username], c);
  if (!others?.n) fail("This is the last admin. Make someone else an admin first.");
}

/**
 * Gives, changes or takes away one person's access. Level viewer deletes their row. The last admin cannot be lowered.
 * add: from the "Add a person" form, which must not quietly change someone already in the list.
 */
export async function saveAccess(user: User, input: { username: string; level: string; add?: boolean }) {
  if (user.level !== "admin") fail("Only an admin can change access.");
  const username = input.username.trim().toLowerCase();
  if (!EMAIL.test(username) || username.length > 200) fail("Enter the college email the person signs in with.");
  const level = input.level;
  if (level !== "editor" && level !== "admin" && (level !== "viewer" || input.add)) fail("Choose editor or admin.");
  return tx(async (c) => {
    await c.query("lock table access in share row exclusive mode");
    const before = await row<{ level: string }>("select level from access where username = $1", [username], c);
    if (input.add && before) fail(`${username} is already in the list below. Change their level there.`);
    if (level === "viewer" && !before) fail(`${username} is already a viewer.`);
    if (before?.level === "admin" && level !== "admin") await keepAnAdmin(c, username);
    if (level === "viewer") {
      await c.query("delete from access where username = $1", [username]);
      await audit(c, user, "remove access", "access", 0, { username, ...before }, null);
      return;
    }
    await c.query(
      `insert into access (username, level) values ($1, $2)
       on conflict (username) do update set level = excluded.level`, [username, level]);
    await audit(c, user, before ? "change access" : "give access", "access", 0, before ? { username, ...before } : null, { username, level });
  });
}

/** Forgets which SSO account an email signed in with, so a person whose college account changed can sign in again. */
export async function resetSignIn(user: User, username: string) {
  if (user.level !== "admin") fail("Only an admin can change access.");
  return tx(async (c) => {
    const r = await row<{ username: string }>(
      "update access set sso_id = null where username = $1 and sso_id is not null returning username", [username.trim().toLowerCase()], c);
    if (!r) fail("This account is not linked yet, so there is nothing to reset.");
    await audit(c, user, "reset sign-in", "access", 0, { username: r.username }, null);
  });
}

export async function dashboard() {
  const [programs, courses, pending, notes, badMarks] = await Promise.all([
    rows<{ id: number; code: string; title: string; status: string; review_note: string | null; updated_at: Date }>(
      `select p.id, ${programLabel} as code, p.title, p.status, p.review_note, p.updated_at from program p ${liveProgram}
       where p.status <> 'published' order by p.status = 'review' desc, p.updated_at desc`),
    rows<{ id: number; code: string; title: string; status: string; review_note: string | null; updated_at: Date }>(
      `select c.id, ${courseLabel} as code, c.title, c.status, c.review_note, c.updated_at from course c ${liveCourse}
       where c.status in ('draft', 'review') order by c.status = 'review' desc, c.updated_at desc limit 100`),
    rows<{ id: number; code: string; title: string }>(`select id, code, title from course where code_pending and code is not null order by code`),
    rows<{ id: number; code: string; note: string }>(
      `select c.id, c.code, cp.note from course_prerequisite cp join course c on c.id = cp.course_id where cp.required_id is null and c.code is not null order by c.code`),
    rows<{ id: number; code: string; total: number }>(`
      select id, code, total from (
        select id, code, (select coalesce(sum((m ->> 'weight')::numeric), 0) from jsonb_array_elements(details -> 'marks') m) as total
        from course where code is not null and jsonb_typeof(details -> 'marks') = 'array' and jsonb_array_length(details -> 'marks') > 0) x
      where total <> 100 order by code`),
  ]);
  return { programs, courses, pending, notes, badMarks };
}

type LogRow = {
  id: number; at: Date; username: string; action: string; entity: string; entity_id: number; code: string | null; deleted_code: string | null; before: unknown; after: unknown;
};

export async function listLog(filter: { entity: string; username: string; q: string; page: number }) {
  const list = await rows<LogRow>(`
    select l.id, l.at, l.username, l.action, l.entity, l.entity_id, coalesce(${programLabel}, ${courseLabel}) as code, d.before ->> 'code' as deleted_code, l.before, l.after
    from audit_log l
    left join program p on l.entity = 'program' and p.id = l.entity_id ${liveProgram}
    left join course c on l.entity = 'course' and c.id = l.entity_id ${liveCourse}
    left join audit_log d on d.entity = l.entity and d.entity_id = l.entity_id and d.action = 'delete'
    where ($1::text is null or l.entity = $1 or ($1 = 'import' and l.action = 'import'))
      and ($2::text is null or l.username = $2)
      and ($3::text is null or coalesce(p.code, lp.code, c.code, lc.code, d.before ->> 'code') ilike $3)
    order by l.id desc limit 51 offset $4`,
    [filter.entity || null, filter.username.trim().toLowerCase() || null, filter.q ? contains(filter.q) : null, (filter.page - 1) * 50]);
  return { list: list.slice(0, 50), more: list.length > 50 };
}

export async function adminPrograms(q: string, status: string, page: number) {
  const list = await rows<{ id: number; code: string; title: string; type: string; duration: number | null; status: string; tabs: number; courses: number }>(`
    select p.id, ${programLabel} as code, p.title, p.type, p.duration, p.status,
      (select count(*) from tab t where t.program_id = p.id) as tabs,
      (select count(distinct course_id) from tab_item i where i.program_id = p.id) as courses
    from program p ${liveProgram}
    where (coalesce(p.code, lp.code) ilike $1 or p.title ilike $1) and ($2 = '' or p.status = $2)
    order by coalesce(p.base_code, lp.base_code), coalesce(p.year, lp.year) desc, p.id limit 101 offset $3`, [contains(q), status, (page - 1) * 100]);
  return { list: list.slice(0, 100), more: list.length > 100 };
}

export async function adminCourses(q: string, status: string, category: string, page: number) {
  const list = await rows<{ id: number; code: string; title: string; category: string | null; credits: number | null; credit_type: "graded" | "pass_fail" | "non_credit"; status: string; used: number; code_pending: boolean }>(`
    select c.id, ${courseLabel} as code, c.title, c.category, c.credits, c.credit_type, c.status, c.code_pending and c.code is not null as code_pending,
      (select count(distinct i.program_id) from tab_item i join program p on p.id = i.program_id where i.course_id = c.id and p.code is not null) as used
    from course c ${liveCourse}
    where (coalesce(c.code, lc.code) ilike $1 or c.title ilike $1)
      and ($2 = '' or c.status = $2) and ($3 = '' or c.category = $3)
    order by coalesce(c.base_code, lc.base_code), coalesce(c.year, lc.year) desc, c.id limit 101 offset $4`, [contains(q), status, category, (page - 1) * 100]);
  return { list: list.slice(0, 100), more: list.length > 100 };
}
