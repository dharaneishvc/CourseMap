import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, ListInput, Submit } from "@/components/form";
import { Empty, Field, Pager, StatusBadge, Title } from "@/components/ui";
import { creditLabel, one, pageNo } from "@/lib/rules";
import { adminCourses } from "@/server/admin";
import { usedValues } from "@/server/queries";
import { requireEditor } from "@/server/session";
import { createCourseAction } from "../actions";

export const metadata: Metadata = { title: "Courses" };

export default async function AdminCourses({ searchParams }: PageProps<"/admin/courses">) {
  await requireEditor();
  const sp = await searchParams;
  const q = one(sp.q);
  const status = ["draft", "review", "published", "withdrawn"].includes(one(sp.status)) ? one(sp.status) : "";
  const category = one(sp.category);
  const page = pageNo(sp.page);
  const [{ list, more }, categories, offeredBy] = await Promise.all([
    adminCourses(q, status, category, page),
    usedValues("course.category"),
    usedValues("course.offered_by"),
  ]);
  const yy = String(new Date().getFullYear()).slice(2);

  return (
    <>
      <Title sub="A course is identified by its code. The same course can be in many programs.">Courses</Title>
      {sp.deleted && <p className="alert alert-ok mb-4">The course was deleted.</p>}
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" className="input w-auto min-w-40 flex-1" defaultValue={q} placeholder="Code or title" type="search" aria-label="Search courses" />
        <select name="status" className="input w-auto" defaultValue={status} aria-label="Status">
          <option value="">Any status</option><option value="draft">Draft</option><option value="review">In review</option><option value="published">Published</option><option value="withdrawn">No longer offered</option>
        </select>
        <select name="category" className="input w-auto" defaultValue={category} aria-label="Category">
          <option value="">Any category</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className="btn">Filter</button>
      </form>

      {list.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Code</th><th>Title</th><th className="hidden md:table-cell">Category</th><th className="num hidden sm:table-cell">Credits</th><th className="num hidden sm:table-cell" title="Programs that list it">In programs</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap">
                    <Link href={`/admin/courses/${c.id}`} className="font-medium">{c.code}</Link>
                    {c.code_pending && <span className="badge ml-1 border-warn text-warn" title="Code not final yet">Code pending</span>}
                  </td>
                  <td>{c.title}</td>
                  <td className="hidden md:table-cell">{c.category ?? "-"}</td>
                  <td className="num hidden sm:table-cell">{creditLabel(c.credits, c.credit_type)}</td>
                  <td className="num hidden sm:table-cell">{c.used}</td>
                  <td><StatusBadge status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>{q || status || category ? "No course matches." : "No courses yet. Add the first one below."}</Empty>}
      <Pager page={page} more={more} href={(n) => `?${new URLSearchParams({ q, status, category, page: String(n) })}`} />

      <section id="new" className="card mt-8 scroll-mt-24">
        <h2 className="mb-1 text-lg font-semibold">New course</h2>
        <p className="hint mb-4">Add the syllabus details (units, outcomes, marks, books) after creating it. To revise a course, open it and use <b>Copy as new version</b>.</p>
        <ActionForm action={createCourseAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Code" hint={`Starts with the year: ${yy}CSE201.`}>
            <input name="code" className="input uppercase" required maxLength={40} placeholder={`${yy}CSE201`} autoComplete="off" />
          </Field>
          <Field label="Title" className="sm:col-span-1 lg:col-span-3"><input name="title" className="input" required maxLength={200} placeholder="Data Structures" /></Field>
          <Field label="Category" hint="Core, HASS, STEM, Elective…"><ListInput id="cats" name="category" values={categories} maxLength={40} /></Field>
          <Field label="Offered by" hint="Department or center, optional."><ListInput id="by" name="offered_by" values={offeredBy} /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="L"><input name="l" className="input" type="number" min="0" max="60" defaultValue="0" required /></Field>
            <Field label="T"><input name="t" className="input" type="number" min="0" max="60" defaultValue="0" required /></Field>
            <Field label="P"><input name="p" className="input" type="number" min="0" max="60" defaultValue="0" required /></Field>
          </div>
          <Field label="Credits"><input name="credits" className="input" type="number" min="0" max="99" step="any" inputMode="decimal" /></Field>
          <Field label="Credit type">
            <select name="credit_type" className="input" defaultValue="graded">
              <option value="graded">Graded</option><option value="pass_fail">Pass / fail</option><option value="non_credit">Non-credit</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="code_pending" /> Code not final yet</label>
          <Field label="Replaces (optional)" hint="Code of the older course this one replaces." className="lg:col-span-2">
            <input name="replaces" className="input uppercase" maxLength={40} autoComplete="off" />
          </Field>
          <div className="sm:col-span-2 lg:col-span-4"><Submit>Create draft</Submit></div>
        </ActionForm>
      </section>
    </>
  );
}
