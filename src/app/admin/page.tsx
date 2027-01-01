import Link from "next/link";
import { Empty, StatusBadge, Title, fmtDate } from "@/components/ui";
import { fmtNum } from "@/lib/rules";
import { dashboard } from "@/server/admin";
import { requireEditor } from "@/server/session";

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const user = await requireEditor();
  const sp = await searchParams;
  const d = await dashboard();
  const programs = d.programs.map((p) => ({ ...p, href: `/admin/programs/${p.id}` }));
  const courses = d.courses.map((c) => ({ ...c, href: `/admin/courses/${c.id}` }));
  const review = [...programs, ...courses].filter((x) => x.status === "review");
  const drafts = programs.filter((p) => p.status === "draft");
  const draftCourses = courses.filter((c) => c.status === "draft");
  const warnings = d.pending.length + d.notes.length + d.badMarks.length;

  return (
    <>
      <Title
        sub={`Signed in as ${user.username} (${user.level}).`}
        actions={<><Link href="/admin/programs#new" className="btn btn-primary">New program</Link><Link href="/admin/courses#new" className="btn">New course</Link></>}
      >
        Dashboard
      </Title>
      {sp.denied && <p className="alert alert-bad mb-4">That page is for admins only.</p>}

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label="Waiting for review" value={review.length} href="#review" />
        <Stat label="Draft programs" value={drafts.length} href="#drafts" />
        <Stat label="Warnings" value={warnings} href="#warnings" />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section id="review" className="card">
          <h2 className="mb-3 font-semibold">Waiting for review</h2>
          {review.length ? <ItemList list={review} /> : <Empty>Nothing waiting.</Empty>}
          {review.length > 0 && user.level !== "admin" && <p className="hint mt-2">An admin will publish these or send them back.</p>}
        </section>
        <section id="drafts" className="card">
          <h2 className="mb-3 font-semibold">Draft programs</h2>
          {drafts.length ? <ItemList list={drafts} /> : <Empty>No drafts.</Empty>}
        </section>
        <section className="card">
          <h2 className="mb-3 font-semibold">Draft courses ({draftCourses.length}{d.courses.length === 100 ? "+" : ""})</h2>
          {draftCourses.length ? <ItemList list={draftCourses} /> : <Empty>No draft courses.</Empty>}
        </section>
        <section id="warnings" className="card">
          <h2 className="mb-3 font-semibold">Warnings</h2>
          {warnings === 0 && <Empty>All good.</Empty>}
          <ul className="space-y-2 text-sm">
            {d.badMarks.map((c) => (
              <li key={`m${c.id}`}><Link href={`/admin/courses/${c.id}#marks`}>{c.code}</Link>: marks add up to {fmtNum(c.total)}, not 100.</li>
            ))}
            {d.pending.map((c) => (
              <li key={`p${c.id}`}><Link href={`/admin/courses/${c.id}`}>{c.code}</Link> {c.title}: temporary code.</li>
            ))}
            {d.notes.map((c, i) => (
              <li key={`n${i}`}><Link href={`/admin/courses/${c.id}#prerequisites`}>{c.code}</Link>: prerequisite “{c.note}” has no course linked.</li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <a href={href} className="card block p-3 text-text no-underline hover:bg-soft sm:p-4">
      <span className="block text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted sm:text-sm">{label}</span>
    </a>
  );
}

function ItemList({ list }: { list: { href: string; code: string; title: string; status: string; review_note: string | null; updated_at: Date }[] }) {
  return (
    <ul className="divide-y divide-line text-sm">
      {list.map((p) => (
        <li key={p.href} className="py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={p.href} className="font-medium">{p.code}</Link>
            <span className="flex-1">{p.title}</span>
            <StatusBadge status={p.status} />
          </div>
          {p.review_note && <p className="mt-1 text-xs text-warn">Sent back: {p.review_note}</p>}
          <p className="text-xs text-muted">Changed {fmtDate(p.updated_at)}</p>
        </li>
      ))}
    </ul>
  );
}
