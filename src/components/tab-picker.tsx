"use client";

import { useRef, useState } from "react";

type Tabs = { id: number; title: string }[];

/** A program first, then one of its tabs. A list of every tab of every program would make the page many times heavier. */
export function TabPicker({ programs, load }: { programs: string[]; load: (code: string) => Promise<Tabs> }) {
  const [tabs, setTabs] = useState<Tabs>([]);
  const chosen = useRef("");

  async function choose(code: string) {
    chosen.current = code;
    setTabs([]);
    const found = await load(code).catch(() => []);
    if (chosen.current === code) setTabs(found);
  }

  return (
    <>
      <select className="input" required defaultValue="" aria-label="Program to copy from" onChange={(e) => void choose(e.target.value)}>
        <option value="" disabled>Choose a program…</option>
        {programs.map((code) => <option key={code}>{code}</option>)}
      </select>
      <select name="source_tab_id" className="input" required defaultValue="" aria-label="Tab to copy" disabled={!tabs.length} key={tabs[0]?.id}>
        <option value="" disabled>Choose a tab…</option>
        {tabs.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select>
    </>
  );
}
