"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { run, str, int, checked } from "@/server/act";
import * as P from "@/server/programs";
import * as C from "@/server/courses";
import { resetSignIn, saveAccess } from "@/server/admin";
import { importCsv, type CsvKind, type ImportReport } from "@/server/csv";
import { messageOf } from "@/server/errors";
import { courseById, programById, programTabs } from "@/server/queries";
import { reviewStep } from "@/server/review";
import { getEditor, getUser } from "@/server/session";
import type { Result } from "@/lib/types";

type R = Promise<Result>;

const programFields = (fd: FormData) => ({
  title: str(fd, "title"), type: str(fd, "type"), duration: str(fd, "duration"),
  overview: str(fd, "overview"), approval_note: str(fd, "approval_note"),
});

// ---------- Programs ----------

export async function createProgramAction(_: Result, fd: FormData): R {
  let id = 0;
  const r = await run("editor", async (u) => {
    id = await P.createProgram(u, { code: str(fd, "code"), ...programFields(fd), start: { count: int(fd, "count"), label: str(fd, "label") } });
  });
  if (r.error) return r;
  redirect(`/admin/programs/${id}`);
}

export async function saveProgramAction(_: Result, fd: FormData): R {
  return run("editor", (u) => P.saveProgram(u, int(fd, "id"), { code: str(fd, "code"), version: str(fd, "version"), ...programFields(fd) }));
}

export async function saveOutcomesAction(_: Result, fd: FormData): R {
  return run("editor", (u) => P.saveOutcomes(u, int(fd, "id"), str(fd, "json"), str(fd, "version")));
}

export async function copyProgramAction(_: Result, fd: FormData): R {
  let id = 0;
  const r = await run("editor", async (u) => { id = await P.copyProgram(u, int(fd, "id"), str(fd, "code")); });
  if (r.error) return r;
  redirect(`/admin/programs/${id}?copied=1`);
}

export async function deleteProgramAction(_: Result, fd: FormData): R {
  let liveId: number | null = null;
  const r = await run("editor", async (u) => { liveId = await P.deleteProgram(u, int(fd, "id")); });
  if (r.error) return r;
  redirect(liveId ? `/admin/programs/${liveId}?discarded=1` : "/admin/programs?deleted=1");
}

export async function programStatusAction(_: Result, fd: FormData): R {
  const id = int(fd, "id");
  switch (str(fd, "do")) {
    case "review": return run("editor", (u) => P.sendForReview(u, id), "Sent for review. An admin will publish it or send it back.");
    case "back": return run("admin", (u) => P.sendBack(u, id, str(fd, "note")), "Sent back to the editors with your note.");
    case "take back": return run("editor", (u) => P.takeBack(u, id), "Taken back. You can edit it again.");
    case "propose": {
      let revId = 0;
      const r = await run("editor", async (u) => { revId = await P.proposeProgramChanges(u, id); });
      if (r.error) return r;
      redirect(`/admin/programs/${revId}`);
    }
    case "unpublish": return run("admin", (u) => P.unpublishProgram(u, id), "Unpublished. It is a draft again and hidden from students.");
    case "publish": return run("admin", (u) => P.publishProgram(u, id, checked(fd, "with_courses")), "Published. Students can see it now.");
    case "publish changes": {
      let liveId = 0;
      const r = await run("admin", async (u) => { liveId = (await programById(id))?.revises_id ?? 0; return P.publishProgram(u, id, checked(fd, "with_courses")); });
      if (r.error) return r;
      redirect(`/admin/programs/${liveId}?published=1`);
    }
    default: return { error: "Unknown action." };
  }
}

// ---------- Tabs ----------

const tabFields = (fd: FormData) => ({ title: str(fd, "title"), show_total: checked(fd, "show_total"), note: str(fd, "note") });

export async function addTabAction(_: Result, fd: FormData): R {
  if (int(fd, "count") > 0) return run("editor", (u) => P.addTabSet(u, int(fd, "program_id"), int(fd, "count"), str(fd, "label")), "Tabs added.");
  return run("editor", (u) => P.addTab(u, int(fd, "program_id"), tabFields(fd)), "Tab added.");
}

export async function saveTabAction(_: Result, fd: FormData): R {
  return run("editor", (u) => P.saveTab(u, int(fd, "tab_id"), tabFields(fd)));
}

export async function tabAction(_: Result, fd: FormData): R {
  const tabId = int(fd, "tab_id");
  switch (str(fd, "do")) {
    case "up": return run("editor", (u) => P.moveTab(u, tabId, -1), "Moved.");
    case "down": return run("editor", (u) => P.moveTab(u, tabId, 1), "Moved.");
    case "delete": return run("editor", (u) => P.deleteTab(u, tabId), "Tab deleted.");
    default: return { error: "Unknown action." };
  }
}

export async function programTabsAction(code: string) {
  return (await getEditor()) ? programTabs(code) : [];
}

export async function copyTabAction(_: Result, fd: FormData): R {
  return run("editor", (u) => P.copyTab(u, int(fd, "program_id"), int(fd, "source_tab_id"), str(fd, "title")), "Tab copied.");
}

// ---------- Rows ----------

const placeholderFields = (fd: FormData) => ({
  placeholder: str(fd, "placeholder"), l: str(fd, "l"), t: str(fd, "t"), p: str(fd, "p"), credits: str(fd, "credits"), opens_tab_id: str(fd, "opens_tab_id"),
});

export async function addRowAction(_: Result, fd: FormData): R {
  const tabId = int(fd, "tab_id");
  if (str(fd, "kind") === "placeholder") return run("editor", (u) => P.addPlaceholder(u, tabId, placeholderFields(fd)), "Placeholder added.");
  return run("editor", (u) => P.addCourseToTab(u, tabId, str(fd, "code")), "Course added.");
}

