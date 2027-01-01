import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin-nav";
import { requireEditor } from "@/server/session";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireEditor();
  return (
    <div className="grid gap-6 lg:grid-cols-[11rem_1fr]">
      <AdminNav admin={user.level === "admin"} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
