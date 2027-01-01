import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, ListInput, Submit } from "@/components/form";
import { Empty, Field, Pager, StatusBadge, Title } from "@/components/ui";
import { groupHeading, one, pageNo } from "@/lib/rules";
import { adminPrograms } from "@/server/admin";
import { usedValues } from "@/server/queries";
import { requireEditor } from "@/server/session";
import { createProgramAction } from "../actions";

export const metadata: Metadata = { title: "Programs" };

export default async function AdminPrograms({ searchParams }: PageProps<"/admin/programs">) {
  await requireEditor();
  const sp = await searchParams;
  const q = one(sp.q), page = pageNo(sp.page);
  const status = ["draft", "review", "published"].includes(one(sp.status)) ? one(sp.status) : "";
  const [{ list, more }, types] = await Promise.all([adminPrograms(q, status, page), usedValues("program.type")]);
  const yy = String(new Date().getFullYear()).slice(2);

  return (
    <>
      <Title sub="One row is one program's syllabus for one year. Copy last year's to start the next one.">Programs</Title>
      {sp.deleted && <p className="alert alert-ok mb-4">The program was deleted.</p>}
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" className="input w-auto flex-1" defaultValue={q} placeholder="Code or title" type="search" aria-label="Search programs" />
        <select name="status" className="input w-auto" defaultValue={status} aria-label="Status">
          <option value="">Any status</option><option value="draft">Draft</option><option value="review">In review</option><option value="published">Published</option>
        </select>
        <button className="btn">Filter</button>
      </form>

      {list.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Code</th><th>Title</th><th className="hidden md:table-cell">Type</th><th className="num hidden sm:table-cell">Tabs</th><th className="num hidden sm:table-cell">Courses</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap"><Link href={`/admin/programs/${p.id}`} className="font-medium">{p.code}</Link></td>
                  <td>{p.title}</td>
                  <td className="hidden md:table-cell">{groupHeading(p.type, p.duration)}</td>
                  <td className="num hidden sm:table-cell">{p.tabs}</td>
                  <td className="num hidden sm:table-cell">{p.courses}</td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>{q || status ? "No program matches." : "No programs yet. Add the first one below."}</Empty>}
      <Pager page={page} more={more} href={(n) => `?${new URLSearchParams({ q, status, page: String(n) })}`} />

      <section id="new" className="card mt-8 scroll-mt-24">
        <h2 className="mb-1 text-lg font-semibold">New program</h2>
        <p className="hint mb-4">To start next year&apos;s syllabus from this year&apos;s, open the program and use <b>Copy to a new year</b> instead.</p>
        <ActionForm action={createProgramAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" hint={`Starts with the joining year: ${yy}BTECH-CSE. Capital letters, digits and dashes.`}>
            <input name="code" className="input uppercase" required maxLength={40} placeholder={`${yy}BTECH-CSE`} autoComplete="off" />
          </Field>
          <Field label="Title"><input name="title" className="input" required maxLength={200} placeholder="B.Tech. Computer Science and Engineering" /></Field>
          <Field label="Type" hint="Pick one, or type a new one such as Diploma.">
            <ListInput id="types" name="type" values={types} required placeholder="UG" maxLength={40} />
          </Field>
          <Field label="Duration in years" hint="4, 3, 5.5 or 0.5. Leave empty for a minor.">
            <input name="duration" className="input" type="number" step="any" min="0" max="10" inputMode="decimal" />
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="label">Start with tabs (optional)</legend>
            <div className="flex flex-wrap items-center gap-2">
              <input name="count" className="input w-20" type="number" min="0" max="20" placeholder="8" aria-label="How many" />
              <span>×</span>
              <input name="label" className="input w-48" list="tab-labels" placeholder="Semester" aria-label="Tab name" maxLength={40} />
              <datalist id="tab-labels"><option value="Semester" /><option value="Trimester" /><option value="Year" /></datalist>
            </div>
            <p className="hint">8 × Semester adds Semester 1 to Semester 8. You can add, rename and reorder tabs later.</p>
          </fieldset>
          <div className="sm:col-span-2"><Submit>Create draft</Submit></div>
        </ActionForm>
      </section>
    </>
  );
}
