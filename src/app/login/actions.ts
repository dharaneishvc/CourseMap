"use server";

import { redirect } from "next/navigation";
import { row } from "@/server/db";
import { sampleMode, sampleViewer } from "@/server/institute";
import { endSession, startSession } from "@/server/session";
import type { Result } from "@/lib/types";
import { landing, safeNext } from "@/lib/rules";

/** The sample site's "view as" picker: a listed person or the sample viewer. Refused on a real site. */
export async function viewAs(_prev: Result, fd: FormData): Promise<Result> {
  if (!sampleMode()) return { error: "Sign in with your college account." };
  const username = String(fd.get("username") ?? "");
  const a = await row<{ level: string }>("select level from access where username = $1", [username]);
  if (!a && username !== sampleViewer) return { error: "This person is not in the sample list now." };
  await startSession(username, "sample");
  redirect(landing(safeNext(String(fd.get("next") ?? "")), a?.level ?? "viewer"));
}

export async function logout() {
  await endSession();
  redirect("/");
}
