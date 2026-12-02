import {
  fmt,
  kGenLabel,
  kLabel,
  phasesUsedLabel,
  type Inputs,
  type Phases,
  type Results,
} from "./calc";

export interface ExportRow {
  section: string;
  parameter: string;
  value: string | number;
  unit: string;
  notes: string;
  /** Excel number format. Applied only when value is a number. */
  numFmt?: string;
}

const FMT_A = "0.000";
const FMT_KVA = "0.00";
const FMT_V = "#,##0";
const FMT_INT = "0";

const HEADERS = ["Section", "Parameter", "Value", "Unit", "Notes"] as const;

function n(value: number, numFmt: string): Pick<ExportRow, "value" | "numFmt"> {
  if (!Number.isFinite(value)) return { value: "" };
  return { value, numFmt };
}

function directionLabel(dir: Results["governingDir"]): string {
  return dir === "lv" ? "LV inject / HV short" : "HV inject / LV short";
}

function factorText(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  if (Math.abs(value - rounded) < 1e-9) return String(rounded);
  return value.toFixed(6);
}

function sourceNote(phases: Phases): string {
  if (phases === 2) {
    return "There is no 2-phase generator. Two phases of a 3-phase set feed the transformer. The nameplate is 3 × V × I — the third phase is idle, so the set is larger than the watts into the windings.";
  }
  if (phases === 1) {
    return "One phase of a 3-phase set feeds the transformer. The nameplate is 3 × V × I, three times the watts into the winding.";
  }
  return "All three phases of a 3-phase set are used. The nameplate is √3 × V × I.";
}

function inputSection(inputs: Inputs, results: Results): ExportRow[] {
  const hvOverride = inputs.hvOverride;
  const lvOverride = inputs.lvOverride;
  return [
    {
      section: "Inputs",
      parameter: "Name",
      value: inputs.name.trim() || "unnamed transformer",
      unit: "",
      notes: "Transformer under test.",
    },
    {
      section: "Inputs",
      parameter: "Phases",
      value: Number.isFinite(inputs.phases) ? inputs.phases : "",
      unit: "",
      notes: `${inputs.phases}-phase. ${phasesUsedLabel(inputs.phases)}.`,
      numFmt: FMT_INT,
    },
    {
      section: "Inputs",
      parameter: "Rating",
      ...n(inputs.ratingMva, "0.00"),
      unit: "MVA",
      notes: "Nameplate rating.",
    },
    {
      section: "Inputs",
      parameter: "HV voltage",
      ...n(inputs.hvKv, "0.00"),
      unit: "kV",
      notes: "",
    },
    {
      section: "Inputs",
      parameter: "LV voltage",
      ...n(inputs.lvKv, "0.00"),
      unit: "kV",
      notes: "",
    },
    {
      section: "Inputs",
      parameter: "Impedance",
      ...n(inputs.percentZ, "0.00"),
      unit: "%Z",
      notes: "",
    },
    {
      section: "Inputs",
      parameter: "HV CT",
      ...n(inputs.hvCt, FMT_INT),
      unit: "/1 A",
      notes: "Primary amps for a 1 A secondary.",
    },
    {
      section: "Inputs",
      parameter: "LV CT",
      ...n(inputs.lvCt, FMT_INT),
      unit: "/1 A",
      notes: "Primary amps for a 1 A secondary.",
    },
    {
      section: "Inputs",
      parameter: "HV current override",
      ...(hvOverride == null ? { value: "" } : n(hvOverride, FMT_A)),
      unit: "A",
      notes:
        hvOverride == null
          ? "Blank — the nameplate HV current is used."
          : "Replaces the nameplate HV current.",
    },
    {
      section: "Inputs",
      parameter: "LV current override",
      ...(lvOverride == null ? { value: "" } : n(lvOverride, FMT_A)),
      unit: "A",
      notes:
        lvOverride == null
          ? "Blank — the nameplate LV current is used."
          : "Replaces the nameplate LV current.",
    },
    {
      section: "Inputs",
      parameter: "Injection voltage",
      ...n(inputs.vInj, FMT_INT),
      unit: "V",
      notes: "Reduced voltage applied to the injected winding.",
    },
    {
      section: "Inputs",
      parameter: "Sizing margin",
      ...n(inputs.marginPct, "0.00"),
      unit: "%",
      notes: `Applied to the generator nameplate only. ${sourceNote(inputs.phases)}`,
    },
  ];
}

