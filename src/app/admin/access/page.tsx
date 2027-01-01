import type { Metadata } from "next";
import { ActionButton, ActionForm, Submit } from "@/components/form";
import { Title } from "@/components/ui";
import { levels } from "@/lib/rules";
import { listAccess } from "@/server/admin";
import { requireAdmin } from "@/server/session";
import { resetSignInAction, saveAccessAction } from "../actions";

export const metadata: Metadata = { title: "Access" };

export default async function AccessPage() {
  const me = await requireAdmin();
  const list = await listAccess();
  return (
    <>
      <Title sub="Who can edit. People sign in with their college account.">Access</Title>
      <div className="space-y-6">
        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">Add a person</h2>
          <ActionForm action={saveAccessAction} resetOnOk className="grid gap-2 sm:grid-cols-[1fr_10rem_auto]">
            <input type="hidden" name="add" value="yes" />
            <input name="username" type="email" className="input" required maxLength={200} placeholder="name@college.edu" aria-label="Email" autoComplete="off" />
            <select name="level" className="input" defaultValue="editor" aria-label="Level">
              <option value="editor">Editor</option><option value="admin">Admin</option>
            </select>
            <Submit>Add</Submit>
          </ActionForm>
          <ul className="hint mt-2 space-y-1">{levels.map((l) => <li key={l.level}><b>{l.name}</b>: {l.can}</li>)}</ul>
        </section>

        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">People</h2>
          <p className="hint mb-2">Set someone to Viewer to take their access away.</p>
          <ul className="divide-y divide-line">
            {list.map((a) => (
              <li key={a.username} className="py-3">
                <ActionForm action={saveAccessAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="username" value={a.username} />
                  <span className="min-w-0 flex-1 break-all">
                    {a.username}
                    {a.username === me.username && <span className="badge ml-1">You</span>}
                    {!a.linked && <span className="ml-1 text-xs text-muted">(account not linked yet)</span>}
                  </span>
                  <select name="level" className="input w-40" defaultValue={a.level} aria-label={`Level of ${a.username}`}>
                    <option value="viewer">Viewer (remove)</option><option value="editor">Editor</option><option value="admin">Admin</option>
                  </select>
                  <Submit className="btn btn-sm">Save</Submit>
                </ActionForm>
                {a.linked && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-brand">Sign-in problem?</summary>
                    <p className="hint my-1">The email is linked to the college account first used to sign in. If that account changed, reset the link.</p>
                    <ActionButton action={resetSignInAction} values={{ username: a.username }} className="btn btn-sm"
                      confirm={`Let ${a.username} sign in with a different college account?`}>Reset sign-in</ActionButton>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
