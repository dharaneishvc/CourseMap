import Link from "next/link";
import { Empty, Title } from "@/components/ui";
import { groupHeading, slugify } from "@/lib/rules";
import { institute } from "@/server/institute";
import { mainPage } from "@/server/queries";
import { getEditor } from "@/server/session";

export default async function Home() {
  const [list, user] = await Promise.all([mainPage(), getEditor()]);
  const groups: { heading: string; items: typeof list }[] = [];
  for (const p of list) {
    const heading = groupHeading(p.type, p.duration);
    const g = groups.find((x) => x.heading === heading);
    if (g) g.items.push(p);
    else groups.push({ heading, items: [p] });
  }

  return (
    <>
      <Title sub="Pick a program and the year you joined to see your syllabus. Every course opens its own page.">
        Programs
      </Title>
      {groups.length === 0 && (
        <Empty>
          No program is published yet.{" "}
          {user ? <Link href="/admin/programs">Add one in Admin</Link> : <>Editors can <Link href="/login">sign in</Link> to add one.</>}
        </Empty>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        {groups.map((g) => (
          <section key={g.heading} className="card" aria-labelledby={slugify(g.heading)}>
            <h2 id={slugify(g.heading)} className="mb-3 text-lg font-semibold">{g.heading}</h2>
            <ul className="divide-y divide-line">
              {g.items.map((p) => (
                <li key={p.base_code} className="py-3 first:pt-0 last:pb-0">
                  <Link href={`/programs/${p.codes[0]}`} className="font-medium text-text no-underline hover:underline">{p.title}</Link>
                  <span className="ml-2 text-xs text-muted">{p.base_code}</span>
                  <div className="mt-2 flex flex-wrap gap-1.5" aria-label={`Years of ${p.title}`}>
                    {p.codes.map((code, i) => (
                      <Link key={code} href={`/programs/${code}`} className="chip" title={`Syllabus for students who joined in ${p.years[i]}`}>
                        {p.years[i]}
                      </Link>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted">{institute.description}</p>
    </>
  );
}
