import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { SavePdf } from "@/components/client-bits";
import { CourseBody } from "@/components/course-body";
import { fmtDate } from "@/components/ui";
import { addRows, creditLabel, draftLabel, fmtNum, groupHeading, ltp, marksRatio, normCode } from "@/lib/rules";
import { institute } from "@/server/institute";
import { groupTabs, programByCode, programCourses, prerequisitesOf, syllabus, type Tab } from "@/server/queries";
import { getEditor } from "@/server/session";

// The browser turns these pages into a PDF ("Save as PDF" in its print window), so no PDF is made on the server.
const docs = { curriculum: "Curriculum", "full-syllabus": "Full syllabus" } as const;
type Doc = keyof typeof docs;

const load = cache(async (param: string, doc: string) => {
  if (!Object.hasOwn(docs, doc)) return {};
  const user = await getEditor();
  const p = await programByCode(normCode(param));
  return { p: p && (p.status === "published" || user) ? p : undefined, user, doc: doc as Doc };
});

export async function generateMetadata({ params }: PageProps<"/programs/[code]/[doc]">): Promise<Metadata> {
  const { code, doc } = await params;
  const { p, doc: d } = await load(decodeURIComponent(code), doc);
  // The title becomes the PDF's file name.
  return p && d ? { title: { absolute: `${p.code} ${docs[d]}` }, robots: { index: false } } : { title: "Program" };
}

export default async function ProgramDoc({ params }: PageProps<"/programs/[code]/[doc]">) {
  const { code, doc } = await params;
  const param = decodeURIComponent(code);
  const { p, user, doc: d } = await load(param, doc);
  if (!p || !d) notFound();
  if (param !== p.code) permanentRedirect(`/programs/${p.code}/${d}`);

  const showDrafts = Boolean(user);
  const full = d === "full-syllabus";
  const [list, courses] = await Promise.all([syllabus(p.id), full ? programCourses(p.id, showDrafts) : []]);
  const tabs = groupTabs(list);
  const pre = courses.length ? await prerequisitesOf(courses.map((c) => c.id), showDrafts) : undefined;
  const total = addRows(tabs.filter((t) => t.showTotal).flatMap((t) => t.items));

  return (
    <div>
      <div className="no-print mb-6 flex flex-wrap items-center gap-2">
        <Link href={`/programs/${p.code}`} className="btn btn-sm">← Back to program</Link>
        <SavePdf />
        <span className="text-sm text-muted">In the print window, choose &quot;Save as PDF&quot;.</span>
      </div>

      <div className="mb-6 flex items-center gap-3 border-b border-line pb-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- the logo is the institute's own file, any size */}
        <img src="/logo" alt="" width={48} height={48} className="size-12 shrink-0 rounded" />
        <div className="min-w-0">
          <p className="text-sm text-muted">{institute.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight break-words">{p.title}</h1>
          <p className="text-sm text-muted">
            {p.code} · {groupHeading(p.type, p.duration)} · For students who joined in {p.year} · {docs[d]} as on {fmtDate(new Date())}
          </p>
        </div>
      </div>
      {p.status !== "published" && <p className="alert alert-warn mb-4">{p.status === "review" ? "Waiting for review" : "Draft"}: not published yet.</p>}

      <h2 className="mb-4 text-xl font-semibold">Curriculum</h2>
      {tabs.length ? tabs.map((t) => (
        <section key={t.id} className="mb-6">
          <h3 className="mb-2 text-lg font-semibold">{t.title}</h3>
          {t.note && <p className="mb-3 text-sm whitespace-pre-line text-muted">{t.note}</p>}
          <CurriculumTable tab={t} tabs={tabs} showDrafts={showDrafts} />
        </section>
      )) : <p className="text-muted">The syllabus has no tabs yet.</p>}
      {total.hasCredits && <p className="mt-2 text-right font-medium">Total credits: {fmtNum(total.credits)}</p>}

      {courses.map((c) => (
        <article key={c.id} className="page-break mt-10">
          <h2 className="text-xl font-semibold break-words">{c.code} {c.title}</h2>
          <p className="mb-4 text-sm text-muted">
            {[c.category, c.offered_by && `Offered by ${c.offered_by}`].filter(Boolean).join(" · ")}
            {c.status === "withdrawn" && <span className="badge ml-2 border-bad text-bad">No longer offered</span>}
            {draftLabel(c.status) && <span className="badge ml-2 border-warn text-warn">{draftLabel(c.status)}</span>}
            {c.code_pending && <span className="badge ml-2">Code pending</span>}
          </p>
          <CourseBody c={c} pre={pre?.get(c.id) ?? []} showDrafts={showDrafts} idPrefix={`${c.code}-`} level={3} />
        </article>
      ))}
    </div>
  );
}

/** Every column shown, whatever the screen size, because this page is for paper. */
function CurriculumTable({ tab, tabs, showDrafts }: { tab: Tab; tabs: Tab[]; showDrafts: boolean }) {
  if (!tab.items.length) return <p className="text-sm text-muted">No courses in this tab yet.</p>;
  const sum = addRows(tab.items);
  return (
    <div className="table-wrap">
      <table className="table min-w-[36rem] table-fixed">
        <thead>
          <tr>
            <th scope="col" className="w-[15%]">Code</th>
            <th scope="col">Course</th>
            <th scope="col" className="w-[14%]">Category</th>
            <th scope="col" className="num w-[11%]">L-T-P</th>
            <th scope="col" className="num w-[11%]">Credits</th>
            <th scope="col" className="num w-[11%]">Marks</th>
          </tr>
        </thead>
        <tbody>
          {tab.items.map((r) => {
            const opens = r.opens_tab_id ? tabs.find((x) => x.id === r.opens_tab_id) : undefined;
            return (
              <tr key={r.item_id}>
                <td className="whitespace-nowrap">{r.code ? <Link href={`/courses/${r.code}`}>{r.code}</Link> : "-"}</td>
                <td className="break-words">
                  {r.code ? r.title : <span className="italic">{r.title}{opens && ` (choose from ${opens.title})`}</span>}
                  {r.course_status === "withdrawn" && <span className="badge ml-1 border-bad text-bad">No longer offered</span>}
                  {showDrafts && draftLabel(r.course_status) && <span className="badge ml-1 border-warn text-warn">{draftLabel(r.course_status)}</span>}
                  {r.code_pending && <span className="badge ml-1">Code pending</span>}
                </td>
                <td className="break-words">{r.category}</td>
                <td className="num">{ltp(r.l, r.t, r.p)}</td>
                <td className="num">{creditLabel(r.credits, r.credit_type)}</td>
                <td className="num">{marksRatio(r.marks)}</td>
              </tr>
            );
          })}
        </tbody>
        {tab.showTotal && (
          <tfoot>
            <tr className="font-medium">
              <td colSpan={3} className="px-3 py-2">Total</td>
              <td className="num px-3 py-2">{ltp(sum.l, sum.t, sum.p)}</td>
              <td className="num px-3 py-2">{sum.hasCredits ? fmtNum(sum.credits) : ""}</td>
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
