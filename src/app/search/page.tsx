import type { Metadata } from "next";
import Link from "next/link";
import { Empty, StatusBadge, Title } from "@/components/ui";
import { creditLabel, one } from "@/lib/rules";
import { search } from "@/server/queries";
import { getEditor } from "@/server/session";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const q = one((await searchParams).q, 100).trim();
  const user = await getEditor();
  const r = await search(q, Boolean(user));

  return (
    <>
      <Title sub={q ? `Results for "${q}"` : "Type a course code, a program code or part of a title."}>Search</Title>
      <form className="no-print mb-6 flex gap-2">
        <label className="sr-only" htmlFor="sq">Search</label>
        <input id="sq" name="q" type="search" className="input" defaultValue={q} placeholder="CS202, Data Structures, BTECH-CSE" autoFocus enterKeyHint="search" />
        <button className="btn btn-primary">Search</button>
      </form>
      {q && !r.programs.length && !r.courses.length && <Empty>Nothing found for “{q}”. Try a shorter word or the code without the year.</Empty>}
      {r.programs.length > 0 && (
        <section className="card mb-5">
          <h2 className="mb-2 font-semibold">Programs ({r.programs.length})</h2>
          <ul className="divide-y divide-line">
            {r.programs.map((p) => (
              <li key={p.code} className="flex flex-wrap items-center gap-2 py-2">
                <Link href={`/programs/${p.code}`} className="font-medium">{p.code}</Link><span>{p.title}</span>
                {p.status !== "published" && <StatusBadge status={p.status} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {r.courses.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Courses ({r.courses.length}{r.courses.length === 100 ? "+" : ""})</h2>
          <ul className="divide-y divide-line">
            {r.courses.map((c) => (
              <li key={c.code} className="flex flex-wrap items-center gap-2 py-2">
                <Link href={`/courses/${c.code}`} className="w-24 shrink-0 font-medium">{c.code}</Link>
                <span className="min-w-0 flex-1">{c.title}</span>
                <span className="text-xs text-muted">{[c.category, creditLabel(c.credits, c.credit_type) && `${creditLabel(c.credits, c.credit_type)} credits`].filter(Boolean).join(" · ")}</span>
                {c.status !== "published" && <StatusBadge status={c.status} />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
