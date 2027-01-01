import { revalidatePath } from "next/cache";
import { messageOf } from "./errors";
import { getUser } from "./session";
import { canEdit } from "@/lib/rules";
import type { Result, User } from "@/lib/types";

/**
 * Every save goes through here: checks the person, runs the service, refreshes pages,
 * and turns any error into a message for the form. fn may return a success message or warnings.
 * level: "editor" lets editors and admins in; viewers never.
 */
export async function run(level: "editor" | "admin", fn: (user: User) => Promise<string | string[] | number | void>, ok = "Saved."): Promise<Result> {
  const user = await getUser();
  if (!user) return { error: "You are signed out. Sign in again; your typing is still on this page." };
  if (!canEdit(user)) return { error: "You are a viewer and can't edit. Ask an admin to give you access." };
  if (level === "admin" && user.level !== "admin") return { error: "Only an admin can do this." };
  try {
    const out = await fn(user);
    revalidatePath("/", "layout");
    return Array.isArray(out) ? { ok, warnings: out } : { ok: typeof out === "string" ? out : ok };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

export function str(fd: FormData, name: string) {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
}

export function int(fd: FormData, name: string) {
  const n = Number(str(fd, name));
  // Ids are Postgres integers; a bigger number would fail in the database instead of reading as "not found".
  return Number.isInteger(n) && Math.abs(n) <= 2147483647 ? n : 0;
}

export function checked(fd: FormData, name: string) {
  return fd.get(name) === "on" || fd.get(name) === "true";
}
