import type { Metadata } from "next";
import { page } from "@/server/institute";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { cache } from "react";
import { JoinedSelect, PdfLink } from "@/components/client-bits";
import { Syllabus } from "@/components/syllabus";
import { Crumbs, Empty, Md, StatusBadge, Title, fmtDate } from "@/components/ui";
import { groupHeading, normCode, one } from "@/lib/rules";
import { groupTabs, otherYears, programByCode, programForBase, renamedTo, syllabus, type ProgramRow } from "@/server/queries";
import { getEditor } from "@/server/session";

const views = ["syllabus", "overview", "outcomes", "years"] as const;
type View = (typeof views)[number];
const viewLabel: Record<View, string> = { syllabus: "Syllabus", overview: "Overview", outcomes: "Outcomes", years: "Other years" };

const load = cache(async (param: string) => {
  const code = normCode(param);
  const user = await getEditor();
  const p = await programByCode(code);
  return { code, p: p && (p.status === "published" || user) ? p : undefined, user };
});

export async function generateMetadata({ params }: PageProps<"/programs/[code]">): Promise<Metadata> {
  const { p } = await load(decodeURIComponent((await params).code));
  return p ? page(`${p.title} (${p.year})`, `Syllabus of ${p.title}, ${p.code}`) : { title: "Program" };
}

export default async function ProgramPage({ params, searchParams }: PageProps<"/programs/[code]">) {
  const sp = await searchParams;
  const param = decodeURIComponent((await params).code);
  const { code, p, user } = await load(param);
  const joined = /^\d{4}$/.test(one(sp.joined)) ? Number(sp.joined) : undefined;
  const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();

  if (!p) {
    // Looked up as a full code first, then as a base code (BTECH-CSE): the newest year, or the one for ?joined=.
    const target = await programForBase(code, joined);
    if (target) redirect(`/programs/${target}${joined ? `?joined=${joined}` : ""}`);
    const renamed = await renamedTo("program", code, Boolean(user));
    if (renamed) redirect(`/programs/${renamed}${qs ? `?${qs}` : ""}`);
    notFound();
  }
  if (param !== p.code) permanentRedirect(`/programs/${p.code}${qs ? `?${qs}` : ""}`);
  if (joined && p.status === "published") {
    const target = await programForBase(p.base_code, joined);
    if (target && target !== p.code) redirect(`/programs/${target}?joined=${joined}`);
  }

  const view: View = views.includes(sp.view as View) ? (sp.view as View) : "syllabus";
  const [list, years] = await Promise.all([syllabus(p.id), otherYears(p.base_code, Boolean(user))]);
  const tabs = groupTabs(list);
  const published = years.filter((y) => y.status === "published");
  const older = published.find((y) => y.year < p.year);

  return (
    <>
      <Crumbs items={[{ href: "/", label: "Programs" }, { label: groupHeading(p.type, p.duration) }, { label: p.code }]} />
      {p.status !== "published" && (
        <p className="alert alert-warn mb-4">
          {p.status === "review" ? "Waiting for review" : "Draft"}: only editors see this page.{" "}
          {p.review_note && <>Note from admin: <b>{p.review_note}</b></>}
        </p>
      )}
      <Title
        sub={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{p.code}</span>
            <span>{groupHeading(p.type, p.duration)}</span>
            <span>For students who joined in {p.year}</span>
            {user && <StatusBadge status={p.status} />}
          </span>
        }
        actions={
          <>
            {user && <Link href={`/admin/programs/${p.id}`} className="btn btn-sm">Edit</Link>}
            {older && <Link href={`/compare?from=${older.code}&to=${p.code}`} className="btn btn-sm">Compare with {older.year}</Link>}
            <PdfLink href={`/programs/${p.code}/curriculum`}>Curriculum PDF</PdfLink>
            <PdfLink href={`/programs/${p.code}/full-syllabus`}>Full syllabus PDF</PdfLink>
          </>
        }
      >
        {p.title}
      </Title>

      {published.length > 1 && p.status === "published" && (
        <div className="no-print mb-4"><JoinedSelect base={p.base_code} years={published.map((y) => y.year)} current={joined ?? p.year} /></div>
      )}

      <nav aria-label="Program sections" className="no-print mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
        {views.map((v) => (
          <Link
            key={v}
            href={v === "syllabus" ? `/programs/${p.code}` : `/programs/${p.code}?view=${v}`}
            aria-current={v === view ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap no-underline ${v === view ? "border-brand font-semibold text-text" : "border-transparent text-muted hover:text-text"}`}
          >
            {viewLabel[v]}
          </Link>
        ))}
      </nav>

      {view === "syllabus" && <Syllabus tabs={tabs} initial={one(sp.tab)} showDrafts={Boolean(user)} />}
      {view === "overview" && <Overview p={p} />}
      {view === "outcomes" && <Outcomes p={p} />}
      {view === "years" && (
        <section className="card">
          <ul className="divide-y divide-line">
            {years.map((y) => (
              <li key={y.code} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <Link href={`/programs/${y.code}`} aria-current={y.code === p.code ? "page" : undefined} className={y.code === p.code ? "font-semibold" : ""}>{y.code}</Link>
                  <span className="ml-2 text-sm text-muted">{y.title !== p.title ? y.title : `Joined in ${y.year}`}</span>
                  {y.status !== "published" && <span className="ml-2"><StatusBadge status={y.status} /></span>}
                </span>
                {y.code !== p.code && (
                  <Link className="btn btn-sm" href={y.year < p.year ? `/compare?from=${y.code}&to=${p.code}` : `/compare?from=${p.code}&to=${y.code}`}>Compare</Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Overview({ p }: { p: ProgramRow }) {
  return (
    <section className="card space-y-4">
      {p.overview ? <Md>{p.overview}</Md> : <Empty>No overview yet.</Empty>}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted">Program code</dt><dd>{p.code}</dd>
        <dt className="text-muted">Type</dt><dd>{groupHeading(p.type, p.duration)}</dd>
        {p.approval_note && <><dt className="text-muted">Approved by</dt><dd>{p.approval_note}</dd></>}
        {p.published_at && <><dt className="text-muted">Published</dt><dd>{fmtDate(p.published_at)}</dd></>}
      </dl>
    </section>
  );
}

function Outcomes({ p }: { p: ProgramRow }) {
  const lists = [
    { key: "peo", title: "Program educational objectives (PEO)" },
    { key: "po", title: "Program outcomes (PO)" },
    { key: "pso", title: "Program specific outcomes (PSO)" },
  ] as const;
  const any = lists.some((l) => p.outcomes?.[l.key]?.length);
  if (!any) return <Empty>No outcomes listed yet.</Empty>;
  return (
    <div className="space-y-4">
      {lists.map((l) => p.outcomes?.[l.key]?.length ? (
        <section key={l.key} className="card">
          <h2 className="mb-3 font-semibold">{l.title}</h2>
          <ul className="space-y-2">
            {p.outcomes[l.key].map((o, i) => (
              <li key={i} className="flex gap-3"><b className="w-14 shrink-0">{o.code}</b><span>{o.text}</span></li>
            ))}
          </ul>
        </section>
      ) : null)}
    </div>
  );
}
