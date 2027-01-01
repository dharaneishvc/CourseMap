import type { Metadata } from "next";
import { Importer } from "@/components/importer";
import { Title } from "@/components/ui";
import { csvKinds } from "@/server/csv";
import { requireAdmin } from "@/server/session";
import { importAction } from "../actions";

export const metadata: Metadata = { title: "Import / export" };

const downloads = [
  { kind: "programs", label: "Programs" },
  { kind: "courses", label: "Courses" },
  { kind: "details", label: "Course details" },
  { kind: "syllabus", label: "Syllabus rows" },
];

export default async function ImportPage() {
  await requireAdmin();
  return (
    <>
      <Title sub="For loading many programs and courses at once, e.g. from a spreadsheet.">Import / export</Title>
      <div className="space-y-6">
        <section className="card">
          <h2 className="mb-1 text-lg font-semibold">Import a CSV file</h2>
          <ul className="hint mb-4 list-disc pl-5">
            <li>Import in this order: programs, courses, course details, syllabus rows.</li>
            <li>A row with a code that exists updates it; a new code adds it. Nothing is deleted, except that syllabus rows replace the whole syllabus of the programs in the file.</li>
            <li>Published programs are not changed, and published courses keep their L-T-P, credits and marks.</li>
            <li>Check first. If any line has an error, nothing is saved.</li>
          </ul>
          <Importer action={importAction} columns={csvKinds} />
        </section>
        <section className="card">
          <h2 className="mb-1 text-lg font-semibold">Export</h2>
          <p className="hint mb-3">The same columns as the import. Edit in a spreadsheet and import again.</p>
          <div className="flex flex-wrap gap-2">
            {downloads.map((d) => <a key={d.kind} className="btn" href={`/admin/export/${d.kind}`} download>{d.label}.csv</a>)}
          </div>
        </section>
      </div>
    </>
  );
}
