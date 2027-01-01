import Link from "next/link";
import { Empty } from "@/components/ui";
import { creditLabel, ltp, marksRatio, type Mark } from "@/lib/rules";
import type { compare } from "@/server/queries";

const order = ["changed", "added", "removed", "moved", "same"] as const;
const heading = { changed: "Changed", added: "Added", removed: "Removed", moved: "Moved to another tab", same: "Same" };

/** The courses of two syllabuses side by side: on the compare page and for proposed changes. */
export function CompareResult({ result, from, to }: { result: Awaited<ReturnType<typeof compare>>; from: string; to: string }) {
  return (
    <>
      <p className="mb-4 flex flex-wrap gap-2 text-sm">
        {order.map((w) => <a key={w} href={`#${w}`} className="chip">{heading[w]}: {result.list.filter((r) => r.what === w).length}</a>)}
      </p>
      {result.list.length === 0 && <Empty>Neither syllabus has courses yet.</Empty>}
      <div className="space-y-5">
        {order.map((w) => {
          const list = result.list.filter((r) => r.what === w);
          if (!list.length) return null;
          const body = (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{from}</th><th>{to}</th></tr></thead>
                <tbody>
                  {list.map((r, i) => (
                    <tr key={i}>
                      <td className="w-1/2"><Cell c={r.old_id ? result.courses.get(r.old_id) : undefined} tabs={r.old_tabs} /></td>
                      <td className="w-1/2"><Cell c={r.new_id ? result.courses.get(r.new_id) : undefined} tabs={r.new_tabs} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          return (
            <section key={w} id={w} className="card scroll-mt-24">
              {w === "same" ? (
                <details><summary className="cursor-pointer font-semibold">{heading[w]} ({list.length})</summary><div className="mt-3">{body}</div></details>
              ) : (<><h3 className="mb-3 font-semibold">{heading[w]} ({list.length})</h3>{body}</>)}
            </section>
          );
        })}
      </div>
    </>
  );
}

type C = { code: string; title: string; l: number; t: number; p: number; credits: number | null; credit_type: "graded" | "pass_fail" | "non_credit"; marks?: Mark[] | null };

function Cell({ c, tabs }: { c?: C; tabs: string[] | null }) {
  if (!c) return <span className="text-muted">-</span>;
  return (
    <div>
      <Link href={`/courses/${c.code}`}>{c.code}</Link> {c.title}
      <div className="text-xs text-muted">
        {[tabs?.join(", "), ltp(c.l, c.t, c.p), creditLabel(c.credits, c.credit_type) && `${creditLabel(c.credits, c.credit_type)} credits`, marksRatio(c.marks)].filter(Boolean).join(" · ")}
      </div>
    </div>
  );
}