function governingSection(inputs: Inputs, results: Results): ExportRow[] {
  return [
    {
      section: "Governing",
      parameter: "Generator rating",
      ...n(results.governingKva, FMT_KVA),
      unit: "kVA",
      notes: `Size the set to at least this figure. Direction: ${directionLabel(results.governingDir)}.`,
    },
    {
      section: "Governing",
      parameter: "Direction",
      value: directionLabel(results.governingDir),
      unit: "",
      notes: phasesUsedLabel(inputs.phases),
    },
    {
      section: "Governing",
      parameter: "Phases",
      value: `${inputs.phases}-phase`,
      unit: "",
      notes: "",
    },
    {
      section: "Governing",
      parameter: "k (current)",
      value: kLabel(inputs.phases),
      unit: "",
      notes: `Numeric factor ${factorText(results.k)}. Rated current I = S / (k × V).`,
    },
    {
      section: "Governing",
      parameter: "k (generator)",
      value: kGenLabel(inputs.phases),
      unit: "",
      notes: `Numeric factor ${factorText(results.kGen)}. Nameplate uses k_gen × V × I. ${sourceNote(inputs.phases)}`,
    },
    {
      section: "Governing",
      parameter: "Into the winding",
      ...n(results.governingOutKva, FMT_KVA),
      unit: "kVA",
      notes: "Winding power for the governing direction, before the sizing margin.",
    },
    {
      section: "Governing",
      parameter: "LV-inject generator",
      ...n(results.lvInject.generatorKva, FMT_KVA),
      unit: "kVA",
      notes: results.governingDir === "lv" ? "Governs." : "",
    },
    {
      section: "Governing",
      parameter: "HV-inject generator",
      ...n(results.hvInject.generatorKva, FMT_KVA),
      unit: "kVA",
      notes: results.governingDir === "hv" ? "Governs." : "",
    },
  ];
}

function ratedSection(inputs: Inputs, results: Results): ExportRow[] {
  return [
    {
      section: "Rated",
      parameter: "HV rated current",
      ...n(results.hvRatedA, FMT_A),
      unit: "A",
      notes: `S / (${kLabel(inputs.phases)} × V_HV).${
        inputs.hvOverride == null
          ? ""
          : " An override is in use; this row is still the nameplate value."
      }`,
    },
    {
      section: "Rated",
      parameter: "LV rated current",
      ...n(results.lvRatedA, FMT_A),
      unit: "A",
      notes:
        inputs.lvOverride == null
          ? "From nameplate."
          : "Overridden — this row is the nameplate value.",
    },
    {
      section: "Rated",
      parameter: "HV current used",
      ...n(results.hvUsedA, FMT_A),
      unit: "A",
      notes: inputs.hvOverride == null ? "Nameplate." : "Override.",
    },
    {
      section: "Rated",
      parameter: "LV current used",
      ...n(results.lvUsedA, FMT_A),
      unit: "A",
      notes: inputs.lvOverride == null ? "Nameplate." : "Override.",
    },
    {
      section: "Rated",
      parameter: "%Zv HV",
      ...n(results.hvInject.zvVolts, FMT_V),
      unit: "V",
      notes: "%Z × V_HV.",
    },
    {
      section: "Rated",
      parameter: "%Zv LV",
      ...n(results.lvInject.zvVolts, FMT_V),
      unit: "V",
      notes: "%Z × V_LV.",
    },
    {
      section: "Rated",
      parameter: "Phase convention",
      value: phasesUsedLabel(inputs.phases),
      unit: "",
      notes: `Rated current uses I = S / (k × V) with k = ${kLabel(inputs.phases)}. The generator is always 3-phase. Winding power for a given MVA and %Z does not depend on phase count.`,
    },
  ];
}

function directionSection(
  section: string,
  injectLabel: string,
  farLabel: string,
  injCtLabel: string,
  farCtLabel: string,
  dir: Results["hvInject"],
  governs: boolean,
  marginPct: number,
): ExportRow[] {
  return [
    {
      section,
      parameter: "Governs",
      value: governs ? "Yes" : "No",
      unit: "",
      notes: governs
        ? "This direction sets the generator size."
        : "The other direction needs the larger set.",
    },
    {
      section,
      parameter: "%Zv",
      ...n(dir.zvVolts, FMT_V),
      unit: "V",
      notes: "(%Z / 100) × voltage of the injected winding.",
    },
    {
      section,
      parameter: injectLabel,
      ...n(dir.injectedA, FMT_A),
      unit: "A",
      notes: "I_used on the injected winding × V_inj / %Zv.",
    },
    {
      section,
      parameter: farLabel,
      ...n(dir.farSideA, FMT_A),
      unit: "A",
      notes: "I_used on the shorted winding × V_inj / %Zv of the injected winding.",
    },
    {
      section,
      parameter: injCtLabel,
      ...n(dir.injCtMa, FMT_A),
      unit: "mA",
      notes: "(Injected current / CT primary) × 1000, for a 1 A secondary.",
    },
    {
      section,
      parameter: farCtLabel,
      ...n(dir.farCtMa, FMT_A),
      unit: "mA",
      notes: "(Short-circuit current / CT primary) × 1000, for a 1 A secondary.",
    },
    {
      section,
      parameter: "Into the winding",
      ...n(dir.outputKva, FMT_KVA),
      unit: "kVA",
      notes: "k × V_inj × I_injected / 1000.",
    },
    {
      section,
      parameter: "Generator rating",
      ...n(dir.generatorKva, FMT_KVA),
      unit: "kVA",
      notes: `k_gen × V_inj × I_injected × (1 + margin/100) / 1000. Margin ${fmt(marginPct, 2)}%.`,
    },
  ];
}

