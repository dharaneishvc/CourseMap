import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/form";
import { Title } from "@/components/ui";
import { rows } from "@/server/db";
import { sampleMode, sampleViewer, ssoEnabled } from "@/server/institute";
import { getUser } from "@/server/session";
import { landing, one, safeNext } from "@/lib/rules";
import { viewAs } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

const errors: Record<string, string> = {
  noemail: "Your college account did not give an email, so we can't tell who you are. You can view everything without signing in.",
  mismatch: "This email is linked to a different SSO account. Ask an admin to check your access.",
  failed: "Sign-in did not finish. Please try again.",
  expired: "The sign-in took too long. Please try again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(one(sp.next));
  const error = sp.error ? errors[one(sp.error)] ?? errors.failed : null;
  const user = await getUser();
  if (user && !sampleMode()) redirect(landing(next, user.level));
  const listed = sampleMode() ? await rows<{ username: string; level: string }>("select username, level from access order by level, username") : [];
  const people = sampleMode() && !listed.some((p) => p.username === sampleViewer) ? [...listed, { username: sampleViewer, level: "viewer" }] : listed;

  return (
    <div className="mx-auto max-w-md">
      <Title sub="Sign in with your college account. Editors and admins can then edit; everyone else is a viewer. Anyone can read published programs and courses without signing in.">Sign in</Title>
      {error && <p role="alert" className="alert alert-bad mb-4">{error}</p>}
      {ssoEnabled() && (
        <a href={`/auth/sso?next=${encodeURIComponent(next)}`} className="btn btn-primary w-full">Sign in with college account</a>
      )}
      {sampleMode() && (
        <section className="card mt-4">
          <h2 className="font-semibold">Sample site: view as</h2>
          <p className="mb-3 text-sm text-muted">No password on the sample site. Pick a person to see what they can do.</p>
          <ul className="space-y-2">
            {people.map((p) => (
              <li key={p.username}>
                <ActionForm action={viewAs} className="flex flex-wrap items-center justify-between gap-2">
                  <input type="hidden" name="username" value={p.username} />
                  <input type="hidden" name="next" value={next} />
                  <span className="min-w-0 break-all">{p.username} <span className="badge ml-1">{p.level}</span></span>
                  <Submit className={`btn btn-sm ${user?.username === p.username ? "" : "btn-primary"}`}>
                    {user?.username === p.username ? "Current" : "View as"}
                  </Submit>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!ssoEnabled() && !sampleMode() && (
        <p className="alert alert-warn">
          Sign-in is not set up yet. Set SSO_ISSUER, SSO_CLIENT_ID and SSO_CLIENT_SECRET on the server (see README).
        </p>
      )}
      <p className="mt-6 text-sm"><Link href="/">Back to programs</Link></p>
    </div>
  );
}
