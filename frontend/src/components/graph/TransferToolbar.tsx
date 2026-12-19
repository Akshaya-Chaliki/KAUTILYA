import React, { useId, useRef, useState } from "react";
import { ChevronDown, LogOut, SlidersHorizontal, X } from "lucide-react";
import { emptyFilters, filterError, type TrailFilters } from "./trailFilters";

const groups = {
  Amount: ["minimum", "maximum"],
  Date: ["start", "end"],
  Hops: ["hops"],
} as const;
type Panel = keyof typeof groups | "Exits";
const labels = {
  minimum: "Minimum (₹)", maximum: "Maximum (₹)", start: "From date",
  end: "Through date", hops: "Max hops from victim",
};
const notes = {
  Amount: "Amounts include both limits. Use whole rupees.",
  Date: "Both dates are included, using the date on the statement.",
  Hops: "One hop shows direct transfers from victims. Each additional hop follows another transfer.",
};

function chip(key: keyof TrailFilters, value: string) {
  switch (key) {
    case "minimum": return "≥ ₹" + Number(value).toLocaleString("en-IN");
    case "maximum": return "≤ ₹" + Number(value).toLocaleString("en-IN");
    case "start": return "From " + value;
    case "end": return "Through " + value;
    case "hops": return "Up to " + value + (value === "1" ? " hop" : " hops");
  }
}

interface Props {
  filters: TrailFilters;
  onChange: (filters: TrailFilters) => void;
  visible: number;
  total: number;
  exits: {id: string; label: string; channels: string}[];
  onSelectExit: (id: string) => void;
}

export function TransferToolbar({filters, onChange, visible, total, exits, onSelectExit}: Props) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const buttons = useRef<Partial<Record<Panel, HTMLButtonElement | null>>>({});
  const panelId = useId();
  const panelFilters = {...emptyFilters};
  if (panel && panel !== "Exits") {
    for (const key of groups[panel]) panelFilters[key] = filters[key];
  }
  const panelError = filterError(panelFilters);
  const error = panelError || filterError(filters);
  const active = (Object.keys(filters) as (keyof TrailFilters)[]).filter(k => filters[k] !== "");
  const close = () => {
    setPanel(null);
    (trigger.current ?? buttons.current.Amount)?.focus();
  };
  function toggle(name: Panel) {
    const open = name === panel;
    const applied = name !== "Exits" && groups[name].some(key => filters[key]);
    return <button type="button" key={name} aria-expanded={open} aria-controls={open ? panelId : undefined}
      ref={node => { buttons.current[name] = node; }}
      disabled={name === "Exits" && !exits.length}
      onClick={event => { trigger.current = event.currentTarget; setPanel(open ? null : name); }}
      className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 font-medium transition-colors disabled:opacity-50 ${open || applied
        ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)] text-[var(--violet)]"
        : "border-[var(--hairline)] hover:bg-[var(--surface-subtle)]"}`}>
      {name === "Exits" && <LogOut size={13} aria-hidden="true"/>}
      {name}{name === "Exits" && <span className="tabular-nums">{exits.length}</span>}
      <ChevronDown size={13} aria-hidden="true" className={open ? "rotate-180" : ""}/>
    </button>;
  }

  return <section aria-label="Filter transfers" onKeyDown={event => {
    if (panel && event.key === "Escape") { event.stopPropagation(); close(); }
  }} className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] text-xs text-[var(--ink)]">
    <div className="flex flex-wrap items-center gap-2 px-3 py-2">
      <span className="inline-flex items-center gap-2 font-semibold sm:mr-1">
        <SlidersHorizontal size={15} aria-hidden="true" className="text-[var(--ink-muted)]"/> Filters
      </span>
      <div className="order-last flex w-full flex-wrap items-center gap-1.5 sm:order-none sm:w-auto">
        {toggle("Amount")}{toggle("Date")}{toggle("Hops")}
      </div>
      <div className="ml-auto flex items-center gap-2 sm:gap-4">
        <span role="status" className="tabular-nums text-[var(--ink-muted)]">
          <strong className="text-[var(--ink)]">{visible}</strong> / {total} transfers
        </span>
        {toggle("Exits")}
      </div>
    </div>
    {panel && <div id={panelId} className="border-t border-[var(--hairline)] px-3 py-3">
      <div className="flex items-start gap-2">
        {panel === "Exits" ? <div className="flex flex-1 flex-wrap gap-2">
          {exits.map(exit => <button type="button" key={exit.id}
            className="rounded-lg border border-[var(--hairline)] px-3 py-2 hover:bg-[var(--surface-subtle)]"
            onClick={() => onSelectExit(exit.id)}>{exit.label} · {exit.channels}</button>)}
        </div> : <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-3">
            {groups[panel].map(key => <label key={key} className="w-full min-w-0 font-medium sm:w-48">
              {labels[key]}
              <input autoFocus={key === groups[panel][0]}
                aria-invalid={Boolean(panelError && filters[key])}
                aria-describedby={panelId + "-hint" + (Boolean(panelError && filters[key]) ? " " + panelId + "-error" : "")}
                type={panel === "Date" ? "date" : "number"} name={key} value={filters[key]}
                min={panel === "Date" ? undefined : key === "hops" ? 1 : 0} placeholder="Any"
                onChange={event => onChange({...filters, [key]:event.currentTarget.value})}
                className="mt-1 block w-full min-w-0 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-3 py-2 text-sm"/>
            </label>)}
          </div>
          <p id={panelId + "-hint"} className="mt-2 text-[var(--ink-muted)]">{notes[panel]} Case totals and scores stay unchanged.</p>
        </div>}
        <button type="button" aria-label="Close panel" onClick={close} className="rounded-lg p-2 hover:bg-[var(--surface-subtle)]">
          <X size={16}/>
        </button>
      </div>
    </div>}
    {active.length > 0 && <div className="flex flex-wrap items-center gap-2 border-t border-[var(--hairline)] px-3 py-2">
      {active.map(key => <button key={key} type="button" aria-label={"Remove " + labels[key]}
        onClick={() => {
          onChange({...filters, [key]: ""});
          // The focused chip disappears. Return to the control that can restore it.
          const group = key === "hops" ? "Hops" : key === "start" || key === "end" ? "Date" : "Amount";
          buttons.current[group]?.focus();
        }}
        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--violet-tint)] px-2.5 py-1.5 font-medium text-[var(--violet)]">
        {chip(key, filters[key])}<X size={13} aria-hidden="true"/>
      </button>)}
      <button type="button" className="px-1 py-1.5 font-semibold hover:underline"
        onClick={() => {onChange(emptyFilters); close();}}>Clear all</button>
    </div>}
    {(error || !visible) && <p id={panelId + "-error"} role="alert" className="px-3 pb-2 text-[var(--critical-text)]">
      {error || "No matching transfers. Widen the range or clear the filters."}
    </p>}
  </section>;
}
