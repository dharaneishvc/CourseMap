"use client";

import { useState, type ReactNode } from "react";
import { fmtNum, marksRatio, marksTotal } from "@/lib/rules";
import type { Details } from "@/lib/types";

type Unit = NonNullable<Details["units"]>[number];
/** Each outcome carries its own CO-PO row here, so renaming, moving or removing one cannot mix up the others. */
type Outcome = NonNullable<Details["outcomes"]>[number] & { po: Record<string, number> };
type Mark = NonNullable<Details["marks"]>[number];
type Extra = NonNullable<Details["extra"]>[number];

const defaultPo = Array.from({ length: 12 }, (_, i) => `PO${i + 1}`);

/** Every detail part of a course, edited on the page and saved as one hidden JSON field with the course form. */
export function DetailsEditor({ initial, lockMarks, disabled }: { initial: Details; lockMarks: boolean; disabled: boolean }) {
  const [objectives, setObjectives] = useState<string[]>(initial.objectives ?? []);
  const [units, setUnits] = useState<Unit[]>(initial.units ?? []);
  const [outcomes, setOutcomes] = useState<Outcome[]>(() => (initial.outcomes ?? []).map((o) => ({ ...o, po: initial.copo?.[o.code] ?? {} })));
  const [poCols, setPoCols] = useState<string[]>(() => {
    const used = new Set(Object.values(initial.copo ?? {}).flatMap((r) => Object.keys(r)));
    return [...defaultPo, ...[...used].filter((k) => !defaultPo.includes(k)).sort()];
  });
  const [marks, setMarks] = useState<Mark[]>(initial.marks ?? []);
  const [textbooks, setTextbooks] = useState<string[]>(initial.textbooks ?? []);
  const [references, setReferences] = useState<string[]>(initial.references ?? []);
  const [extra, setExtra] = useState<Extra[]>(initial.extra ?? []);
  const [newCol, setNewCol] = useState("");

  const copo = Object.fromEntries(outcomes.filter((o) => o.code.trim()).map((o) => [o.code.trim(), o.po]));
  const json = JSON.stringify({ objectives, units, outcomes, copo, marks, textbooks, references, extra });
  const total = marksTotal(marks);

  return (
    <>
    <input type="hidden" name="details" value={json} />
    <fieldset disabled={disabled} className="space-y-6">

      <Part title="Objectives">
        <TextList items={objectives} onChange={setObjectives} add="Add objective" rows={2} max={1000} />
      </Part>

      <Part title="Units" hint="Content takes Markdown: - lists, **bold**.">
        <ul className="space-y-3">
          {units.map((u, i) => (
            <li key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[5rem_1fr_6rem_auto]">
              <input className="input" type="number" min="0" max="99" value={u.no} aria-label="Unit number" onChange={(e) => setUnits(upd(units, i, { no: Number(e.target.value) }))} />
              <input className="input" value={u.title} maxLength={300} placeholder="Unit title" aria-label="Unit title" onChange={(e) => setUnits(upd(units, i, { title: e.target.value }))} />
              <input className="input" type="number" min="0" max="500" step="any" value={u.hours ?? ""} placeholder="Hours" aria-label="Hours"
                onChange={(e) => setUnits(upd(units, i, { hours: e.target.value === "" ? null : Number(e.target.value) }))} />
              <RowButtons list={units} i={i} set={setUnits} />
              <textarea className="input sm:col-span-4" rows={3} value={u.content} maxLength={10000} placeholder="Topics" aria-label="Unit content"
                onChange={(e) => setUnits(upd(units, i, { content: e.target.value }))} />
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-sm mt-2" onClick={() => setUnits([...units, { no: units.length + 1, title: "", content: "", hours: null }])}>+ Add unit</button>
      </Part>

      <Part title="Course outcomes" hint="Level is optional, e.g. Apply or L3.">
        <ul className="space-y-2">
          {outcomes.map((o, i) => (
            <li key={i} className="grid gap-2 sm:grid-cols-[6rem_1fr_7rem_auto]">
              <input className="input" value={o.code} maxLength={20} aria-label="Outcome code" onChange={(e) => setOutcomes(upd(outcomes, i, { code: e.target.value }))} />
              <textarea className="input min-h-10" rows={1} value={o.text} maxLength={1000} placeholder="Students will be able to…" aria-label="Outcome text"
                onChange={(e) => setOutcomes(upd(outcomes, i, { text: e.target.value }))} />
              <input className="input" value={o.level ?? ""} maxLength={40} placeholder="Level" aria-label="Level" onChange={(e) => setOutcomes(upd(outcomes, i, { level: e.target.value }))} />
              <RowButtons list={outcomes} i={i} set={setOutcomes} />
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-sm mt-2" onClick={() => setOutcomes([...outcomes, { code: `CO${outcomes.length + 1}`, text: "", level: "", po: {} }])}>+ Add outcome</button>
      </Part>

      {Object.keys(copo).length > 0 && (
        <Part title="CO-PO mapping" hint="0 or empty means no link; 1 low, 2 medium, 3 high.">
          <div className="table-wrap">
            <table className="table text-center">
              <thead><tr><th className="text-left">CO</th>{poCols.map((c) => <th key={c} className="px-1">{c}</th>)}</tr></thead>
              <tbody>
                {outcomes.map((o, i) => o.code.trim() && (
                  <tr key={i}>
                    <th className="text-left">{o.code}</th>
                    {poCols.map((po) => (
                      <td key={po} className="px-1">
                        <select className="input min-h-8 w-12 px-1 py-0" aria-label={`${o.code} to ${po}`} value={o.po[po] ?? 0}
                          onChange={(e) => setOutcomes(upd(outcomes, i, { po: { ...o.po, [po]: Number(e.target.value) } }))}>
                          <option value={0}>·</option><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
                        </select>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input className="input w-32 uppercase" value={newCol} maxLength={20} placeholder="PSO1" aria-label="New column" onChange={(e) => setNewCol(e.target.value)} />
            <button type="button" className="btn btn-sm" onClick={() => {
              const c = newCol.trim().toUpperCase();
              if (c && !poCols.includes(c)) setPoCols([...poCols, c]);
              setNewCol("");
            }}>+ Add column</button>
          </div>
        </Part>
      )}

      <Part title="Marks" id="marks" hint={lockMarks ? "Locked on a published course. Copy it as a new course to change marks." : "Internal and external parts. They should add up to 100."}>
        <fieldset disabled={lockMarks}>
          <ul className="space-y-2">
            {marks.map((m, i) => (
              <li key={i} className="grid grid-cols-[1fr_7rem] gap-2 sm:grid-cols-[1fr_8rem_6rem_1fr_auto]">
                <input className="input col-span-2 sm:col-span-1" value={m.name} maxLength={100} placeholder="Mid-term exam" aria-label="Name" onChange={(e) => setMarks(upd(marks, i, { name: e.target.value }))} />
                <select className="input" value={m.side} aria-label="Internal or external" onChange={(e) => setMarks(upd(marks, i, { side: e.target.value as Mark["side"] }))}>
                  <option value="internal">Internal</option><option value="external">External</option>
                </select>
                <input className="input" type="number" min="0" max="100" step="any" value={m.weight} aria-label="Marks" onChange={(e) => setMarks(upd(marks, i, { weight: Number(e.target.value) }))} />
                <input className="input col-span-2 sm:col-span-1" value={m.note ?? ""} maxLength={200} placeholder="Note (optional)" aria-label="Note" onChange={(e) => setMarks(upd(marks, i, { note: e.target.value }))} />
                <RowButtons list={marks} i={i} set={setMarks} />
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-sm" onClick={() => setMarks([...marks, { name: "", side: marks.length ? "internal" : "external", weight: 0, note: "" }])}>+ Add part</button>
            {marks.length > 0 && (
              <span className={`text-sm ${total === 100 ? "text-ok" : "text-warn"}`} role="status">
                Total {fmtNum(total)}{total !== 100 && " (should be 100)"} · Internal:External {marksRatio(marks)}
              </span>
            )}
          </div>
        </fieldset>
      </Part>

      <Part title="Textbooks"><TextList items={textbooks} onChange={setTextbooks} add="Add textbook" max={500} /></Part>
      <Part title="References"><TextList items={references} onChange={setReferences} add="Add reference" max={500} /></Part>

      <Part title="Extra sections" hint="Anything else: lab experiments, software, mode of delivery. Markdown.">
        <ul className="space-y-3">
          {extra.map((x, i) => (
            <li key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_auto]">
              <input className="input" value={x.title} maxLength={200} placeholder="Section title" aria-label="Section title" onChange={(e) => setExtra(upd(extra, i, { title: e.target.value }))} />
              <RowButtons list={extra} i={i} set={setExtra} />
              <textarea className="input sm:col-span-2" rows={4} value={x.content} maxLength={20000} aria-label="Section content" onChange={(e) => setExtra(upd(extra, i, { content: e.target.value }))} />
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-sm mt-2" onClick={() => setExtra([...extra, { title: "", content: "" }])}>+ Add section</button>
      </Part>
    </fieldset>
    </>
  );
}

function upd<T>(list: T[], i: number, patch: Partial<T>): T[] {
  return list.map((x, j) => (j === i ? { ...x, ...patch } : x));
}

function Part({ title, hint, id, children }: { title: string; hint?: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className={id ? "scroll-mt-24" : undefined}>
      <h3 className="font-medium">{title}</h3>
      {hint && <p className="hint mb-2">{hint}</p>}
      <div className={hint ? "" : "mt-2"}>{children}</div>
    </section>
  );
}

function RowButtons<T>({ list, i, set }: { list: T[]; i: number; set: (l: T[]) => void }) {
  const move = (to: number) => {
    if (to < 0 || to >= list.length) return;
    const next = [...list];
    [next[i], next[to]] = [next[to], next[i]];
    set(next);
  };
  return (
    <div className="flex gap-1 self-start">
      <button type="button" className="btn btn-sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i - 1)}>↑</button>
      <button type="button" className="btn btn-sm" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i + 1)}>↓</button>
      <button type="button" className="btn btn-sm" aria-label="Remove" onClick={() => set(list.filter((_, j) => j !== i))}>✕</button>
    </div>
  );
}

function TextList({ items, onChange, add, rows = 1, max }: { items: string[]; onChange: (l: string[]) => void; add: string; rows?: number; max: number }) {
  return (
    <>
      <ul className="space-y-2">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2">
            <textarea className="input min-h-10" rows={rows} value={s} maxLength={max} aria-label={`${add.replace("Add ", "")} ${i + 1}`}
              onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
            <RowButtons list={items} i={i} set={onChange} />
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-sm mt-2" onClick={() => onChange([...items, ""])}>+ {add}</button>
    </>
  );
}
