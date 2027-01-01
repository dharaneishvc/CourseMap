"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ admin }: { admin: boolean }) {
  const path = usePathname();
  const links = [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/programs", label: "Programs" },
    { href: "/admin/courses", label: "Courses" },
    ...(admin
      ? [{ href: "/admin/import", label: "Import / export" }, { href: "/admin/access", label: "Access" }, { href: "/admin/log", label: "Change log" }]
      : []),
  ];
  return (
    <nav aria-label="Admin" className="no-print -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:px-0">
      {links.map((l) => {
        const active = l.href === "/admin" ? path === "/admin" : path.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined} className="chip lg:justify-start lg:rounded-lg">
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
