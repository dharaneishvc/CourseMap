"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/** "I joined in" picks the syllabus that applies to that joining year (LLD 7.2). */
export function JoinedSelect({ base, years, current }: { base: string; years: number[]; current: number }) {
  const router = useRouter();
  const now = new Date().getFullYear();
  const options = Array.from(new Set([...years, ...Array.from({ length: Math.max(0, now - Math.min(...years) + 1) }, (_, i) => now - i)]))
    .filter((y) => y >= Math.min(...years) && y <= now + 1)
    .sort((a, b) => b - a);
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span>I joined in</span>
      <select
        className="input w-auto py-1"
        defaultValue={current}
        onChange={(e) => router.push(`/programs/${base}?joined=${e.target.value}`)}
      >
        {options.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
}

export function PrintButton() {
  return <button type="button" className="btn btn-sm" onClick={() => window.print()}>Print</button>;
}

/** Curriculum PDF and Full syllabus PDF buttons: show "Preparing…" until the page arrives. */
export function PdfLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} prefetch={false} className="btn btn-sm">
      <PdfLinkLabel>{children}</PdfLinkLabel>
    </Link>
  );
}

function PdfLinkLabel({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return children;
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" />
      Preparing…
    </span>
  );
}

/** On the curriculum and full syllabus pages: opens the print window once the page (and its logo) has loaded, and again on a click. */
export function SavePdf() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => { timer = setTimeout(() => window.print(), 300); };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => { clearTimeout(timer); window.removeEventListener("load", go); };
  }, []);
  return <button type="button" className="btn btn-sm btn-primary" onClick={() => window.print()}>Save as PDF</button>;
}

/** Also clears pages saved for offline use, so drafts do not stay on a shared phone. */
export function SignOutButton({ title }: { title: string }) {
  return (
    <button className="btn btn-sm" title={title} onClick={() => navigator.serviceWorker?.controller?.postMessage("clear")}>
      Sign out
    </button>
  );
}

/** The header's account menu. Closes after moving to another page or clicking outside it. */
export function AccountMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => { if (ref.current) ref.current.open = false; }, [path]);
  useEffect(() => {
    const close = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <details ref={ref} className="relative">
      <summary className="btn btn-sm max-w-40 cursor-pointer list-none truncate [&::-webkit-details-marker]:hidden" aria-label={`Account: ${label}`}>
        {label}
      </summary>
      <div className="absolute right-0 z-40 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-panel p-3 text-sm shadow-lg">
        {children}
      </div>
    </details>
  );
}