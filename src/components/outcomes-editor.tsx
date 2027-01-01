"use client";

import { useState } from "react";
import { ActionForm, Submit, type Action } from "./form";
import type { ProgramOutcomes } from "@/lib/types";

type Item = { code: string; text: string };
const lists = [
  { key: "peo", title: "Program educational objectives (PEO)", prefix: "PEO" },
  { key: "po", title: "Program outcomes (PO)", prefix: "PO" },
  { key: "pso", title: "Program specific outcomes (PSO)", prefix: "PSO" },
] as const;

/** PEO, PO and PSO lists of a program. Saved together as one JSON value. */
export function OutcomesEditor({ id, initial, version, action, disabled }: { id: number; initial: ProgramOutcomes; version: string; action: Action; disabled: boolean }) {
  const [data, setData] = useState<ProgramOutcomes>({ peo: initial?.peo ?? [], po: initial?.po ?? [], pso: initial?.pso ?? [] });
  const set = (key: keyof typeof data, i: number, patch: Partial<Item>) =>
    setData((d) => ({ ...d, [key]: d[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const move = (key: keyof typeof data, from: number, to: number) =>
    setData((d) => {
      const list = [...d[key]];
      [list[from], list[to]] = [list[to], list[from]];
      return { ...d, [key]: list };
    });

  return (
    <ActionForm action={action} version={version} className="space-y-5">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="json" value={JSON.stringify(data)} />
      <fieldset disabled={disabled} className="space-y-5">
        {lists.map((l) => (
          <div key={l.key}>
            <h3 className="mb-2 font-medium">{l.title}</h3>
            <ul className="space-y-2">
              {data[l.key].map((it, i) => (
                <li key={i} className="flex gap-2">
                  <input className="input w-20 shrink-0" value={it.code} maxLength={20} aria-label="Code" onChange={(e) => set(l.key, i, { code: e.target.value })} />
                  <textarea className="input min-h-10" rows={2} value={it.text} maxLength={2000} aria-label="Text" onChange={(e) => set(l.key, i, { text: e.target.value })} />
                  <div className="flex shrink-0 flex-col gap-1 self-start sm:flex-row">
                    <button type="button" className="btn btn-sm" aria-label={`Move ${it.code} up`} disabled={i === 0} onClick={() => move(l.key, i, i - 1)}>↑</button>
                    <button type="button" className="btn btn-sm" aria-label={`Move ${it.code} down`} disabled={i === data[l.key].length - 1} onClick={() => move(l.key, i, i + 1)}>↓</button>
                    <button type="button" className="btn btn-sm" aria-label={`Remove ${it.code}`}
                      onClick={() => setData((d) => ({ ...d, [l.key]: d[l.key].filter((_, j) => j !== i) }))}>✕</button>
                  </div>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-sm mt-2"
              onClick={() => setData((d) => ({ ...d, [l.key]: [...d[l.key], { code: `${l.prefix}${d[l.key].length + 1}`, text: "" }] }))}>
              + Add {l.prefix}
            </button>
          </div>
        ))}
        <Submit>Save outcomes</Submit>
      </fieldset>
    </ActionForm>
  );
}
