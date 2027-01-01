import type { z } from "zod";
import type { Db } from "./db";
import { canEdit, codeProblem, normCode } from "@/lib/rules";
import type { User } from "@/lib/types";

/** A problem the person can fix. Its message is shown on the form as it is. */
class UserError extends Error {}

export function fail(message: string): never {
  throw new UserError(message);
}

/** The checked form, or a message about the first thing wrong with it. */
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) fail(r.error.issues[0]?.message ?? "Check the form.");
  return r.data;
}

export function checkCode(raw: string) {
  const code = normCode(raw);
  const problem = codeProblem(code);
  if (problem) fail(problem);
  return code;
}

const constraintMessages: Record<string, string> = {
  program_code_key: "That program code is already used.",
  course_code_key: "That course code is already used.",
  tab_program_id_title_key: "This program already has a tab with that title.",
  tab_item_tab_id_course_id_key: "That course is already in this tab.",
  course_prerequisite_course_id_required_id_key: "That prerequisite is already listed.",
  program_revises_id_key: "Changes are already proposed for this program. Open them from its page.",
  course_revises_id_key: "Changes are already proposed for this course. Open them from its page.",
  // Deleting a course unlinks it first, so these come only from adding a link to a course deleted at the same moment.
  tab_item_course_id_fkey: "That course was just deleted. Reload the page.",
  course_prerequisite_required_id_fkey: "That course was just deleted. Reload the page.",
  course_replaces_id_fkey: "The course it replaces was just deleted. Reload the page.",
  tab_item_opens_tab_id_program_id_fkey: "A placeholder opens this tab. Change that placeholder first.",
};

/** Turns any error into a message for the form. Unknown errors are logged and given a general message. */
export function messageOf(e: unknown): string {
  if (e instanceof UserError) return e.message;
  const pg = e as { code?: string; constraint?: string };
  if (pg?.constraint && constraintMessages[pg.constraint]) return constraintMessages[pg.constraint];
  if (pg?.code === "23505") return "That is already used.";
  if (pg?.code === "23503") return "This is linked from somewhere else, so it cannot be changed this way.";
  if (pg?.code === "23514") return "Some values are not allowed. Check the numbers and codes.";
  console.error(e);
  return "Something went wrong. Please try again.";
}

/** Every change is logged here, so this also refuses a viewer: the change rolls back even if a check was missed. */
export async function audit(db: Db, user: User | { username: string }, action: string, entity: string, id: number, before: unknown, after: unknown) {
  if ("level" in user && !canEdit(user)) fail("Only editors and admins can change things.");
  await db.query(
    "insert into audit_log (username, action, entity, entity_id, before, after) values ($1, $2, $3, $4, $5, $6)",
    [user.username, action, entity, id, before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after)],
  );
}
