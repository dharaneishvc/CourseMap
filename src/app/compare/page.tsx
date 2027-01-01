import type { Metadata } from "next";
import Link from "next/link";
import { CompareResult } from "@/components/compare";
import { Crumbs, Title } from "@/components/ui";
import { normCode, one } from "@/lib/rules";
import { rows } from "@/server/db";
import { compare, programByCode } from "@/server/queries";
import { getEditor } from "@/server/session";

export const metadata: Metadata = { title: "Compare two years" };

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const sp = await searchParams;
  const user = await getEditor();
  const fromCode = normCode(one(sp.from));
  const toCode = normCode(one(sp.to));
  const visible = (p: Awaited<ReturnType<typeof programByCode>>) => (p && (p.status === "published" || user) ? p : undefined);
  const [from, to] = await Promise.all([fromCode ? programByCode(fromCode).then(visible) : undefined, toCode ? programByCode(toCode).then(visible) : undefined]);
  const codes = await rows<{ code: string; title: string }>(
    `select code, title from program where code is not null and ($1 or status = 'published') order by base_code, year desc`, [Boolean(user)]);

  const result = from && to && from.id !== to.id ? await compare(from.id, to.id) : null;

  return (
    <>
      <Crumbs items={[{ href: "/", label: "Programs" }, { label: "Compare" }]} />
      <Title sub="See what changed between two syllabus years, or between two programs.">Compare</Title>
      <form className="card no-print mb-6 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label><span className="label">Older</span><input className="input" name="from" list="codes" defaultValue={fromCode} placeholder="19BTECH-CSE" required /></label>
        <label><span className="label">Newer</span><input className="input" name="to" list="codes" defaultValue={toCode} placeholder="23BTECH-CSE" required /></label>
        <button className="btn btn-primary">Compare</button>
        <datalist id="codes">{codes.map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}</datalist>
      </form>

      {(fromCode && !from) || (toCode && !to) ? <p className="alert alert-bad">There is no program {fromCode && !from ? fromCode : toCode}.</p> : null}
      {from && to && from.id === to.id && <p className="alert alert-warn">Pick two different programs.</p>}

      {result && (
        <>
          <h2 className="mb-1 text-lg font-semibold">
            <Link href={`/programs/${from!.code}`}>{from!.code}</Link> → <Link href={`/programs/${to!.code}`}>{to!.code}</Link>
          </h2>
          <CompareResult result={result} from={from!.code} to={to!.code} />
        </>
      )}
    </>
  );
}
