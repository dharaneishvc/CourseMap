import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoursePicker } from "@/components/course-picker";
import { DetailsEditor } from "@/components/details-editor";
import { ActionButton, ActionForm, ListInput, Submit } from "@/components/form";
import { Crumbs, Field, StatusBadge, Title } from "@/components/ui";
import { coursePublic, draftLabel, idFrom } from "@/lib/rules";
import { deleteImpact, draftProgramsUsing } from "@/server/courses";
import { courseById, courseChanges, courseHistory, liveChanged, offeredIn, openRevision, prerequisites, usedValues } from "@/server/queries";
import { requireEditor } from "@/server/session";
import * as A from "../../actions";

export const metadata: Metadata = { title: "Edit course" };

export default async function EditCourse({ params, searchParams }: PageProps<"/admin/courses/[id]">) {
  const user = await requireEditor();
  const sp = await searchParams;
  const c = await courseById(idFrom((await params).id));
  if (!c) notFound();
  const admin = user.level === "admin";
  const canEdit = c.status === "draft" || admin;
  // A revision has no code: it shows the code of the live course it changes, and keeps its locks.
  const live = c.revises_id ? await courseById(c.revises_id) : null;
  const code = live?.code ?? c.code;
  const published = coursePublic(c.status);
  const locked = coursePublic((live ?? c).status);
  const [prereqs, programs, history, drafts, categories, offeredBy, impact, openRev, review] = await Promise.all([
    prerequisites(c.id, true), offeredIn((live ?? c).id, true), courseHistory(c, true), draftProgramsUsing(c.id),
    usedValues("course.category"), usedValues("course.offered_by"), deleteImpact(c.id),
    c.revises_id ? null : openRevision("course", c.id),
    live ? Promise.all([courseChanges(live, c), liveChanged("course", live.id)]) : null,
  ]);
  const deleteMessage = [
    `Delete ${c.code}? This cannot be undone.`,
    published ? "It is not a draft: students may be reading it. \"No longer offered\" keeps it instead." : "",
    impact.programs.length ? `It stays in ${impact.programs.join(", ")} as plain text marked "course removed", with no link.` : "",
    impact.prerequisiteOf.length ? `It stays as a plain-text prerequisite of ${impact.prerequisiteOf.join(", ")}.` : "",
    openRev ? "Its proposed changes are deleted too." : "",
  ].filter(Boolean).join("\n\n");
  const nextYear = String((new Date().getFullYear() + 1) % 100).padStart(2, "0");
  const lockHint = locked ? "Locked on a published course." : undefined;

  return (
    <>
      <Crumbs items={[{ href: "/admin", label: "Admin" }, { href: "/admin/courses", label: "Courses" }, { label: live ? `${code} · proposed changes` : code }]} />
      <Title
        sub={<span className="flex flex-wrap items-center gap-2">{code}{live && " · proposed changes"} <StatusBadge status={c.status} />{c.code_pending && <span className="badge border-warn text-warn">Code pending</span>}</span>}
        actions={<Link href={`/courses/${code}`} className="btn btn-sm">{live ? "View published page" : "View page"}</Link>}
      >
        {c.title}
      </Title>
      {sp.copied && <p className="alert alert-ok mb-4">Copied. This is the new draft course: change what is different.</p>}
      {sp.published && <p className="alert alert-ok mb-4">Changes published. Students see them now.</p>}
      {sp.discarded && <p className="alert alert-ok mb-4">Proposed changes discarded.</p>}
      {live && (
        <p className="alert alert-warn mb-4">
          Proposed changes to <Link href={`/admin/courses/${live.id}`}>{code}</Link>. Students see the published one until an admin publishes these changes.
        </p>
      )}
      {review?.[1] && (
        <p className="alert alert-bad mb-4">
          {code} was changed after these changes were proposed. Publishing them replaces it with this copy, so make those changes here too. See the <Link href={`/admin/log?q=${code}`}>change log</Link>.
        </p>
      )}
      {openRev && <p className="alert alert-warn mb-4">Changes to this course are proposed. <Link href={`/admin/courses/${openRev.id}`}>Open the proposed changes</Link>.</p>}
      {c.status === "draft" && c.review_note && <p className="alert alert-warn mb-4">Sent back by an admin: <b>{c.review_note}</b></p>}
      {!canEdit && (
        <p className="alert alert-warn mb-4">
          {c.status === "review" ? "Waiting for review. An admin can publish it or send it back for changes."
            : c.status === "withdrawn" ? "This course is no longer offered. Only an admin can correct it."
              : "Published. To change it, propose changes; students see this one until an admin publishes them."}
        </p>
      )}
      {canEdit && locked && (
        <p className="alert alert-warn mb-4">
          Published: you can fix text, but L-T-P, credits, credit type and marks are locked, because older programs list this course.
          To change them, use <b>Copy as new version</b> on the published course.
        </p>
      )}
      {review && (
        <section className="card mb-6" aria-labelledby="changes-h">
          <h2 id="changes-h" className="mb-2 text-lg font-semibold">What changes</h2>
          {review[0].length ? <p>{review[0].join(", ")}.</p> : <p className="text-muted">Nothing yet.</p>}
        </section>
      )}

      <div className="space-y-6">
        <ActionForm action={A.saveCourseAction} version={c.version} className="space-y-6">
          <input type="hidden" name="id" value={c.id} />
          <section className="card" aria-labelledby="basic-h">
            <h2 id="basic-h" className="mb-4 text-lg font-semibold">Course</h2>
            <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {!live && (
                <Field label="Code" hint={published && !c.code_pending ? "A published course keeps its code." : undefined}>
                  <input name="code" className="input uppercase" defaultValue={c.code} required maxLength={40} readOnly={published && !c.code_pending} />
                </Field>
              )}
              <Field label="Title" className="lg:col-span-3"><input name="title" className="input" defaultValue={c.title} required maxLength={200} /></Field>
              <Field label="Category"><ListInput id="cats" name="category" values={categories} defaultValue={c.category ?? ""} maxLength={40} /></Field>
              <Field label="Offered by"><ListInput id="by" name="offered_by" values={offeredBy} defaultValue={c.offered_by ?? ""} /></Field>
              <div className="grid grid-cols-3 gap-2">
                <Field label="L"><input name="l" className="input" type="number" min="0" max="60" defaultValue={c.l} required readOnly={locked} /></Field>
                <Field label="T"><input name="t" className="input" type="number" min="0" max="60" defaultValue={c.t} required readOnly={locked} /></Field>
                <Field label="P"><input name="p" className="input" type="number" min="0" max="60" defaultValue={c.p} required readOnly={locked} /></Field>
              </div>
              <Field label="Credits" hint={lockHint}>
                <input name="credits" className="input" type="number" min="0" max="99" step="any" defaultValue={c.credits ?? ""} readOnly={locked} inputMode="decimal" />
              </Field>
              <Field label="Credit type" hint={lockHint}>
                {locked ? (
                  <>
                    <input type="hidden" name="credit_type" value={c.credit_type} />
                    <input className="input" readOnly value={{ graded: "Graded", pass_fail: "Pass / fail", non_credit: "Non-credit" }[c.credit_type]} aria-label="Credit type" />
                  </>
                ) : (
                  <select name="credit_type" className="input" defaultValue={c.credit_type}>
                    <option value="graded">Graded</option><option value="pass_fail">Pass / fail</option><option value="non_credit">Non-credit</option>
                  </select>
                )}
              </Field>
              {!live && (
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input type="checkbox" name="code_pending" defaultChecked={c.code_pending} /> Code not final yet
                </label>
              )}
              <Field label="Replaces" hint="The older course this one replaces. Empty if none." className="lg:col-span-2">
                <input name="replaces" className="input uppercase" defaultValue={history.older?.code ?? ""} maxLength={40} autoComplete="off" />
              </Field>
            </fieldset>
          </section>

          <section className="card" aria-labelledby="det-h">
            <h2 id="det-h" className="mb-4 text-lg font-semibold">Syllabus details</h2>
            <DetailsEditor initial={c.details} lockMarks={locked && !!(live ?? c).details.marks?.length} disabled={!canEdit} />
          </section>

          {canEdit && (
            <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
              <Submit>Save course</Submit>
            </div>
          )}
        </ActionForm>

        <section id="prerequisites" className="card scroll-mt-24" aria-labelledby="pre-h">
          <h2 id="pre-h" className="mb-3 text-lg font-semibold">Prerequisites</h2>
          {prereqs.length ? (
            <ul className="mb-3 divide-y divide-line">
              {prereqs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="flex-1">
                    {r.code ? <Link href={`/admin/courses/${r.required_id}`}>{r.code}</Link> : null} {r.title}
                    {r.note && <span className="text-muted">{r.code ? ` (${r.note})` : r.note}</span>}
                    {draftLabel(r.status) && <span className="badge ml-1 border-warn text-warn">{draftLabel(r.status)}</span>}
                  </span>
                  {canEdit && (
                    <ActionButton action={A.prerequisiteAction} values={{ do: "remove", prereq_id: r.id }} className="btn btn-sm" title="Remove">✕</ActionButton>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="mb-3 text-sm text-muted">None.</p>}
          {canEdit && (
            <ActionForm action={A.prerequisiteAction} resetOnOk className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input type="hidden" name="do" value="add" />
              <input type="hidden" name="course_id" value={c.id} />
              <CoursePicker placeholder="Course code (optional)" />
              <input name="note" className="input" maxLength={300} placeholder="Or plain words: Basic calculus" aria-label="Note" />
              <Submit className="btn">Add</Submit>
            </ActionForm>
          )}
        </section>

        <section className="card" aria-labelledby="used-h">
          <h2 id="used-h" className="mb-3 text-lg font-semibold">Used in</h2>
          {programs.length ? (
            <ul className="space-y-1 text-sm">
              {programs.map((p, i) => (
                <li key={`${p.code}-${p.tab}-${i}`}><Link href={`/programs/${p.code}`}>{p.code}</Link> · {p.tab} <StatusBadge status={p.status} /></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No program lists it yet. Add it from a program&apos;s syllabus tab.</p>}
          {(history.older || history.newer.length > 0) && (
            <p className="mt-3 text-sm">
              {history.older && <>Replaces <Link href={`/courses/${history.older.code}`}>{history.older.code}</Link>. </>}
              {history.newer.length > 0 && <>Replaced by {history.newer.map((n, i) => <span key={n.code}>{i > 0 && ", "}<Link href={`/courses/${n.code}`}>{n.code}</Link></span>)}.</>}
            </p>
          )}
        </section>

        {!live && <section className="card" aria-labelledby="copy-h">
          <h2 id="copy-h" className="mb-1 text-lg font-semibold">Copy as new version</h2>
          <p className="hint mb-3">Makes a draft copy that replaces this course. Older programs keep listing this one.</p>
          <ActionForm action={A.copyCourseAction} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <input name="code" className="input w-56 uppercase" defaultValue={`${nextYear}${c.base_code}`} required maxLength={40} aria-label="New code" />
            {drafts.length > 0 && (
              <fieldset>
                <legend className="label">Use the new version in these draft programs</legend>
                {drafts.map((d) => (
                  <label key={d.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="switch" value={d.id} defaultChecked /> {d.code}: {d.title}</label>
                ))}
              </fieldset>
            )}
            <Submit>Copy</Submit>
          </ActionForm>
        </section>}

        {(admin || c.status !== "withdrawn") && (
          <section className="card" aria-labelledby="state-h">
            <h2 id="state-h" className="mb-3 text-lg font-semibold">Status</h2>
            <div className="flex flex-wrap items-start gap-3">
              {c.status === "draft" && (
                <ActionButton action={A.courseStatusAction} values={{ id: c.id, do: "review" }} className="btn">Send for review</ActionButton>
              )}
              {c.status === "review" && (
                <ActionButton action={A.courseStatusAction} values={{ id: c.id, do: "take back" }} className="btn">Take back to edit</ActionButton>
              )}
              {admin && !published && (
                <ActionButton action={A.courseStatusAction} values={{ id: c.id, do: live ? "publish changes" : "publish" }} className="btn btn-primary"
                  confirm={live ? `Publish these changes to ${code}? Students will see them.` : `Publish ${code}?`}>
                  {live ? "Publish changes" : "Publish"}
                </ActionButton>
              )}
              {admin && c.status === "review" && (
                <ActionForm action={A.courseStatusAction} className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="do" value="back" />
                  <input name="note" className="input sm:w-72" placeholder="What needs to change" required maxLength={2000} aria-label="Note for the editors" />
                  <Submit className="btn">Send back</Submit>
                </ActionForm>
              )}
              {c.status === "published" && !openRev && (
                <ActionButton action={A.courseStatusAction} values={{ id: c.id, do: "propose" }} className="btn">Propose changes</ActionButton>
              )}
              {admin && c.status === "published" && (
                <ActionButton action={A.courseStatusAction} values={{ id: c.id, do: "withdraw" }} className="btn"
                  confirm="Mark as no longer offered? Programs that list it keep it, with a label.">No longer offered</ActionButton>
              )}
              {admin && c.status === "withdrawn" && (
                <ActionButton action={A.courseStatusAction} values={{ id: c.id, do: "restore" }} className="btn">Offer again</ActionButton>
              )}
              {canEdit && live && (
                <ActionButton action={A.deleteCourseAction} values={{ id: c.id }} className="btn btn-danger" confirm={`Discard the proposed changes to ${code}? This cannot be undone.`}>
                  Discard changes
                </ActionButton>
              )}
              {canEdit && !live && (
                <ActionButton action={A.deleteCourseAction} values={{ id: c.id }} className="btn btn-danger" confirm={deleteMessage}>
                  {c.status === "draft" ? "Delete draft" : "Delete course"}
                </ActionButton>
              )}
            </div>
            {!admin && <p className="hint mt-2">An admin publishes courses, or publishes them together with a program.</p>}
          </section>
        )}
      </div>
    </>
  );
}
