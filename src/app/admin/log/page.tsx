import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Pager, Title, fmtTime } from "@/components/ui";
import { one, pageNo } from "@/lib/rules";
import { listLog } from "@/server/admin";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Change log" };

export default async function LogPage({ searchParams }: PageProps<"/admin/log">) {
  await requireAdmin();
  const sp = await searchParams;
  const entity = ["program", "course", "access", "import"].includes(one(sp.entity)) ? one(sp.entity) : "";
  const username = one(sp.username);
  const q = one(sp.q);
  const page = pageNo(sp.page);
  const { list, more } = await listLog({ entity, username, q, page });
  const href = (n: number) => `?${new URLSearchParams({ entity, username, q, page: String(n) })}`;

  return (
    <>
      <Title sub="Every change to programs, courses and access. Kept for good.">Change log</Title>
      <form className="mb-4 flex flex-wrap gap-2">
        <select name="entity" className="input w-auto" defaultValue={entity} aria-label="What changed">
          <option value="">Everything</option><option value="program">Programs</option><option value="course">Courses</option><option value="access">Access</option><option value="import">Imports</option>
        </select>
        <input name="q" className="input w-auto min-w-32 flex-1" defaultValue={q} placeholder="Program or course code" type="search" aria-label="Code" />
        <input name="username" className="input w-auto min-w-32 flex-1" defaultValue={username} placeholder="Who (email)" type="search" aria-label="Who" />
        <button className="btn">Filter</button>
      </form>
      {list.length ? (
        <ul className="space-y-2">
          {list.map((l) => (
            <li key={l.id} className="card p-3">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm text-muted">{fmtTime(l.at)}</span>
                  <span className="font-medium">{l.action}</span>
                  <span>
                    {l.entity}{" "}
                    {l.code && l.entity === "program" && <Link href={`/admin/programs/${l.entity_id}`}>{l.code}</Link>}
                    {l.code && l.entity === "course" && <Link href={`/admin/courses/${l.entity_id}`}>{l.code}</Link>}
                    {!l.code && l.entity !== "access" && l.action !== "import" && <span className="text-muted">{l.deleted_code ?? `#${l.entity_id}`} (deleted)</span>}
                  </span>
                  <span className="ml-auto text-sm break-all text-muted">{l.username}</span>
                </summary>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <Json title="Before" value={l.before} />
                  <Json title="After" value={l.after} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : <Empty>No changes match.</Empty>}
      <Pager page={page} more={more} href={href} />
    </>
  );
}

function Json({ title, value }: { title: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm font-medium">{title}</h3>
      {value === null || value === undefined
        ? <p className="text-sm text-muted">-</p>
        : <pre className="max-h-96 overflow-auto rounded bg-soft p-2 text-xs whitespace-pre-wrap break-words">{JSON.stringify(value, null, 2)}</pre>}
    </div>
  );
}