function methodSection(): ExportRow[] {
  return [
    {
      section: "Method",
      parameter: "Rated current",
      value: "I = S / (k × V)",
      unit: "",
      notes: "1-phase k = 1, 2-phase k = 2, 3-phase k = √3. S in kVA and V in kV gives I in amps (S_MVA × 1000 / (k × V_kV)).",
    },
    {
      section: "Method",
      parameter: "Impedance voltage",
      value: "%Zv = (%Z / 100) × V",
      unit: "",
      notes: "V is the winding voltage, in volts in the result rows.",
    },
    {
      section: "Method",
      parameter: "Injected current",
      value: "I_inj = I_used × V_inj / %Zv",
      unit: "",
      notes: "Current scales linearly with the reduced test voltage.",
    },
    {
      section: "Method",
      parameter: "Winding power",
      value: "P = k × V_inj × I_inj",
      unit: "",
      notes: "Reported in kVA. This is the power into the winding, before the generator margin.",
    },
    {
      section: "Method",
      parameter: "Generator nameplate",
      value: "S_gen = k_gen × V_inj × I_inj × (1 + margin/100)",
      unit: "",
      notes: "k_gen is 3 when one or two phases of a 3-phase set are loaded, and √3 when all three phases are loaded. Reported in kVA.",
    },
    {
      section: "Method",
      parameter: "CT secondary",
      value: "mA = (I / CT primary) × 1000",
      unit: "",
      notes: "CT ratios are entered as primary amps per 1 A secondary.",
    },
  ];
}

/** Rows for every input and every result shown on the page. */
export function reportRows(inputs: Inputs, results: Results): ExportRow[] {
  return [
    ...inputSection(inputs, results),
    ...governingSection(inputs, results),
    ...ratedSection(inputs, results),
    ...directionSection(
      "Inject HV, short LV",
      "HV injected",
      "LV short-circuit",
      "HV CT secondary",
      "LV CT secondary",
      results.hvInject,
      results.governingDir === "hv",
      inputs.marginPct,
    ),
    ...directionSection(
      "Inject LV, short HV",
      "LV injected",
      "HV short-circuit",
      "LV CT secondary",
      "HV CT secondary",
      results.lvInject,
      results.governingDir === "lv",
      inputs.marginPct,
    ),
    ...methodSection(),
  ];
}

