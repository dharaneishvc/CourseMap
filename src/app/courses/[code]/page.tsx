import type { Metadata } from "next";
import { page } from "@/server/institute";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { cache } from "react";
import { PrintButton } from "@/components/client-bits";
import { CourseBody, Section, courseSections } from "@/components/course-body";
import { Crumbs, StatusBadge, Title } from "@/components/ui";
import { coursePublic, draftLabel, normCode, slugify } from "@/lib/rules";
import { courseByCode, courseForBase, courseHistory, offeredIn, prerequisites, renamedTo } from "@/server/queries";
import { getEditor } from "@/server/session";

const load = cache(async (param: string) => {
  const user = await getEditor();
  const c = await courseByCode(normCode(param));
  return { c: c && (coursePublic(c.status) || user) ? c : undefined, user };
});

export async function generateMetadata({ params }: PageProps<"/courses/[code]">): Promise<Metadata> {
  const { c } = await load(decodeURIComponent((await params).code));
  return c ? page(`${c.code} ${c.title}`, `Course details of ${c.code} ${c.title}`) : { title: "Course" };
}

export default async function CoursePage({ params }: PageProps<"/courses/[code]">) {
  const param = decodeURIComponent((await params).code);
  const { c, user } = await load(param);
  if (!c) {
    const target = (await courseForBase(normCode(param))) ?? (await renamedTo("course", normCode(param), Boolean(user)));
    if (target) redirect(`/courses/${target}`);
    notFound();
  }
  if (param !== c.code) permanentRedirect(`/courses/${c.code}`);

  const [pre, offered, history] = await Promise.all([prerequisites(c.id, Boolean(user)), offeredIn(c.id, Boolean(user)), courseHistory(c, Boolean(user))]);
  const sections = [...courseSections(c, pre), ["offered", "Offered in"]];

  return (
    <>
      <Crumbs items={[{ href: "/", label: "Programs" }, { href: `/search?q=${encodeURIComponent(c.base_code)}`, label: "Courses" }, { label: c.code }]} />
      {!coursePublic(c.status) && <p className="alert alert-warn mb-4">{draftLabel(c.status)}: only editors see this page.</p>}
      {c.status === "withdrawn" && <p className="alert alert-bad mb-4">This course is no longer offered. It is kept because older syllabuses list it.</p>}
      <Title
        sub={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{c.code}</span>
            {c.category && <span>{c.category}</span>}
            {c.offered_by && <span>Offered by {c.offered_by}</span>}
            {c.code_pending && <span className="badge">Code pending</span>}
            {user && <StatusBadge status={c.status} />}
          </span>
        }
        actions={<>{user && <Link href={`/admin/courses/${c.id}`} className="btn btn-sm">Edit</Link>}<PrintButton /></>}
      >
        {c.title}
      </Title>

      {sections.length > 2 && (
        <nav aria-label="On this page" className="no-print -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="chip">{label}</a>)}
        </nav>
      )}

      <CourseBody c={c} pre={pre} showDrafts={Boolean(user)}>
        <Section id="offered" title="Offered in">
          {offered.length ? (
            <ul className="divide-y divide-line">
              {offered.map((o, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-2 py-2">
                  <Link href={`/programs/${o.code}?tab=${slugify(o.tab)}`}>{o.code}</Link>
                  <span>{o.title}</span>
                  <span className="text-sm text-muted">· {o.tab}</span>
                  {o.status !== "published" && <StatusBadge status={o.status} />}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Not in any published syllabus yet.</p>}
          {(history.older || history.newer.length > 0) && (
            <div className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
              {history.older && <p>Replaces <Link href={`/courses/${history.older.code}`}>{history.older.code}</Link> {history.older.title}</p>}
              {history.newer.map((n) => (
                <p key={n.code}>Replaced by <Link href={`/courses/${n.code}`}>{n.code}</Link> {n.title} {!coursePublic(n.status) && <StatusBadge status={n.status} />}</p>
              ))}
            </div>
          )}
        </Section>
      </CourseBody>
    </>
  );
}
