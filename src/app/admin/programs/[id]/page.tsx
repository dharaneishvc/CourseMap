import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompareResult } from "@/components/compare";
import { CoursePicker } from "@/components/course-picker";
import { ActionButton, ActionForm, ListInput, Submit } from "@/components/form";
import { OutcomesEditor } from "@/components/outcomes-editor";
import { TabPicker } from "@/components/tab-picker";
import { Crumbs, Field, StatusBadge, Title } from "@/components/ui";
import { addRows, creditLabel, draftLabel, fmtNum, idFrom, ltp, yearOf } from "@/lib/rules";
import { publishChecks } from "@/server/programs";
import { compare, groupTabs, liveChanged, openRevision, otherYears, programById, programChanges, programCodes, syllabus, usedValues, type Tab } from "@/server/queries";
import { requireEditor } from "@/server/session";
import * as A from "../../actions";

export const metadata: Metadata = { title: "Edit program" };

export default async function EditProgram({ params, searchParams }: PageProps<"/admin/programs/[id]">) {
  const user = await requireEditor();
  const sp = await searchParams;
  const p = await programById(idFrom((await params).id));
  if (!p) notFound();
  const admin = user.level === "admin";
  const canEdit = p.status === "draft" || admin;
  // A revision has no code: it shows the code of the live program it changes.
  const live = p.revises_id ? await programById(p.revises_id) : null;
  const code = live?.code ?? p.code;
  const [list, types, checks, years, programs, openRev, review] = await Promise.all([
    syllabus(p.id),
    usedValues("program.type"),
    p.status !== "published" ? publishChecks(p.id, true) : undefined,
    otherYears((live ?? p).base_code, true),
    programCodes(),
    p.revises_id ? null : openRevision("program", p.id),
    live ? Promise.all([programChanges(live, p), compare(live.id, p.id), liveChanged("program", live.id)]) : null,
  ]);
  const tabs = groupTabs(list);
  const total = addRows(tabs.filter((t) => t.showTotal).flatMap((t) => t.items));
  const nextYear = String((Math.max(...years.map((y) => y.year)) + 1) % 100).padStart(2, "0");

  return (
    <>
      <Crumbs items={[{ href: "/admin", label: "Admin" }, { href: "/admin/programs", label: "Programs" }, { label: live ? `${code} · proposed changes` : code }]} />
      <Title
        sub={<span className="flex flex-wrap items-center gap-2">{code}{live && " · proposed changes"} <StatusBadge status={p.status} /> {total.hasCredits && <span>{fmtNum(total.credits)} credits in all</span>}</span>}
        actions={<Link href={`/programs/${code}`} className="btn btn-sm">{live ? "View published page" : "View page"}</Link>}
      >
        {p.title}
      </Title>
      {sp.copied && <p className="alert alert-ok mb-4">Copied. This is the new draft: change what is different this year.</p>}
      {sp.published && <p className="alert alert-ok mb-4">Changes published. Students see them now.</p>}
      {sp.discarded && <p className="alert alert-ok mb-4">Proposed changes discarded.</p>}
      {live && (
        <p className="alert alert-warn mb-4">
          Proposed changes to <Link href={`/admin/programs/${live.id}`}>{code}</Link>. Students see the published one until an admin publishes these changes.
        </p>
      )}
      {review?.[2] && (
        <p className="alert alert-bad mb-4">
          {code} was changed after these changes were proposed. Publishing them replaces it with this copy, so make those changes here too. See the <Link href={`/admin/log?q=${code}`}>change log</Link>.
        </p>
      )}
      {openRev && <p className="alert alert-warn mb-4">Changes to this program are proposed. <Link href={`/admin/programs/${openRev.id}`}>Open the proposed changes</Link>.</p>}
      {!canEdit && (
        <p className="alert alert-warn mb-4">
          {p.status === "review" ? "Waiting for review. An admin can publish it or send it back for changes." : "Published. To change it, propose changes; students see this one until an admin publishes them."}
        </p>
      )}
      {p.status === "draft" && p.review_note && <p className="alert alert-warn mb-4">Sent back by an admin: <b>{p.review_note}</b></p>}

      <div className="space-y-6">
        <StatusPanel p={p} code={code} admin={admin} checks={checks} openRev={Boolean(openRev)} />

        {review && (
          <section className="card" aria-labelledby="changes-h">
            <h2 id="changes-h" className="mb-2 text-lg font-semibold">What changes</h2>
            {review[0].length ? <p>{review[0].join(", ")}.</p> : <p className="text-muted">Nothing yet.</p>}
            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-brand">Courses compared with the published one</summary>
              <div className="mt-3"><CompareResult result={review[1]} from="Published" to="Proposed" /></div>
            </details>
          </section>
        )}

        <section className="card" aria-labelledby="details-h">
          <h2 id="details-h" className="mb-4 text-lg font-semibold">Details</h2>
          <ActionForm action={A.saveProgramAction} version={p.version} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={p.id} />
            <fieldset disabled={!canEdit} className="contents">
              {!live && (
                <Field label="Code" hint={p.status === "published" ? "A published program keeps its code." : "Starts with the year, like 23BTECH-CSE."}>
                  <input name="code" className="input uppercase" defaultValue={p.code} required maxLength={40} readOnly={p.status === "published"} />
                </Field>
              )}
              <Field label="Title"><input name="title" className="input" defaultValue={p.title} required maxLength={200} /></Field>
              <Field label="Type"><ListInput id="types" name="type" values={types} defaultValue={p.type} required maxLength={40} /></Field>
              <Field label="Duration in years" hint="Empty for a minor.">
                <input name="duration" className="input" type="number" step="any" min="0" max="10" defaultValue={p.duration ?? ""} inputMode="decimal" />
              </Field>
              <Field label="Approved by" hint="For example: Academic Council, 12 May 2023" className="sm:col-span-2">
                <input name="approval_note" className="input" defaultValue={p.approval_note ?? ""} maxLength={300} />
              </Field>
              <Field label="Overview" hint="Markdown: **bold**, - lists, | tables |." className="sm:col-span-2">
                <textarea name="overview" className="input" rows={6} defaultValue={p.overview ?? ""} maxLength={20000} />
              </Field>
              <div className="sm:col-span-2"><Submit>Save details</Submit></div>
            </fieldset>
          </ActionForm>
        </section>

        <section className="card" aria-labelledby="syllabus-h">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="syllabus-h" className="text-lg font-semibold">Syllabus tabs</h2>
            <span className="text-sm text-muted">Tabs can be semesters, trimesters, years or elective lists.</span>
          </div>
          <div className="space-y-5">
            {tabs.map((t, i) => <TabEditor key={t.id} tab={t} tabs={tabs} first={i === 0} last={i === tabs.length - 1} canEdit={canEdit} />)}
          </div>
          {canEdit && (
            <div className="mt-6 grid gap-4 border-t border-line pt-5 lg:grid-cols-2">
              <ActionForm action={A.addTabAction} resetOnOk className="space-y-2">
                <h3 className="font-medium">Add a tab</h3>
                <input type="hidden" name="program_id" value={p.id} />
                <input type="hidden" name="show_total" value="on" />
                <input name="title" className="input" placeholder="Semester 9, Elective AI, Year 1…" maxLength={80} aria-label="Tab title" />
                <p className="hint">Or add a numbered set:</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input name="count" className="input w-20" type="number" min="0" max="20" placeholder="8" aria-label="How many" />
                  <span>×</span>
                  <input name="label" className="input w-40" list="tab-labels" placeholder="Semester" maxLength={40} aria-label="Tab name" />
                  <datalist id="tab-labels"><option value="Semester" /><option value="Trimester" /><option value="Year" /></datalist>
                </div>
                <Submit>Add</Submit>
              </ActionForm>
              <ActionForm action={A.copyTabAction} className="space-y-2">
                <h3 className="font-medium">Copy a tab from another program</h3>
                <input type="hidden" name="program_id" value={p.id} />
                <TabPicker programs={programs.filter((c) => c !== code)} load={A.programTabsAction} />
                <input name="title" className="input" placeholder="Title here, e.g. Elective AI" required maxLength={80} aria-label="Title of the copy" />
                <p className="hint">Useful for the same elective list in many programs.</p>
                <Submit>Copy tab</Submit>
              </ActionForm>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="outcomes-h">
          <h2 id="outcomes-h" className="mb-4 text-lg font-semibold">Outcomes</h2>
          <OutcomesEditor version={p.outcomes_version} id={p.id} initial={p.outcomes} action={A.saveOutcomesAction} disabled={!canEdit} />
        </section>

        {!live && <section className="card" aria-labelledby="copy-h">
          <h2 id="copy-h" className="mb-1 text-lg font-semibold">Copy to a new year</h2>
          <p className="hint mb-3">Makes a full draft copy with all tabs, rows and outcomes. Then change what is different.</p>
          <ActionForm action={A.copyProgramAction} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={p.id} />
            <input name="code" className="input w-56 uppercase" defaultValue={`${nextYear}${p.base_code}`} required maxLength={40} aria-label="New code" />
            <Submit>Copy</Submit>
          </ActionForm>
          <p className="hint mt-2">Other years: {years.map((y, i) => <span key={y.code}>{i > 0 && ", "}<Link href={`/programs/${y.code}`}>{y.code}</Link></span>)}</p>
        </section>}

        {canEdit && live && (
          <section className="card border-bad" aria-labelledby="delete-h">
            <h2 id="delete-h" className="mb-1 text-lg font-semibold">Discard these changes</h2>
            <p className="hint mb-3">Deletes this copy. The published program stays as it is.</p>
            <ActionButton action={A.deleteProgramAction} values={{ id: p.id }} className="btn btn-danger" confirm={`Discard the proposed changes to ${code}? This cannot be undone.`}>
              Discard changes
            </ActionButton>
          </section>
        )}
        {canEdit && !live && (
          <section className="card border-bad" aria-labelledby="delete-h">
            <h2 id="delete-h" className="mb-1 text-lg font-semibold">Delete this {p.status === "published" ? "program" : "draft"}</h2>
            <p className="hint mb-3">Removes it with its tabs. Courses stay.{p.status === "published" && " Unpublish hides it and keeps it instead."}</p>
            <ActionButton action={A.deleteProgramAction} values={{ id: p.id }} className="btn btn-danger"
              confirm={p.status === "published"
                ? `Delete the published program ${p.code}? Students may be following it. This cannot be undone.${openRev ? " Its proposed changes are deleted too." : ""}`
                : `Delete the draft ${p.code}? This cannot be undone.${openRev ? " Its proposed changes are deleted too." : ""}`}>
              {p.status === "published" ? "Delete program" : "Delete draft"}
            </ActionButton>
          </section>
        )}
      </div>
      <p className="hint mt-6">Year read from the code: {yearOf(code)}.</p>
    </>
  );
}

function StatusPanel({ p, code, admin, checks, openRev }: {
  p: { id: number; status: string; revises_id: number | null }; code: string; admin: boolean; checks?: Awaited<ReturnType<typeof publishChecks>>; openRev: boolean;
}) {
  return (
    <section className="card" aria-labelledby="status-h">
      <h2 id="status-h" className="mb-3 text-lg font-semibold">Status</h2>
      {checks && (checks.blocks.length > 0 || checks.warnings.length > 0 || checks.draftCourses.length > 0) && (
        <div className="mb-4 space-y-2 text-sm">
          {checks.blocks.map((b, i) => <p key={`b${i}`} className="alert alert-bad">{b}</p>)}
          {checks.draftCourses.length > 0 && (
            <p className="alert alert-warn">
              Courses not published yet: {checks.draftCourses.map((c, i) => <span key={c.id}>{i > 0 && ", "}<Link href={`/admin/courses/${c.id}`}>{c.code}</Link></span>)}.
              {admin ? " They can be published together with the program." : " An admin can publish them together with the program."}
            </p>
          )}
          {checks.warnings.length > 0 && (
            <details className="alert alert-warn">
              <summary className="cursor-pointer">{checks.warnings.length} warning{checks.warnings.length > 1 ? "s" : ""} (publishing is still allowed)</summary>
              <ul className="mt-2 list-disc pl-5">{checks.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </details>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-start gap-3">
        {p.status === "draft" && (
          <ActionButton action={A.programStatusAction} values={{ id: p.id, do: "review" }} className="btn">Send for review</ActionButton>
        )}
        {p.status === "review" && (
          <ActionButton action={A.programStatusAction} values={{ id: p.id, do: "take back" }} className="btn">Take back to edit</ActionButton>
        )}
        {admin && p.status !== "published" && (
          <ActionForm action={A.programStatusAction} className="flex flex-wrap items-center gap-2"
            confirm={p.revises_id ? `Publish these changes to ${code}? Students will see them.` : `Publish ${code}? Students will see it.`}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="do" value={p.revises_id ? "publish changes" : "publish"} />
            {checks?.draftCourses.length ? (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="with_courses" defaultChecked /> Publish its draft courses too</label>
            ) : null}
            <Submit>{p.revises_id ? "Publish changes" : "Publish"}</Submit>
          </ActionForm>
        )}
        {admin && p.status === "review" && (
          <ActionForm action={A.programStatusAction} className="flex w-full flex-wrap gap-2 sm:w-auto">
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="do" value="back" />
            <input name="note" className="input sm:w-72" placeholder="What needs to change" required maxLength={2000} aria-label="Note for the editors" />
            <Submit className="btn">Send back</Submit>
          </ActionForm>
        )}
        {admin && p.status === "published" && (
          <ActionButton action={A.programStatusAction} values={{ id: p.id, do: "unpublish" }} className="btn btn-danger"
            confirm="Unpublish? Students will no longer see this syllabus until it is published again.">
            Unpublish
          </ActionButton>
        )}
        {p.status === "published" && !openRev && (
          <ActionButton action={A.programStatusAction} values={{ id: p.id, do: "propose" }} className="btn">Propose changes</ActionButton>
        )}
      </div>
    </section>
  );
}

function TabEditor({ tab, tabs, first, last, canEdit }: { tab: Tab; tabs: Tab[]; first: boolean; last: boolean; canEdit: boolean }) {
  const sum = addRows(tab.items);
  const others = tabs.filter((t) => t.id !== tab.id);
  return (
    <article className="overflow-hidden rounded-lg border border-line" aria-label={tab.title}>
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-soft px-3 py-2">
        <h3 className="flex-1 font-semibold">{tab.title}</h3>
        <span className="text-sm text-muted">{tab.items.length} rows{sum.hasCredits ? ` · ${fmtNum(sum.credits)} credits` : ""}{!tab.showTotal ? " · no total" : ""}</span>
        {canEdit && (
          <div className="flex gap-1">
            <ActionButton action={A.tabAction} values={{ tab_id: tab.id, do: "up" }} className="btn btn-sm" title="Move tab up" disabled={first}>↑</ActionButton>
            <ActionButton action={A.tabAction} values={{ tab_id: tab.id, do: "down" }} className="btn btn-sm" title="Move tab down" disabled={last}>↓</ActionButton>
            <ActionButton action={A.tabAction} values={{ tab_id: tab.id, do: "delete" }} className="btn btn-sm btn-danger" title="Delete tab"
              confirm={`Delete the tab "${tab.title}" and its ${tab.items.length} rows? Courses stay.`}>✕</ActionButton>
          </div>
        )}
      </header>
      <div className="p-3">
        {canEdit && (
          <details className="mb-3">
            <summary className="cursor-pointer text-sm text-brand">Rename or add a note</summary>
            <ActionForm action={A.saveTabAction} className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
              <input type="hidden" name="tab_id" value={tab.id} />
              <input name="title" className="input" defaultValue={tab.title} required maxLength={80} aria-label="Tab title" />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="show_total" defaultChecked={tab.showTotal} /> Show credit total</label>
              <textarea name="note" className="input sm:col-span-2" rows={2} defaultValue={tab.note ?? ""} placeholder="Note shown above the list, e.g. Choose any two." maxLength={1000} aria-label="Note" />
              <div><Submit className="btn btn-sm btn-primary">Save tab</Submit></div>
            </ActionForm>
          </details>
        )}
        {tab.note && <p className="mb-2 text-sm whitespace-pre-line text-muted">{tab.note}</p>}
        {tab.items.length > 0 ? (
          <div className="table-wrap">
            <table className={`table ${canEdit ? "table-cards" : ""}`}>
              <thead><tr><th>Code</th><th>Course</th><th className="num">L-T-P</th><th className="num">Credits</th>{canEdit && <th><span className="sr-only">Actions</span></th>}</tr></thead>
              <tbody>
                {tab.items.map((r, i) => (
                  <tr key={r.item_id}>
                    <td className="whitespace-nowrap">{r.code ? <Link href={`/admin/courses/${r.course_id}`}>{r.code}</Link> : <span className="text-muted">-</span>}</td>
                    <td>
                      <span className={r.code ? "" : "italic"}>{r.title}</span>
                      {draftLabel(r.course_status) && <span className="badge ml-1 border-warn text-warn">{draftLabel(r.course_status)}</span>}
                      {r.course_status === "withdrawn" && <span className="badge ml-1 border-bad text-bad">No longer offered</span>}
                      {r.opens_tab_id && <span className="ml-1 text-xs text-muted">→ {tabs.find((t) => t.id === r.opens_tab_id)?.title}</span>}
                      {canEdit && !r.code && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-brand">Edit placeholder</summary>
                          <PlaceholderForm action={A.savePlaceholderAction} hidden={{ item_id: r.item_id! }} tabs={others} values={r} button="Save" />
                        </details>
                      )}
                    </td>
                    <td className="num">{ltp(r.l, r.t, r.p)}</td>
                    <td className="num">{creditLabel(r.credits, r.credit_type)}{r.credits !== null && <span className="sm:hidden"> credits</span>}</td>
                    {canEdit && (
                      <td className="whitespace-nowrap">
                        <ActionForm action={A.rowAction} className="flex flex-wrap items-center gap-1 sm:justify-end">
                          <input type="hidden" name="item_id" value={r.item_id!} />
                          <Submit name="do" value="up" className="btn btn-sm" title="Move up" aria-label={`Move ${r.code ?? r.title} up`} disabled={i === 0}>↑</Submit>
                          <Submit name="do" value="down" className="btn btn-sm" title="Move down" aria-label={`Move ${r.code ?? r.title} down`} disabled={i === tab.items.length - 1}>↓</Submit>
                          {others.length > 0 && (
                            <>
                              <select name="to_tab" className="input min-h-8 w-28 py-0 text-xs" aria-label="Move to tab" defaultValue="">
                                <option value="" disabled>Move to…</option>
                                {others.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                              </select>
                              <Submit name="do" value="move" className="btn btn-sm" title="Move to the chosen tab">Go</Submit>
                            </>
                          )}
                          <Submit name="do" value="delete" className="btn btn-sm btn-danger" title="Remove from this tab" aria-label={`Remove ${r.code ?? r.title} from this tab`}>✕</Submit>
                        </ActionForm>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-muted">No rows yet.</p>}
        {canEdit && (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <ActionForm action={A.addRowAction} resetOnOk className="flex flex-wrap gap-2">
              <input type="hidden" name="tab_id" value={tab.id} />
              <input type="hidden" name="kind" value="course" />
              <div className="min-w-0 flex-1"><CoursePicker required /></div>
              <Submit className="btn">Add course</Submit>
            </ActionForm>
            <details>
              <summary className="cursor-pointer text-sm text-brand">Add a placeholder (e.g. Professional Elective 1)</summary>
              <PlaceholderForm action={A.addRowAction} hidden={{ tab_id: tab.id, kind: "placeholder" }} tabs={others} button="Add placeholder" reset />
            </details>
          </div>
        )}
      </div>
    </article>
  );
}

function PlaceholderForm({ action, hidden, tabs, values, button, reset }: {
  action: typeof A.addRowAction; hidden: Record<string, string | number>; tabs: Tab[]; button: string; reset?: boolean;
  values?: { title: string | null; l: number | null; t: number | null; p: number | null; credits: number | null; opens_tab_id: number | null };
}) {
  return (
    <ActionForm action={action} resetOnOk={reset} className="mt-2 grid grid-cols-4 gap-2">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input name="placeholder" className="input col-span-4" defaultValue={values?.title ?? ""} required maxLength={200} placeholder="Professional Elective 1" aria-label="Placeholder text" />
      <input name="l" className="input" type="number" min="0" max="60" defaultValue={values?.l ?? ""} placeholder="L" aria-label="L" />
      <input name="t" className="input" type="number" min="0" max="60" defaultValue={values?.t ?? ""} placeholder="T" aria-label="T" />
      <input name="p" className="input" type="number" min="0" max="60" defaultValue={values?.p ?? ""} placeholder="P" aria-label="P" />
      <input name="credits" className="input" type="number" min="0" max="99" step="any" defaultValue={values?.credits ?? ""} placeholder="Credits" aria-label="Credits" />
      <select name="opens_tab_id" className="input col-span-4" defaultValue={values?.opens_tab_id ?? ""} aria-label="Opens tab">
        <option value="">Opens no tab</option>
        {tabs.map((t) => <option key={t.id} value={t.id}>Opens: {t.title}</option>)}
      </select>
      <div className="col-span-4"><Submit className="btn btn-sm btn-primary">{button}</Submit></div>
    </ActionForm>
  );
}
