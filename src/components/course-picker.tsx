"use client";

import { useEffect, useId, useRef, useState } from "react";
import { draftLabel } from "@/lib/rules";

/** Type a course code or part of a title; suggestions come from the server. The code is what gets saved. */
export function CoursePicker({ name = "code", placeholder = "23CS202 or Data Structures", required, defaultValue }: {
  name?: string; placeholder?: string; required?: boolean; defaultValue?: string;
}) {
  const id = useId();
  const [q, setQ] = useState(defaultValue ?? "");
  const [list, setList] = useState<{ code: string; title: string; status: string }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = input.current?.form;
    const clear = () => setQ("");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  useEffect(() => {
    clearTimeout(timer.current);
    const term = q.trim();
    if (term.length < 2) return;
    const ctl = new AbortController();
    timer.current = setTimeout(() => {
      fetch(`/api/courses?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then(setList)
        .catch(() => {});
    }, 200);
    return () => { clearTimeout(timer.current); ctl.abort(); };
  }, [q]);

  return (
    <>
      <input
        ref={input}
        className="input uppercase" name={name} list={id} value={q} required={required} placeholder={placeholder}
        autoComplete="off" maxLength={60} onChange={(e) => setQ(e.target.value)}
      />
      <datalist id={id}>
        {list.map((c) => <option key={c.code} value={c.code}>{`${c.title}${draftLabel(c.status) ? ` (${draftLabel(c.status).toLowerCase()})` : ""}`}</option>)}
      </datalist>
    </>
  );
}
