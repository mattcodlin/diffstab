import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Copy,
  RotateCcw,
  Zap,
} from "lucide-react";
import {
  compute,
  DEFAULT_INPUTS,
  fmt,
  fmtInt,
  kGenLabel,
  kLabel,
  phasesUsedLabel,
  summaryText,
  type Inputs,
  type Phases,
  type Results,
} from "@/lib/calc";
import { PRESETS } from "@/lib/presets";
import { NameplatePanel } from "@/components/nameplate-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { NameplateFieldKey } from "@/lib/nameplate/types";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "diffstab-inputs-v1";

function parseNum(raw: string): number {
  if (raw.trim() === "" || raw === "-" || raw === ".") return Number.NaN;
  return Number(raw);
}

function parseOpt(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function Calculator() {
  const [inputs, setInputs] = useState<Inputs>(DEFAULT_INPUTS);
  const [copied, setCopied] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [plateKeys, setPlateKeys] = useState<Set<NameplateFieldKey>>(new Set());
  const [activePlate, setActivePlate] = useState<NameplateFieldKey | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Inputs>;
        setInputs({ ...DEFAULT_INPUTS, ...parsed });
      }
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs));
    } catch {
      /* ignore */
    }
  }, [inputs, hydrated]);

  const results = useMemo(() => compute(inputs), [inputs]);

  function patch(p: Partial<Inputs>) {
    setInputs((prev) => ({ ...prev, ...p }));
    setPlateKeys((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set(prev);
      let changed = false;
      for (const key of Object.keys(p)) {
        if (next.delete(key as NameplateFieldKey)) changed = true;
      }
      return changed ? next : prev;
    });
  }

  function applyPlate(p: Partial<Inputs>, keys: NameplateFieldKey[]) {
    setInputs((prev) => ({ ...prev, ...p }));
    setPlateKeys((prev) => {
      const next = new Set(prev);
      for (const key of keys) next.add(key);
      return next;
    });
    setActivePlate(keys[0] ?? null);
  }

  function clearPlate() {
    setPlateKeys(new Set());
    setActivePlate(null);
  }

  function plateMark(key: NameplateFieldKey) {
    return {
      plateKey: key,
      plate: plateKeys.has(key),
      active: activePlate === key,
      onActivate: () => setActivePlate(key),
    };
  }

  async function copySummary() {
    const text = summaryText(inputs, results);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <Header />

      <Hero results={results} inputs={inputs} />

      <NameplatePanel
        activeKey={activePlate}
        onActiveKey={setActivePlate}
        onApply={applyPlate}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-5">
          <Panel title="Transformer" kicker="01">
            <Field label="Name" {...plateMark("name")}>
              <Input
                value={inputs.name}
                onChange={(e) => patch({ name: e.target.value })}
                onFocus={() => setActivePlate("name")}
                className="font-sans"
                spellCheck={false}
              />
            </Field>

            <Field label="Preset">
              <select
                className={selectClass}
                value=""
                onChange={(e) => {
                  const p = PRESETS.find((x) => x.id === e.target.value);
                  if (p) {
                    setInputs(p.inputs);
                    clearPlate();
                  }
                }}
                aria-label="Load preset"
              >
                <option value="">Load a preset…</option>
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Phases" {...plateMark("phases")}>
              <Segmented
                value={String(inputs.phases)}
                options={[
                  { value: "1", label: "1-ph" },
                  { value: "2", label: "2-ph" },
                  { value: "3", label: "3-ph" },
                ]}
                onChange={(v) => patch({ phases: Number(v) as Phases })}
              />
            </Field>

            <NumField
              label="Rating"
              unit="MVA"
              value={inputs.ratingMva}
              onChange={(n) => patch({ ratingMva: n })}
              {...plateMark("ratingMva")}
            />
            <div className="grid grid-cols-2 gap-3">
              <NumField
                label="HV voltage"
                unit="kV"
                value={inputs.hvKv}
                onChange={(n) => patch({ hvKv: n })}
                {...plateMark("hvKv")}
              />
              <NumField
                label="LV voltage"
                unit="kV"
                value={inputs.lvKv}
                onChange={(n) => patch({ lvKv: n })}
                {...plateMark("lvKv")}
              />
            </div>
            <NumField
              label="Impedance"
              unit="%Z"
              value={inputs.percentZ}
              decimals={2}
              onChange={(n) => patch({ percentZ: n })}
              {...plateMark("percentZ")}
            />
            <div className="grid grid-cols-2 gap-3">
              <NumField
                label="HV CT"
                unit="/1 A"
                value={inputs.hvCt}
                onChange={(n) => patch({ hvCt: n })}
                {...plateMark("hvCt")}
              />
              <NumField
                label="LV CT"
                unit="/1 A"
                value={inputs.lvCt}
                onChange={(n) => patch({ lvCt: n })}
                {...plateMark("lvCt")}
              />
            </div>

            <p className="pt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-subtle">
              Optional current override
            </p>
            <div className="grid grid-cols-2 gap-3">
              <OptNumField
                label="HV current"
                unit="A"
                value={inputs.hvOverride}
                placeholder={fmt(results.hvRatedA)}
                onChange={(n) => patch({ hvOverride: n })}
              />
              <OptNumField
                label="LV current"
                unit="A"
                value={inputs.lvOverride}
                placeholder={fmt(results.lvRatedA)}
                onChange={(n) => patch({ lvOverride: n })}
              />
            </div>
          </Panel>

          <Panel title="Test source" kicker="02">
            <NumField
              label="Voltage"
              unit="V"
              value={inputs.vInj}
              onChange={(n) => patch({ vInj: n })}
            />
            <NumField
              label="Sizing margin"
              unit="%"
              value={inputs.marginPct}
              onChange={(n) => patch({ marginPct: n })}
            />
            <p className="text-xs leading-relaxed text-muted">
              {inputs.phases === 2
                ? "There is no 2-phase generator. Two phases of a 3-phase set feed the transformer. The nameplate is 3 × V × I — the third phase is idle, so the set is larger than the watts into the windings."
                : inputs.phases === 1
                  ? "One phase of a 3-phase set feeds the transformer. The nameplate is 3 × V × I, three times the watts into the winding."
                  : "All three phases of a 3-phase set are used. The nameplate is √3 × V × I."}
            </p>
          </Panel>

          <div className="flex gap-2">
            <Button
              variant="line"
              className="flex-1"
              onClick={() => {
                setInputs(DEFAULT_INPUTS);
                clearPlate();
              }}
            >
              <RotateCcw className="size-4" />
              Reset
            </Button>
            <Button variant="primary" className="flex-1" onClick={copySummary}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </aside>

        <div className="flex flex-col gap-4">
          <RatedStrip inputs={inputs} results={results} />

          <div className="grid gap-4 md:grid-cols-2">
            <DirectionCard
              title="Inject HV, short LV"
              kicker="03"
              injectLabel="HV injected"
              farLabel="LV short-circuit"
              injCtLabel="HV CT secondary"
              farCtLabel="LV CT secondary"
              dir={results.hvInject}
              active={results.governingDir === "hv"}
            />
            <DirectionCard
              title="Inject LV, short HV"
              kicker="04"
              injectLabel="LV injected"
              farLabel="HV short-circuit"
              injCtLabel="LV CT secondary"
              farCtLabel="HV CT secondary"
              dir={results.lvInject}
              active={results.governingDir === "lv"}
            />
          </div>

          <CompareNote inputs={inputs} results={results} />

          <Panel title="Method" kicker="05">
            <button
              type="button"
              className="flex h-11 w-full items-center justify-between rounded-sm border border-line bg-inset px-3 text-left text-sm text-fg"
              onClick={() => setNotesOpen((v) => !v)}
              aria-expanded={notesOpen}
            >
              Formulae and phase convention
              <span className="font-mono text-xs text-muted">
                {notesOpen ? "hide" : "show"}
              </span>
            </button>
            {notesOpen ? <Notes /> : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Header() {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div className="flex items-start gap-3">
        <Mark />
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-copper">
            Primary injection
          </p>
          <h1 className="font-sans text-3xl font-medium tracking-tight text-fg sm:text-4xl">
            DiffStab
          </h1>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
            Differential stability test — currents, CT secondaries and generator
            size for 1-, 2- and 3-phase transformers.
          </p>
        </div>
      </div>
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle">
        Through-fault · reduced voltage
      </p>
    </header>
  );
}

function Mark() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="mt-1 size-10 shrink-0"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="8" className="fill-raised" />
      <rect x="6" y="8" width="5" height="24" rx="1" className="fill-fg" />
      <rect x="29" y="8" width="5" height="24" rx="1" className="fill-fg" />
      <path
        d="M13 14c4 0 4 4 8 4s4-4 8-4"
        fill="none"
        className="stroke-copper"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M13 20c4 0 4 4 8 4s4-4 8-4"
        fill="none"
        className="stroke-teal"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M13 26c4 0 4 4 8 4s4-4 8-4"
        fill="none"
        className="stroke-copper"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Hero({ results, inputs }: { results: Results; inputs: Inputs }) {
  const dir =
    results.governingDir === "lv" ? "LV inject / HV short" : "HV inject / LV short";
  return (
    <section className="rounded-lg border border-line bg-surface shadow-panel">
      <div className="grid gap-0 md:grid-cols-[minmax(0,1.5fr)_minmax(16rem,1fr)]">
        <div className="flex min-w-0 flex-col justify-between gap-6 p-5 sm:p-7">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
              Governing generator
            </p>
            <p className="mt-2 font-mono text-5xl font-medium leading-none tabular-nums text-copper sm:text-6xl">
              {fmt(results.governingKva, 2)}
              <span className="ml-3 align-[0.15em] font-mono text-sm font-medium uppercase tracking-[0.18em] text-muted">
                kVA
              </span>
            </p>
            <p className="mt-3 text-sm text-fg">
              {dir}
              <span className="text-muted">
                {" "}
                · {inputs.phases}-phase · {phasesUsedLabel(inputs.phases)}
              </span>
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Stat label="k (current)" value={kLabel(inputs.phases)} />
            <Stat label="k (generator)" value={kGenLabel(inputs.phases)} />
            <Stat
              label="Into the winding"
              value={`${fmt(results.governingOutKva, 2)} kVA`}
            />
          </dl>
        </div>
        <div className="flex flex-col justify-center gap-4 border-t border-line bg-raised/50 p-5 sm:p-7 md:border-l md:border-t-0">
          <div className="flex items-start gap-3">
            <Zap className="mt-0.5 size-4 text-teal" />
            <p className="text-sm leading-relaxed text-muted">
              Size the set to at least the governing figure. LV injection almost
              always governs — lower %Zv, higher current.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Mini
              label="LV-inject gen"
              value={`${fmt(results.lvInject.generatorKva, 2)} kVA`}
              hot={results.governingDir === "lv"}
            />
            <Mini
              label="HV-inject gen"
              value={`${fmt(results.hvInject.generatorKva, 2)} kVA`}
              hot={results.governingDir === "hv"}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function RatedStrip({ inputs, results }: { inputs: Inputs; results: Results }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Chip
        label="HV rated"
        value={`${fmt(results.hvRatedA)} A`}
        hint={`S / (${kLabel(inputs.phases)} × V)`}
      />
      <Chip
        label="LV rated"
        value={`${fmt(results.lvRatedA)} A`}
        hint={
          results.lvUsedA !== results.lvRatedA ? "overridden" : "from nameplate"
        }
      />
      <Chip
        label="%Zv HV"
        value={`${fmtInt(results.hvInject.zvVolts)} V`}
        hint="%Z × V_HV"
      />
      <Chip
        label="%Zv LV"
        value={`${fmtInt(results.lvInject.zvVolts)} V`}
        hint="%Z × V_LV"
      />
    </div>
  );
}

function DirectionCard({
  title,
  kicker,
  injectLabel,
  farLabel,
  injCtLabel,
  farCtLabel,
  dir,
  active,
}: {
  title: string;
  kicker: string;
  injectLabel: string;
  farLabel: string;
  injCtLabel: string;
  farCtLabel: string;
  dir: Results["hvInject"];
  active: boolean;
}) {
  return (
    <section
      className={cn(
        "rounded-lg border bg-surface p-5 shadow-panel",
        active ? "border-copper/50" : "border-line",
      )}
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-subtle">
            {kicker}
          </p>
          <h2 className="text-base font-medium tracking-tight">{title}</h2>
        </div>
        {active ? (
          <span className="rounded-full border border-copper/40 bg-copper-dim px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-copper">
            Governs
          </span>
        ) : null}
      </div>
      <dl className="flex flex-col gap-2.5">
        <Row label="%Zv" value={`${fmtInt(dir.zvVolts)} V`} />
        <Row label={injectLabel} value={`${fmt(dir.injectedA)} A`} strong />
        <Row label={farLabel} value={`${fmt(dir.farSideA)} A`} />
        <Row label={injCtLabel} value={`${fmt(dir.injCtMa)} mA`} />
        <Row label={farCtLabel} value={`${fmt(dir.farCtMa)} mA`} />
        <div className="my-1 h-px bg-line" />
        <Row label="Into the winding" value={`${fmt(dir.outputKva, 2)} kVA`} />
        <Row
          label="Generator rating"
          value={`${fmt(dir.generatorKva, 2)} kVA`}
          strong
          accent={active}
        />
      </dl>
    </section>
  );
}

function CompareNote({ inputs, results }: { inputs: Inputs; results: Results }) {
  return (
    <p className="rounded-md border border-line bg-raised/40 px-4 py-3 text-sm leading-relaxed text-muted">
      Rated current uses I = S / (k × V) with k = {kLabel(inputs.phases)}. The
      generator is always 3-phase — {phasesUsedLabel(inputs.phases).toLowerCase()}.
      Winding power for a given MVA and %Z does not depend on phase count. With
      a phase left unused, the 3-phase nameplate is larger than that power. Used
      HV{" "}
      <span className="font-mono text-fg">{fmt(results.hvUsedA)} A</span>, LV{" "}
      <span className="font-mono text-fg">{fmt(results.lvUsedA)} A</span>.
    </p>
  );
}

function Notes() {
  return (
    <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted">
      <p>
        <span className="text-fg">1-phase</span> I = S / V, P = V × I.{" "}
        <span className="text-fg">2-phase</span> I = S / (2V), P = 2 × V × I
        (90° four-wire). <span className="text-fg">3-phase</span> I = S / (√3 V),
        P = √3 × V × I.
      </p>
      <p>
        Two-wire two-phase is electrically 1-phase — set phases to 1. %Zv = (%Z /
        100) × V_winding. Current scales linearly: I_inj = I_rated × V_inj /
        %Zv. Assumes balanced excitation of all phases of the injected winding.
      </p>
      <p>
        The generator is always 3-phase. A 1-phase transformer uses one phase of
        it and a 2-phase transformer uses two. Nameplate is 3 × V × I either
        way. A 3-phase transformer uses all three phases, √3 × V × I.
      </p>
    </div>
  );
}

function Panel({
  title,
  kicker,
  children,
}: {
  title: string;
  kicker: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4 shadow-panel sm:p-5">
      <div className="mb-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-subtle">
          {kicker}
        </p>
        <h2 className="text-base font-medium tracking-tight">{title}</h2>
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Field({
  label,
  children,
  plateKey,
  plate,
  active,
  onActivate,
}: {
  label: string;
  children: ReactNode;
  plateKey?: string;
  plate?: boolean;
  active?: boolean;
  onActivate?: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5" data-plate-field={plateKey}>
      <span className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
          {label}
        </span>
        {plate ? (
          <button
            type="button"
            className="font-mono text-[10px] uppercase tracking-[0.14em] text-teal"
            onClick={onActivate}
          >
            from plate
          </button>
        ) : null}
      </span>
      <div
        className={cn(
          active && "rounded-sm ring-2 ring-teal/80",
          plate && !active && "rounded-sm ring-1 ring-teal/40",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function NumField({
  label,
  unit,
  value,
  decimals,
  onChange,
  plateKey,
  plate,
  active,
  onActivate,
}: {
  label: string;
  unit: string;
  value: number;
  decimals?: number;
  onChange: (n: number) => void;
  plateKey?: string;
  plate?: boolean;
  active?: boolean;
  onActivate?: () => void;
}) {
  const [text, setText] = useState(() => draftOf(value, decimals));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(draftOf(value, decimals));
  }, [value, decimals]);

  return (
    <Field label={label} plateKey={plateKey} plate={plate} active={active} onActivate={onActivate}>
      <div className="relative">
        <Input
          type="text"
          inputMode="decimal"
          value={text}
          className="pr-14"
          onFocus={() => {
            focused.current = true;
            onActivate?.();
          }}
          onBlur={() => {
            focused.current = false;
            const n = parseNum(text);
            if (Number.isFinite(n)) {
              onChange(n);
              setText(draftOf(n, decimals));
            } else {
              setText(draftOf(value, decimals));
            }
          }}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw !== "" && !/^\d*\.?\d*$/.test(raw)) return;
            setText(raw);
            const n = parseNum(raw);
            if (Number.isFinite(n)) onChange(n);
          }}
          aria-label={label}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-[11px] uppercase tracking-wider text-subtle">
          {unit}
        </span>
      </div>
    </Field>
  );
}

function draftOf(value: number, decimals?: number): string {
  if (!Number.isFinite(value)) return "";
  if (decimals == null) return String(value);
  const raw = String(value);
  const frac = raw.includes(".") ? (raw.split(".")[1]?.length ?? 0) : 0;
  return value.toFixed(Math.max(decimals, frac));
}

function OptNumField({
  label,
  unit,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  unit: string;
  value: number | null;
  placeholder: string;
  onChange: (n: number | null) => void;
}) {
  return (
    <Field label={label}>
      <div className="relative">
        <Input
          type="text"
          inputMode="decimal"
          value={value == null ? "" : String(value)}
          placeholder={placeholder}
          onChange={(e) => onChange(parseOpt(e.target.value))}
          aria-label={label}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-[11px] uppercase tracking-wider text-subtle">
          {unit}
        </span>
      </div>
    </Field>
  );
}

function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div
      role="radiogroup"
      className="grid grid-cols-3 gap-1 rounded-sm border border-line bg-inset p-1"
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-9 rounded-xs text-sm font-medium transition-colors duration-150",
              on
                ? "bg-raised text-fg shadow-panel"
                : "text-muted hover:text-fg",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
        {label}
      </dt>
      <dd className="mt-1 font-mono text-sm tabular-nums text-fg">{value}</dd>
    </div>
  );
}

function Mini({
  label,
  value,
  hot,
}: {
  label: string;
  value: string;
  hot: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-sm border px-3 py-2.5",
        hot ? "border-copper/40 bg-copper-dim" : "border-line bg-inset",
      )}
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 font-mono text-sm tabular-nums",
          hot ? "text-copper" : "text-fg",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function Chip({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
        {label}
      </p>
      <p className="mt-1 font-mono text-base tabular-nums text-fg">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted">{hint}</p>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  accent,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd
        className={cn(
          "font-mono tabular-nums",
          accent
            ? "text-base font-medium text-copper"
            : strong
              ? "text-sm font-medium text-fg"
              : "text-sm text-fg",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

const selectClass =
  "h-11 w-full rounded-sm border border-line bg-inset px-3 text-sm text-fg focus:border-copper/60 focus:outline-none focus:ring-2 focus:ring-copper/30";
