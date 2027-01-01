import type pg from "pg";
import { row, tx } from "./db";
import { audit, fail } from "./errors";
import type { User } from "@/lib/types";

const steps = {
  review: { from: "draft", to: "review", action: "send for review", refuse: "Only a draft can be sent for review." },
  back: { from: "review", to: "draft", action: "send back", refuse: "Only one waiting for review can be sent back." },
  "take back": { from: "review", to: "draft", action: "take back", refuse: "It is not waiting for review." },
};

/** Draft to review and back, the same for programs and courses. Publishing is in programs.ts and courses.ts. */
export async function reviewStep(user: User, entity: "program" | "course", id: number, step: keyof typeof steps, note = "") {
  const s = steps[step] ?? fail("Unknown action.");
  const n = note.trim().slice(0, 2000);
  if (step === "back") {
    if (user.level !== "admin") fail(`Only an admin can send a ${entity} back.`);
    if (!n) fail("Write what needs to change.");
  }
  return tx(async (c) => {
    const r = await row<{ status: string }>(`select status from ${entity} where id = $1 for update`, [id], c);
    if (!r) fail(`This ${entity} no longer exists.`);
    if (r.status !== s.from) fail(r.status === "published" && step === "review" ? `This ${entity} is already published.` : s.refuse);
    await c.query(`update ${entity} set status = $2, review_note = $3, updated_at = now() where id = $1`, [id, s.to, step === "back" ? n : null]);
    await audit(c, user, s.action, entity, id, { status: r.status }, step === "back" ? { status: s.to, note: n } : { status: s.to });
  });
}

/** A revision was published or discarded: its log entries move to the live row, and the step is logged there. */
export async function closeRevision(c: pg.PoolClient, user: User, action: string, entity: "program" | "course", revId: number, liveId: number, before: unknown, after: unknown) {
  await c.query("update audit_log set entity_id = $3 where entity = $1 and entity_id = $2", [entity, revId, liveId]);
  await audit(c, user, action, entity, liveId, before, after);
}