export async function savePlaceholderAction(_: Result, fd: FormData): R {
  return run("editor", (u) => P.savePlaceholder(u, int(fd, "item_id"), placeholderFields(fd)));
}

export async function rowAction(_: Result, fd: FormData): R {
  const itemId = int(fd, "item_id");
  switch (str(fd, "do")) {
    case "up": return run("editor", (u) => P.moveItem(u, itemId, -1), "Moved.");
    case "down": return run("editor", (u) => P.moveItem(u, itemId, 1), "Moved.");
    case "move": return run("editor", (u) => P.moveItem(u, itemId, { toTab: int(fd, "to_tab") }), "Moved to the other tab.");
    case "delete": return run("editor", (u) => P.deleteItem(u, itemId), "Removed.");
    default: return { error: "Unknown action." };
  }
}

// ---------- Courses ----------

const courseFields = (fd: FormData) => ({
  title: str(fd, "title"), category: str(fd, "category"), offered_by: str(fd, "offered_by"),
  l: str(fd, "l"), t: str(fd, "t"), p: str(fd, "p"), credits: str(fd, "credits"),
  credit_type: (str(fd, "credit_type") || "graded") as "graded", code_pending: checked(fd, "code_pending"), replaces: str(fd, "replaces"),
});

export async function createCourseAction(_: Result, fd: FormData): R {
  let id = 0;
  const r = await run("editor", async (u) => { id = await C.createCourse(u, { code: str(fd, "code"), ...courseFields(fd) }); });
  if (r.error) return r;
  redirect(`/admin/courses/${id}`);
}

export async function saveCourseAction(_: Result, fd: FormData): R {
  return run("editor", (u) => C.saveCourse(u, int(fd, "id"), { code: str(fd, "code"), version: str(fd, "version"), details: str(fd, "details"), ...courseFields(fd) }));
}

export async function copyCourseAction(_: Result, fd: FormData): R {
  let id = 0;
  const switchIds = fd.getAll("switch").map(Number).filter(Number.isInteger);
  const r = await run("editor", async (u) => { id = await C.copyCourse(u, int(fd, "id"), str(fd, "code"), switchIds); });
  if (r.error) return r;
  redirect(`/admin/courses/${id}?copied=1`);
}

export async function courseStatusAction(_: Result, fd: FormData): R {
  const id = int(fd, "id");
  switch (str(fd, "do")) {
    case "review": return run("editor", (u) => reviewStep(u, "course", id, "review"), "Sent for review. An admin will publish it or send it back.");
    case "back": return run("admin", (u) => reviewStep(u, "course", id, "back", str(fd, "note")), "Sent back to the editors with your note.");
    case "take back": return run("editor", (u) => reviewStep(u, "course", id, "take back"), "Taken back. You can edit it again.");
    case "propose": {
      let revId = 0;
      const r = await run("editor", async (u) => { revId = await C.proposeCourseChanges(u, id); });
      if (r.error) return r;
      redirect(`/admin/courses/${revId}`);
    }
    case "publish changes": {
      let liveId = 0;
      const r = await run("admin", async (u) => { liveId = (await courseById(id))?.revises_id ?? 0; await C.setCourseStatus(u, id, "publish"); });
      if (r.error) return r;
      redirect(`/admin/courses/${liveId}?published=1`);
    }
    case "publish": return run("admin", (u) => C.setCourseStatus(u, id, "publish"), "Published.");
    case "withdraw": return run("admin", (u) => C.setCourseStatus(u, id, "withdraw"), "Marked as no longer offered.");
    case "restore": return run("admin", (u) => C.setCourseStatus(u, id, "restore"), "Offered again.");
    default: return { error: "Unknown action." };
  }
}

export async function deleteCourseAction(_: Result, fd: FormData): R {
  let liveId: number | null = null;
  const r = await run("editor", async (u) => { liveId = await C.deleteCourse(u, int(fd, "id")); });
  if (r.error) return r;
  redirect(liveId ? `/admin/courses/${liveId}?discarded=1` : "/admin/courses?deleted=1");
}

export async function prerequisiteAction(_: Result, fd: FormData): R {
  if (str(fd, "do") === "remove") return run("editor", (u) => C.removePrerequisite(u, int(fd, "prereq_id")), "Removed.");
  return run("editor", (u) => C.addPrerequisite(u, int(fd, "course_id"), { code: str(fd, "code"), note: str(fd, "note") }), "Prerequisite added.");
}

// ---------- Access and import ----------

export async function saveAccessAction(_: Result, fd: FormData): R {
  const level = str(fd, "level");
  return run("admin", (u) => saveAccess(u, { username: str(fd, "username"), level, add: str(fd, "add") === "yes" }),
    level === "viewer" ? "Now a viewer. They can only read." : "Saved.");
}

export async function resetSignInAction(_: Result, fd: FormData): R {
  return run("admin", (u) => resetSignIn(u, str(fd, "username")), "Reset. Their next sign-in links the account they use then.");
}

/** Preview runs the import and rolls it back; commit saves it when there are no errors. */
export async function importAction(kind: CsvKind, text: string, commit: boolean): Promise<ImportReport | { error: string }> {
  const user = await getUser();
  if (!user || user.level !== "admin") return { error: "Only an admin can import." };
  if (text.length > 5_000_000) return { error: "The file is too big. Split it into files under 5 MB." };
  try {
    const report = await importCsv(user, kind, text, commit);
    if (commit && report.saved) revalidatePath("/", "layout");
    return report;
  } catch (e) {
    return { error: messageOf(e) };
  }
}
