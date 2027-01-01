import type { Metadata } from "next";
import Link from "next/link";
import { Title } from "@/components/ui";
import { levels } from "@/lib/rules";
import { adminEmails } from "@/server/admin";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Your access" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await requireUser("/account");
  const sp = await searchParams;
  const admins = await adminEmails();
  return (
    <div className="max-w-2xl">
      <Title sub={user.username}>Your access</Title>
      {sp.denied && <p role="alert" className="alert alert-bad mb-4">You are a viewer, so you can&apos;t edit. Ask an admin to give you access.</p>}
      <section className="card">
        <table className="w-full text-sm">
          <caption className="sr-only">Levels</caption>
          <thead><tr className="text-left"><th className="py-1 pr-3">Level</th><th className="py-1">Can</th></tr></thead>
          <tbody>
            {levels.map((l) => {
              const mine = l.level === user.level;
              return (
                <tr key={l.level} aria-current={mine ? "true" : undefined} className={`border-t border-line ${mine ? "bg-brand-soft font-medium" : ""}`}>
                  <td className="whitespace-nowrap py-2 pr-3 align-top">{l.name}{mine && <span className="badge ml-1">You</span>}</td>
                  <td className="py-2">{l.can}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {user.level === "admin" ? (
        <p className="mt-4">You are an admin. <Link href="/admin/access">Manage access</Link></p>
      ) : (
        <section className="mt-4">
          <p>Need to do more? Ask an admin to raise your level.</p>
          <ul className="mt-2 list-disc pl-5">
            {admins.map((a) => <li key={a}><a href={`mailto:${a}`} className="break-all">{a}</a></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
