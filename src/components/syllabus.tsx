"use client";

import Link from "next/link";
import { useEffect, useState, type KeyboardEvent } from "react";
import type { Tab } from "@/server/queries";
import { addRows, creditLabel, draftLabel, fmtNum, ltp, marksRatio, slugify } from "@/lib/rules";

/** All tabs come with the page, so switching is instant. ?tab=semester-3 is kept in the address for sharing. */
export function Syllabus({ tabs, initial, showDrafts }: { tabs: Tab[]; initial?: string; showDrafts: boolean }) {
  const pick = (slug?: string | null) => tabs.find((t) => slugify(t.title) === slug)?.id ?? tabs[0]?.id;
  const [active, setActive] = useState(() => pick(initial));

  useEffect(() => {
    const onPop = () => setActive(pick(new URLSearchParams(location.search).get("tab")));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  });

  const open = (id: number) => {
    setActive(id);
    const t = tabs.find((x) => x.id === id);
    if (!t) return;
    const url = new URL(location.href);
    url.searchParams.set("tab", slugify(t.title));
    history.pushState(null, "", url);
    document.getElementById(`tab-${id}`)?.scrollIntoView({ block: "nearest", inline: "center" });
  };

  if (!tabs.length) return <p className="text-muted">The syllabus has no tabs yet.</p>;
  const current = tabs.some((t) => t.id === active) ? active : tabs[0].id; // the open tab was deleted while the page was open
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === current);
    const to = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    open(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  };
  const total = addRows(tabs.filter((t) => t.showTotal).flatMap((t) => t.items));

  return (
    <div>
      <div role="tablist" aria-label="Syllabus" className="no-print -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" onKeyDown={onKey}>
        {tabs.map((t) => (
          <button
            key={t.id} id={`tab-${t.id}`} role="tab" type="button" className="chip"
            aria-selected={t.id === current} tabIndex={t.id === current ? 0 : -1} aria-controls={`panel-${t.id}`} onClick={() => open(t.id)}
          >
            {t.title}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <section key={t.id} id={`panel-${t.id}`} role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden={t.id !== current} className="mb-6">
          <h2 className="mb-2 text-lg font-semibold">{t.title}</h2>
          {t.note && <p className="mb-3 text-sm whitespace-pre-line text-muted">{t.note}</p>}
          <TabTable tab={t} showDrafts={showDrafts} onOpen={open} tabs={tabs} />
        </section>
      ))}
      {total.hasCredits && <p className="mt-2 text-right font-medium">Total credits: {fmtNum(total.credits)}</p>}
    </div>
  );
}

function TabTable({ tab, tabs, showDrafts, onOpen }: { tab: Tab; tabs: Tab[]; showDrafts: boolean; onOpen: (id: number) => void }) {
  if (!tab.items.length) return <p className="text-sm text-muted">No courses in this tab yet.</p>;
  const sum = addRows(tab.items);
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col" className="w-28">Code</th>
            <th scope="col">Course</th>
            <th scope="col" className="hidden md:table-cell">Category</th>
            <th scope="col" className="num" title="Lecture - Tutorial - Practical hours a week">L-T-P</th>
            <th scope="col" className="num">Credits</th>
            <th scope="col" className="num hidden sm:table-cell" title="Internal : external marks">Marks</th>
          </tr>
        </thead>
        <tbody>
          {tab.items.map((r) => {
            const opens = r.opens_tab_id ? tabs.find((x) => x.id === r.opens_tab_id) : undefined;
            return (
              <tr key={r.item_id}>
                <td className="whitespace-nowrap">
                  {r.code ? <Link href={`/courses/${r.code}`}>{r.code}</Link> : <span className="text-muted">-</span>}
                </td>
                <td>
                  {r.code ? (
                    <Link href={`/courses/${r.code}`} className="text-text no-underline hover:underline">{r.title}</Link>
                  ) : opens ? (
                    <button type="button" className="text-left italic underline decoration-dotted" onClick={() => onOpen(opens.id)}>
                      {r.title} <span className="no-print text-xs not-italic text-muted">(choose from {opens.title})</span>
                    </button>
                  ) : (
                    <span className="italic">{r.title}</span>
                  )}
                  <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
                    {r.course_status === "withdrawn" && <span className="badge border-bad text-bad">No longer offered</span>}
                    {showDrafts && draftLabel(r.course_status) && <span className="badge border-warn text-warn">{draftLabel(r.course_status)}</span>}
                    {r.code_pending && <span className="badge">Code pending</span>}
                  </span>
                  {r.category && <span className="block text-xs text-muted md:hidden">{r.category}</span>}
                </td>
                <td className="hidden md:table-cell">{r.category}</td>
                <td className="num">{ltp(r.l, r.t, r.p)}</td>
                <td className="num">{creditLabel(r.credits, r.credit_type)}</td>
                <td className="num hidden sm:table-cell">{marksRatio(r.marks)}</td>
              </tr>
            );
          })}
        </tbody>
        {tab.showTotal && (
          <tfoot>
            <tr className="font-medium">
              <td colSpan={2} className="px-3 py-2">Total</td>
              <td className="hidden md:table-cell" />
              <td className="num px-3 py-2">{ltp(sum.l, sum.t, sum.p)}</td>
              <td className="num px-3 py-2">{sum.hasCredits ? fmtNum(sum.credits) : ""}</td>
              <td className="hidden sm:table-cell" />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