function preamble(inputs: Inputs, results: Results, exportedAt: Date): string[] {
  const name = inputs.name.trim() || "unnamed transformer";
  const when = exportedAt.toLocaleString("en-NZ", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return [
    "DiffStab — differential stability test",
    name,
    `${inputs.phases}-phase  ·  ${fmt(inputs.ratingMva, 2)} MVA  ·  ${fmt(inputs.hvKv, 2)} / ${fmt(inputs.lvKv, 2)} kV  ·  ${fmt(inputs.percentZ, 2)} %Z`,
    `Injection ${fmt(inputs.vInj, 0)} V  ·  margin ${fmt(inputs.marginPct, 1)}%  ·  ${phasesUsedLabel(inputs.phases)}`,
    `Governing generator ${fmt(results.governingKva, 2)} kVA (${directionLabel(results.governingDir)})  ·  exported ${when}`,
  ];
}

export function exportFilename(inputs: Inputs): string {
  const slug = inputs.name
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `DiffStab-${slug || "transformer"}-${inputs.phases}ph.xlsx`;
}

const thinBorder = {
  top: { style: "thin" as const, color: { argb: "FFD5D0C6" } },
  left: { style: "thin" as const, color: { argb: "FFD5D0C6" } },
  bottom: { style: "thin" as const, color: { argb: "FFD5D0C6" } },
  right: { style: "thin" as const, color: { argb: "FFD5D0C6" } },
};

function wrappedLines(text: string, charsPerLine: number): number {
  if (!text) return 1;
  return text.split("\n").reduce((sum, part) => {
    return sum + Math.max(1, Math.ceil(part.length / charsPerLine));
  }, 0);
}

type ExcelWorkbook = import("exceljs").Workbook;

async function loadWorkbook(): Promise<ExcelWorkbook> {
  const mod = await import("exceljs");
  const ns = (
    mod as { default?: { Workbook?: new () => ExcelWorkbook }; Workbook?: new () => ExcelWorkbook }
  ).default ?? mod;
  const Ctor = ns.Workbook;
  if (!Ctor) throw new Error("Excel workbook builder failed to load");
  return new Ctor();
}

export async function buildResultsWorkbook(
  inputs: Inputs,
  results: Results,
  exportedAt: Date = new Date(),
): Promise<ExcelWorkbook> {
  const wb = await loadWorkbook();
  const name = inputs.name.trim() || "unnamed transformer";
  wb.creator = "DiffStab";
  wb.lastModifiedBy = "DiffStab";
  wb.created = exportedAt;
  wb.modified = exportedAt;
  wb.title = `DiffStab — ${name}`;
  wb.subject = "Differential stability test results";
  wb.description =
    "Currents, CT secondaries and generator size for a differential stability test.";

  const rows = reportRows(inputs, results);
  const titleLines = preamble(inputs, results, exportedAt);
  const ws = wb.addWorksheet("Report", {
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9,
      margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
    headerFooter: {
      oddFooter: "DiffStab differential stability test&RPage &P of &N",
      evenFooter: "DiffStab differential stability test&RPage &P of &N",
    },
    views: [{ showGridLines: false }],
  });

  for (const [index, line] of titleLines.entries()) {
    const titleRow = ws.addRow([line]);
    ws.mergeCells(titleRow.number, 1, titleRow.number, HEADERS.length);
    titleRow.getCell(1).font = {
      name: "Calibri",
      bold: true,
      size: index === 0 ? 16 : 12,
      color: { argb: "FF14181F" },
    };
    titleRow.getCell(1).alignment = { vertical: "middle", wrapText: true };
    titleRow.height = index === 0 ? 24 : 18;
  }

  ws.addRow([]);

  const header = ws.addRow([...HEADERS]);
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF14181F" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8E4DC" } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = thinBorder;
  });

  const headerRow = header.number;
  rows.forEach((row, index) => {
    const value = row.value === "" ? null : row.value;
    const added = ws.addRow([row.section, row.parameter, value, row.unit, row.notes]);
    const stripe = index % 2 === 1;
    for (let col = 1; col <= HEADERS.length; col++) {
      const cell = added.getCell(col);
      cell.font = { name: "Calibri", size: 11, color: { argb: "FF1B212B" } };
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = thinBorder;
      if (stripe) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F5F1" } };
      }
      if (col === 1) cell.font = { name: "Calibri", size: 11, color: { argb: "FF1B212B" }, bold: true };
    }
    const valueCell = added.getCell(3);
    if (typeof row.value === "number" && row.numFmt) valueCell.numFmt = row.numFmt;
    if (row.section === "Governing" && row.parameter === "Generator rating") {
      valueCell.font = { name: "Calibri", bold: true, size: 14, color: { argb: "FF9A5A24" } };
    }
    const height = Math.max(
      wrappedLines(row.notes, 78),
      typeof row.value === "string" ? wrappedLines(row.value, 54) : 1,
      wrappedLines(row.parameter, 26),
    );
    added.height = Math.min(78, Math.max(18, height * 15 + 4));
  });

  const lastRow = headerRow + rows.length;
  ws.views = [
    {
      state: "frozen",
      ySplit: headerRow,
      xSplit: 0,
      topLeftCell: `A${headerRow + 1}`,
      activeCell: `A${headerRow + 1}`,
      showGridLines: false,
    },
  ];
  ws.pageSetup.printTitlesRow = `1:${headerRow}`;
  ws.getColumn(1).width = 24;
  ws.getColumn(2).width = 28;
  ws.getColumn(3).width = 56;
  ws.getColumn(4).width = 12;
  ws.getColumn(5).width = 78;
  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: lastRow, column: HEADERS.length },
  };

  return wb;
}

/** Download the current inputs and results as an .xlsx file. */
export async function downloadResultsXlsx(
  inputs: Inputs,
  results: Results,
  exportedAt: Date = new Date(),
): Promise<void> {
  const wb = await buildResultsWorkbook(inputs, results, exportedAt);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = exportFilename(inputs);
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
