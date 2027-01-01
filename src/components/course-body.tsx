import Link from "next/link";
import type { ReactNode } from "react";
import { Md } from "@/components/ui";
import { creditLabel, fmtNum, ltp, marksRatio, marksTotal } from "@/lib/rules";
import type { CourseRow, prerequisites } from "@/server/queries";

type Prereq = Awaited<ReturnType<typeof prerequisites>>[number];

const creditTypeText = { graded: "Graded", pass_fail: "Pass / fail", non_credit: "Non-credit" } as const;

/**
 * A course's facts and sections. Used by the course page and, once per course, by the full syllabus PDF.
 * `idPrefix` keeps section ids unique when many courses share one page; `level` is the heading level of a section.
 */
export function CourseBody({ c, pre, showDrafts, idPrefix = "", level = 2, children }: {
  c: CourseRow; pre: Prereq[]; showDrafts: boolean; idPrefix?: string; level?: 2 | 3; children?: ReactNode;
}) {
  const d = c.details ?? {};
  const pos = [...new Set(Object.values(d.copo ?? {}).flatMap((r) => Object.keys(r)))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const internal = (d.marks ?? []).filter((m) => m.side === "internal");
  const external = (d.marks ?? []).filter((m) => m.side === "external");
  const id = (s: string) => `${idPrefix}${s}`;
  const Sub = level === 2 ? "h3" : "h4";

  return (
    <>
      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Fact label="L-T-P" value={ltp(c.l, c.t, c.p)} hint="Lecture, tutorial and practical hours a week" />
        <Fact label="Credits" value={creditLabel(c.credits, c.credit_type) || "-"} />
        <Fact label="Assessment" value={creditTypeText[c.credit_type]} />
        <Fact label="Internal : external" value={marksRatio(d.marks) || "-"} />
      </dl>

      <div className="space-y-5">
        {pre.length > 0 && (
          <Section level={level} id={id("prerequisites")} title="Prerequisites">
            <ul className="list-disc space-y-1 pl-5">
              {pre.map((x) => (
                <li key={x.id}>
                  {x.code ? <><Link href={`/courses/${x.code}`}>{x.code}</Link> {x.title}{x.note && <span className="text-muted"> ({x.note})</span>}</> : x.note}
                  {x.status === "withdrawn" && <span className="badge ml-2 border-bad text-bad">No longer offered</span>}
                  {showDrafts && !x.code && <span className="badge ml-2 border-warn text-warn">No course linked</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {d.objectives?.length ? (
          <Section level={level} id={id("objectives")} title="Objectives">
            <ol className="list-decimal space-y-1 pl-5">{d.objectives.map((o, i) => <li key={i}>{o}</li>)}</ol>
          </Section>
        ) : null}

        {d.units?.length ? (
          <Section level={level} id={id("units")} title="Units">
            <div className="space-y-4">
              {d.units.map((u, i) => (
                <article key={i}>
                  <Sub className="font-semibold">
                    Unit {u.no}{u.title ? `: ${u.title}` : ""}
                    {u.hours ? <span className="ml-2 text-sm font-normal text-muted">{fmtNum(u.hours)} hours</span> : null}
                  </Sub>
                  <Md className="mt-1 text-[0.95rem]">{u.content}</Md>
                </article>
              ))}
            </div>
          </Section>
        ) : null}

        {d.outcomes?.length ? (
          <Section level={level} id={id("outcomes")} title="Course outcomes">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th className="w-16">Code</th><th>After this course a student can</th><th className="hidden sm:table-cell">Level</th></tr></thead>
                <tbody>
                  {d.outcomes.map((o, i) => (
                    <tr key={i}><td className="font-medium">{o.code}</td><td>{o.text}{o.level && <span className="block text-xs text-muted sm:hidden">{o.level}</span>}</td><td className="hidden sm:table-cell">{o.level}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pos.length > 0 && (
              <>
                <Sub className="mt-5 mb-2 font-semibold">How the outcomes map to program outcomes</Sub>
                <p className="mb-2 text-xs text-muted">3 strong, 2 medium, 1 weak.</p>
                <div className="table-wrap" tabIndex={0}>
                  <table className="table text-center">
                    <thead><tr><th>CO</th>{pos.map((po) => <th key={po} className="text-center">{po}</th>)}</tr></thead>
                    <tbody>
                      {d.outcomes.map((o) => (
                        <tr key={o.code}><td className="text-left font-medium">{o.code}</td>{pos.map((po) => <td key={po}>{d.copo?.[o.code]?.[po] || ""}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Section>
        ) : null}

        {d.marks?.length ? (
          <Section level={level} id={id("marks")} title="Marks">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Assessment</th><th>Type</th><th className="num">Marks</th></tr></thead>
                <tbody>
                  {[...internal, ...external].map((m, i) => (
                    <tr key={i}><td>{m.name}{m.note && <span className="block text-xs text-muted">{m.note}</span>}</td><td className="capitalize">{m.side}</td><td className="num">{fmtNum(m.weight)}</td></tr>
                  ))}
                </tbody>
                <tfoot><tr className="font-medium"><td className="px-3 py-2" colSpan={2}>Total ({marksRatio(d.marks)})</td><td className="num px-3 py-2">{fmtNum(marksTotal(d.marks))}</td></tr></tfoot>
              </table>
            </div>
          </Section>
        ) : null}

        {d.textbooks?.length || d.references?.length ? (
          <Section level={level} id={id("books")} title="Books">
            {d.textbooks?.length ? <><Sub className="mb-1 font-semibold">Textbooks</Sub><ol className="mb-4 list-decimal space-y-1 pl-5">{d.textbooks.map((b, i) => <li key={i}>{b}</li>)}</ol></> : null}
            {d.references?.length ? <><Sub className="mb-1 font-semibold">References</Sub><ol className="list-decimal space-y-1 pl-5">{d.references.map((b, i) => <li key={i}>{b}</li>)}</ol></> : null}
          </Section>
        ) : null}

        {(d.extra ?? []).map((e, i) => (
          <Section key={i} level={level} id={id(`extra-${i}`)} title={e.title}><Md>{e.content}</Md></Section>
        ))}

        {children}
      </div>
    </>
  );
}

/** The section links at the top of a course page. */
export function courseSections(c: CourseRow, pre: Prereq[]) {
  const d = c.details ?? {};
  return [
    pre.length && ["prerequisites", "Prerequisites"],
    d.objectives?.length && ["objectives", "Objectives"],
    d.units?.length && ["units", "Units"],
    d.outcomes?.length && ["outcomes", "Course outcomes"],
    d.marks?.length && ["marks", "Marks"],
    (d.textbooks?.length || d.references?.length) && ["books", "Books"],
    ...(d.extra ?? []).map((e, i) => [`extra-${i}`, e.title]),
  ].filter(Boolean) as [string, string][];
}

function Fact({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-3 sm:p-4" title={hint}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function Section({ id, title, level = 2, children }: { id: string; title: string; level?: 2 | 3; children: ReactNode }) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <section id={id} className="card scroll-mt-24" aria-labelledby={`${id}-h`}>
      <H id={`${id}-h`} className="mb-3 text-lg font-semibold">{title}</H>
      {children}
    </section>
  );
}
