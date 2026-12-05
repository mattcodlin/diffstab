import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Crop, ImageUp, LoaderCircle, RotateCcw, Upload, ZoomIn, ZoomOut } from "lucide-react";
import type { Inputs, Phases } from "@/lib/calc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractNameplate, type Extraction } from "@/lib/nameplate/extract";
import { FIELD_META } from "@/lib/nameplate/fields";
import { loadImageBitmap, previewFromBitmap, suggestCrop } from "@/lib/nameplate/image";
import { fileIsPdf, renderPdfPage } from "@/lib/nameplate/pdf";
import { PROVIDERS, providerById, type ProviderId } from "@/lib/nameplate/providers";
import {
  loadLlmSettings,
  saveLlmSettings,
  settingsForProvider,
  type LlmSettings,
} from "@/lib/nameplate/settings";
import { FIELD_ORDER, type Box, type NameplateFieldKey } from "@/lib/nameplate/types";
import { cn } from "@/lib/utils";

interface Row {
  key: NameplateFieldKey;
  found: boolean;
  draft: string;
  checked: boolean;
  rawText: string;
  note: string;
  confidence: number;
  box: Box | null;
  boxSource: "model" | "ocr" | "none";
  needsReview: boolean;
}

export function NameplatePanel({
  activeKey,
  onActiveKey,
  onApply,
}: {
  activeKey: NameplateFieldKey | null;
  onActiveKey: (key: NameplateFieldKey | null) => void;
  onApply: (patch: Partial<Inputs>, keys: NameplateFieldKey[]) => void;
}) {
  const [settings, setSettings] = useState<LlmSettings>(() => loadLlmSettings());
  const [settingsOpen, setSettingsOpen] = useState(() => !loadLlmSettings().apiKey);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageLabel, setImageLabel] = useState("");
  const [sourceKind, setSourceKind] = useState<"photo" | "pdf" | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [crop, setCrop] = useState<Box | null>(null);
  const [cropping, setCropping] = useState(false);
  const [suggestion, setSuggestion] = useState<Box | null>(null);
  const [zoom, setZoom] = useState(1);
  const [status, setStatus] = useState<"idle" | "reading" | "review" | "error">("idle");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [appliedNote, setAppliedNote] = useState("");
  const [applyError, setApplyError] = useState("");

  const bitmapRef = useRef<ImageBitmap | null>(null);
  const pdfRef = useRef<ArrayBuffer | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewRef = useRef<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const localActive = useRef(false);
  const rowRefs = useRef<Partial<Record<NameplateFieldKey, HTMLDivElement | null>>>({});
  const boxRefs = useRef<Partial<Record<NameplateFieldKey, HTMLButtonElement | null>>>({});

  useEffect(() => {
    saveLlmSettings(settings);
  }, [settings]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      bitmapRef.current?.close();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  useEffect(() => {
    if (!activeKey || localActive.current) {
      localActive.current = false;
      return;
    }
    boxRefs.current[activeKey]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeKey]);

  function activate(key: NameplateFieldKey) {
    localActive.current = true;
    onActiveKey(key);
    rowRefs.current[key]?.scrollIntoView({ block: "nearest" });
    document.querySelector(`[data-plate-field="${key}"]`)?.scrollIntoView({ block: "nearest" });
  }

  async function showBitmap(bitmap: ImageBitmap) {
    if (bitmapRef.current && bitmapRef.current !== bitmap) bitmapRef.current.close();
    bitmapRef.current = bitmap;
    const preview = await previewFromBitmap(bitmap);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = preview.url;
    setPreviewUrl(preview.url);
    setSuggestion(suggestCrop(bitmap));
    setZoom(1);
    setCrop(null);
    setCropping(false);
  }

  async function openFile(file: File) {
    abortRef.current?.abort();
    setRows([]);
    setWarnings([]);
    setError("");
    setAppliedNote("");
    setApplyError("");
    setStatus("idle");
    setPageCount(0);
    pdfRef.current = null;
    try {
      if (fileIsPdf(file)) {
        const bytes = await file.arrayBuffer();
        pdfRef.current = bytes;
        setSourceKind("pdf");
        setPageNumber(1);
        await showPdf(bytes, 1);
      } else {
        setSourceKind("photo");
        await showBitmap(await loadImageBitmap(file));
      }
      setImageLabel(file.name);
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Couldn't open that file.");
    }
  }

  async function showPdf(bytes: ArrayBuffer, page: number) {
    const rendered = await renderPdfPage(bytes, page);
    setPageCount(rendered.pageCount);
    setPageNumber(Math.min(rendered.pageCount, Math.max(1, page)));
    await showBitmap(rendered.bitmap);
  }

  async function readPlate() {
    const bitmap = bitmapRef.current;
    if (!bitmap) return;
    if (!settings.apiKey.trim()) {
      setSettingsOpen(true);
      setStatus("error");
      setError("Add an API key first. It stays in this browser and is sent only to the model endpoint.");
      return;
    }
    if (!settings.model.trim() || !settings.baseUrl.trim()) {
      setSettingsOpen(true);
      setStatus("error");
      setError("Set a model id and a base URL. The suggestions are a starting point.");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setCropping(false);
    setStatus("reading");
    setError("");
    setRows([]);
    setWarnings([]);
    setAppliedNote("");
    setApplyError("");
    setProgress("Preparing the image…");
    try {
      const result = await extractNameplate({
        bitmap,
        crop,
        request: {
          providerId: settings.providerId,
          model: settings.model.trim(),
          baseUrl: settings.baseUrl.trim(),
          apiKey: settings.apiKey.trim(),
        },
        enhance: settings.enhance,
        signal: controller.signal,
        onProgress: setProgress,
      });
      if (abortRef.current !== controller) return;
      setWarnings(result.warnings);
      setRows(rowsFrom(result));
      setStatus("review");
      const first = result.fields.find((field) => field.value);
      if (first) activate(first.key);
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (err instanceof Error && err.name === "AbortError") {
        setStatus("idle");
        return;
      }
      setStatus("error");
      setError(err instanceof Error ? err.message : "Couldn't read that nameplate.");
    }
  }

  function applyChecked() {
    const patch: Partial<Inputs> = {};
    const keys: NameplateFieldKey[] = [];
    const problems: string[] = [];
    for (const row of rows) {
      if (!row.checked) continue;
      const meta = FIELD_META[row.key];
      if (row.key === "name") {
        const name = row.draft.trim();
        if (name.length < 2) {
          problems.push("Name is too short.");
          continue;
        }
        patch.name = name;
        keys.push(row.key);
        continue;
      }
      if (row.key === "phases") {
        const phases = Number(row.draft);
        if (phases !== 1 && phases !== 2 && phases !== 3) {
          problems.push("Phases must be 1, 2, or 3.");
          continue;
        }
        patch.phases = phases as Phases;
        keys.push(row.key);
        continue;
      }
      const value = Number(row.draft);
      if (!Number.isFinite(value) || value <= 0) {
        problems.push(`${meta.label} needs a positive number.`);
        continue;
      }
      patch[row.key] = value;
      keys.push(row.key);
    }
    if (keys.length === 0) {
      setApplyError(problems[0] ?? "Check at least one value to apply.");
      return;
    }
    onApply(patch, keys);
    const names = keys.map((key) => FIELD_META[key].label).join(", ");
    setAppliedNote(
      problems.length
        ? `Applied ${names}. Left out: ${problems.join(" ")}`
        : `Applied to the calculator: ${names}. A "from plate" mark stays until you edit that field.`,
    );
    setApplyError("");
  }

  function updateRow(key: NameplateFieldKey, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  const spec = providerById(settings.providerId);
  const foundCount = rows.filter((row) => row.found).length;

  return (
    <section className="rounded-lg border border-line bg-surface p-4 shadow-panel sm:p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-subtle">Photo</p>
          <h2 className="text-base font-medium tracking-tight">Nameplate</h2>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-muted">
          Photograph the rating plate or upload a picture. Check the values, then apply them.
          The calculator is unchanged until you do.
        </p>
      </div>

      <SettingsForm
        open={settingsOpen}
        onToggle={() => setSettingsOpen((open) => !open)}
        settings={settings}
        specNote={spec.note}
        keyUrl={spec.keyUrl}
        keyLabel={spec.keyLabel}
        models={spec.models}
        onChange={setSettings}
        onProvider={(providerId) => {
          saveLlmSettings(settings);
          setSettings(settingsForProvider(settings, providerId));
        }}
      />

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void openFile(file);
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void openFile(file);
        }}
      />

      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" variant="line" onClick={() => cameraRef.current?.click()}>
          <Camera className="size-4" />
          Camera
        </Button>
        <Button type="button" variant="line" onClick={() => fileRef.current?.click()}>
          <ImageUp className="size-4" />
          Upload photo or PDF
        </Button>
        {previewUrl ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              abortRef.current?.abort();
              bitmapRef.current?.close();
              bitmapRef.current = null;
              if (previewRef.current) URL.revokeObjectURL(previewRef.current);
              previewRef.current = null;
              pdfRef.current = null;
              setPreviewUrl(null);
              setRows([]);
              setWarnings([]);
              setCrop(null);
              setStatus("idle");
              setError("");
              setAppliedNote("");
              setSourceKind(null);
              setImageLabel("");
            }}
          >
            <RotateCcw className="size-4" />
            Clear
          </Button>
        ) : null}
      </div>

      {previewUrl ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)]">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={cropping ? "primary" : "ghost"}
                onClick={() => setCropping((on) => !on)}
              >
                <Crop className="size-4" />
                {cropping ? "Drag a crop" : "Crop"}
              </Button>
              {suggestion ? (
                <Button type="button" variant="ghost" onClick={() => { setCrop(suggestion); setCropping(true); }}>
                  Frame the plate
                </Button>
              ) : null}
              {crop ? (
                <Button type="button" variant="ghost" onClick={() => setCrop(null)}>
                  Whole image
                </Button>
              ) : null}
              <span className="ml-auto flex items-center gap-1">
                <Button type="button" variant="ghost" className="h-9 px-2" onClick={() => setZoom((z) => clampZoom(z / 1.25))} aria-label="Zoom out">
                  <ZoomOut className="size-4" />
                </Button>
                <button type="button" className="w-12 font-mono text-xs text-muted" onClick={() => setZoom(1)}>
                  {Math.round(zoom * 100)}%
                </button>
                <Button type="button" variant="ghost" className="h-9 px-2" onClick={() => setZoom((z) => clampZoom(z * 1.25))} aria-label="Zoom in">
                  <ZoomIn className="size-4" />
                </Button>
              </span>
            </div>
            <p className="text-xs text-muted">
              {imageLabel}
              {sourceKind === "pdf" ? " · drawing rendered to an image so the highlights have somewhere to sit" : ""}
              {crop ? " · reading the crop, drawn on the full picture" : ""}
            </p>
            {pageCount > 1 ? (
              <label className="flex items-center gap-2 text-xs text-muted">
                Page
                <select
                  className="h-9 rounded-sm border border-line bg-inset px-2 text-sm text-fg"
                  value={pageNumber}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    const bytes = pdfRef.current;
                    if (!bytes) return;
                    void showPdf(bytes, next).catch((err: unknown) => {
                      setStatus("error");
                      setError(err instanceof Error ? err.message : "Couldn't render that page.");
                    });
                  }}
                >
                  {Array.from({ length: pageCount }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <div
              className="max-h-[34rem] overflow-auto rounded-sm border border-line bg-inset"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const file = event.dataTransfer.files?.[0];
                if (file) void openFile(file);
              }}
            >
              <div className="relative" style={{ width: `${zoom * 100}%` }}>
                <img
                  ref={imgRef}
                  src={previewUrl}
                  alt={sourceKind === "pdf" ? "Rendered nameplate drawing" : "Uploaded nameplate"}
                  className="block h-auto w-full select-none"
                  draggable={false}
                />
                <div
                  className={cn("absolute inset-0", cropping ? "cursor-crosshair" : "pointer-events-none")}
                  onPointerDown={cropping ? onCropDown : undefined}
                  onPointerMove={cropping ? onCropMove : undefined}
                  onPointerUp={cropping ? onCropUp : undefined}
                >
                  {crop ? <CropShade crop={crop} /> : null}
                  {cropping
                    ? null
                    : rows
                        .filter((row) => row.checked && row.box)
                        .map((row) => (
                          <Highlight
                            key={row.key}
                            row={row}
                            active={activeKey === row.key}
                            buttonRef={(node) => {
                              boxRefs.current[row.key] = node;
                            }}
                            onSelect={() => activate(row.key)}
                          />
                        ))}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="primary" onClick={() => void readPlate()} disabled={status === "reading"}>
                {status === "reading" ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}
                {status === "reading" ? "Reading" : "Read nameplate"}
              </Button>
              {status === "reading" ? (
                <Button type="button" variant="ghost" onClick={() => abortRef.current?.abort()}>
                  Stop
                </Button>
              ) : null}
              <p className="text-xs text-muted" role="status">
                {status === "reading" ? progress : cropping ? "Drag a rectangle around the plate. A tight crop keeps the engraving legible." : ""}
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            {status === "error" && error ? <Notice tone="danger">{error}</Notice> : null}
            {status === "review" && foundCount === 0 ? (
              <Notice>
                No calculator values were read. Crop tighter or type them in. The form was not changed.
              </Notice>
            ) : null}
            {status === "review" && foundCount > 0 ? (
              <p className="text-xs leading-relaxed text-muted">
                Nothing is in the calculator yet. Uncheck a value to leave that field alone. Click a
                highlight or a row to see which is which.
              </p>
            ) : null}
            {warnings.length > 0 ? (
              <ul className="flex flex-col gap-1 text-xs leading-relaxed text-muted">
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
            {rows.length > 0 ? (
              <div className="flex flex-col gap-2">
                {rows.map((row) => (
                  <ReviewRow
                    key={row.key}
                    row={row}
                    active={activeKey === row.key}
                    rowRef={(node) => {
                      rowRefs.current[row.key] = node;
                    }}
                    onActivate={() => activate(row.key)}
                    onChange={(patch) => updateRow(row.key, patch)}
                  />
                ))}
                <Button type="button" variant="primary" onClick={applyChecked}>
                  Apply checked values
                </Button>
                {applyError ? <p className="text-xs text-danger">{applyError}</p> : null}
                {appliedNote ? <Notice tone="ok">{appliedNote}</Notice> : null}
              </div>
            ) : status !== "reading" ? (
              <p className="text-xs leading-relaxed text-muted">
                {settings.enhance
                  ? "A glare-reduced copy is sent with the photo. Boxes are still drawn on the original."
                  : "Turn on the glare-reduced copy in the settings if the plate is polished steel."}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <div
          className="mt-4 rounded-md border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files?.[0];
            if (file) void openFile(file);
          }}
        >
          Drop a photo here, or use the camera. A PDF drawing is rendered to an image first.
          {error ? <p className="mt-3 text-danger">{error}</p> : null}
        </div>
      )}
    </section>
  );

  function onCropDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!imgRef.current) return;
    const point = normPoint(event, imgRef.current);
    dragRef.current = point;
    setCrop({ x: point.x, y: point.y, w: 0, h: 0 });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onCropMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current || !imgRef.current) return;
    const point = normPoint(event, imgRef.current);
    const x = Math.min(dragRef.current.x, point.x);
    const y = Math.min(dragRef.current.y, point.y);
    setCrop({
      x,
      y,
      w: Math.abs(point.x - dragRef.current.x),
      h: Math.abs(point.y - dragRef.current.y),
    });
  }

  function onCropUp() {
    dragRef.current = null;
    setCrop((current) => (current && current.w > 0.02 && current.h > 0.02 ? current : null));
  }
}

function rowsFrom(result: Extraction): Row[] {
  const byKey = new Map(result.fields.map((field) => [field.key, field]));
  return FIELD_ORDER.map((key) => {
    const field = byKey.get(key);
    const found = Boolean(field?.value);
    return {
      key,
      found,
      draft: field?.value ?? "",
      checked: found && !field?.needsReview,
      rawText: field?.rawText ?? "",
      note: field?.note ?? "",
      confidence: field?.confidence ?? 0,
      box: field?.box ?? null,
      boxSource: field?.boxSource ?? "none",
      needsReview: Boolean(field?.needsReview),
    };
  });
}

function SettingsForm({
  open,
  onToggle,
  settings,
  specNote,
  keyUrl,
  keyLabel,
  models,
  onChange,
  onProvider,
}: {
  open: boolean;
  onToggle: () => void;
  settings: LlmSettings;
  specNote: string;
  keyUrl: string;
  keyLabel: string;
  models: string[];
  onChange: (settings: LlmSettings) => void;
  onProvider: (providerId: ProviderId) => void;
}) {
  return (
    <div className="rounded-md border border-line bg-inset/60">
      <button
        type="button"
        className="flex h-11 w-full items-center justify-between px-3 text-left text-sm"
        onClick={onToggle}
        aria-expanded={open}
      >
        <span>
          Model
          <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.14em] text-subtle">
            {providerById(settings.providerId).label}
            {settings.model ? ` · ${settings.model}` : ""}
            {settings.apiKey ? "" : " · key needed"}
          </span>
        </span>
        <span className="font-mono text-xs text-muted">{open ? "hide" : "show"}</span>
      </button>
      {open ? (
        <div className="flex flex-col gap-3 border-t border-line px-3 py-3">
          <p className="text-xs leading-relaxed text-muted">{specNote}</p>
          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Provider</span>
            <select
              className="h-11 rounded-sm border border-line bg-inset px-3 text-sm text-fg"
              value={settings.providerId}
              onChange={(event) => onProvider(event.target.value as ProviderId)}
            >
              {PROVIDERS.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Model id</span>
            <Input
              value={settings.model}
              list="nameplate-model-ids"
              spellCheck={false}
              className="font-mono"
              onChange={(event) => onChange({ ...settings, model: event.target.value })}
              aria-label="Model id"
            />
            <datalist id="nameplate-model-ids">
              {models.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Base URL</span>
            <Input
              value={settings.baseUrl}
              spellCheck={false}
              className="font-mono"
              placeholder="https://…"
              onChange={(event) => onChange({ ...settings, baseUrl: event.target.value })}
              aria-label="Model base URL"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">{keyLabel}</span>
              {keyUrl ? (
                <a className="text-xs text-teal underline-offset-2 hover:underline" href={keyUrl} target="_blank" rel="noreferrer">
                  Get a key
                </a>
              ) : null}
            </span>
            <Input
              type="password"
              value={settings.apiKey}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => onChange({ ...settings, apiKey: event.target.value })}
              aria-label={keyLabel}
            />
          </label>
          <label className="flex items-start gap-2 text-sm text-fg">
            <input
              type="checkbox"
              className="mt-1"
              checked={settings.enhance}
              onChange={(event) => onChange({ ...settings, enhance: event.target.checked })}
            />
            <span>
              Also send a glare-reduced copy
              <span className="mt-0.5 block text-xs text-muted">
                Same framing as the photo. Helps engraved plates. Highlights stay on the original.
              </span>
            </span>
          </label>
          <p className="text-xs leading-relaxed text-muted">
            DiffStab is a static page and has no server. The key is kept in this browser's
            localStorage. Anyone using this browser can read it. The photo leaves the device only
            as the request to the endpoint above.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function ReviewRow({
  row,
  active,
  rowRef,
  onActivate,
  onChange,
}: {
  row: Row;
  active: boolean;
  rowRef: (node: HTMLDivElement | null) => void;
  onActivate: () => void;
  onChange: (patch: Partial<Row>) => void;
}) {
  const meta = FIELD_META[row.key];
  return (
    <div
      ref={rowRef}
      className={cn(
        "rounded-sm border px-2.5 py-2",
        active ? "border-teal/70 bg-teal-dim" : "border-line bg-inset/40",
      )}
    >
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={row.checked}
          disabled={!row.found && row.draft.trim() === ""}
          onChange={(event) => onChange({ checked: event.target.checked })}
          aria-label={`Use ${meta.label}`}
        />
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={onActivate}
        >
          <span className="size-2.5 shrink-0 rounded-xs" style={{ background: meta.color }} />
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{meta.label}</span>
        </button>
        {row.found && (row.needsReview || row.confidence < 0.55) ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-copper">Check</span>
        ) : null}
      </div>
      {row.found || row.draft ? (
        <div className="relative mt-2">
          <Input
            value={row.draft}
            aria-label={meta.label}
            className={meta.unit ? "pr-14" : undefined}
            onFocus={onActivate}
            onChange={(event) => onChange({ draft: event.target.value, checked: true })}
          />
          {meta.unit ? (
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-[11px] uppercase tracking-wider text-subtle">
              {meta.unit}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="mt-1 text-xs text-subtle">Not found. The calculator keeps its current value.</p>
      )}
      {row.rawText ? <p className="mt-1 font-mono text-[11px] text-muted">Plate: {row.rawText}</p> : null}
      {row.note ? <p className="mt-1 text-xs leading-relaxed text-muted">{row.note}</p> : null}
      {row.box ? (
        <p className="mt-1 text-[11px] text-subtle">Matched to text on the photo.</p>
      ) : row.found ? (
        <p className="mt-1 text-[11px] text-subtle">Location not confirmed.</p>
      ) : null}
    </div>
  );
}

function Highlight({
  row,
  active,
  onSelect,
  buttonRef,
}: {
  row: Row;
  active: boolean;
  onSelect: () => void;
  buttonRef: (node: HTMLButtonElement | null) => void;
}) {
  const box = row.box;
  if (!box) return null;
  const meta = FIELD_META[row.key];
  const labelInside = box.y < 0.045;
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-pressed={active}
      aria-label={`${meta.label} on the nameplate`}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      className="pointer-events-auto absolute"
      style={{
        left: `${box.x * 100}%`,
        top: `${box.y * 100}%`,
        width: `${Math.max(box.w, 0.012) * 100}%`,
        height: `${Math.max(box.h, 0.012) * 100}%`,
        minWidth: 14,
        minHeight: 14,
        border: `2px solid ${meta.color}`,
        background: active ? `${meta.color}55` : `${meta.color}26`,
        boxShadow: "0 0 0 1px rgba(12,14,18,0.85)",
      }}
    >
      <span
        className={cn(
          "pointer-events-none absolute left-0 whitespace-nowrap rounded-xs px-1 font-mono text-[10px] font-medium leading-4",
          labelInside ? "top-0" : "top-0 -translate-y-full",
        )}
        style={{ background: meta.color, color: "#14181f" }}
      >
        {meta.label}
      </span>
    </button>
  );
}

function CropShade({ crop }: { crop: Box }) {
  const id = "nameplate-crop-shade";
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
      <defs>
        <mask id={id}>
          <rect width="1" height="1" fill="white" />
          <rect x={crop.x} y={crop.y} width={crop.w} height={crop.h} fill="black" />
        </mask>
      </defs>
      <rect width="1" height="1" fill="rgba(8,10,12,0.55)" mask={`url(#${id})`} />
      <rect
        x={crop.x}
        y={crop.y}
        width={crop.w}
        height={crop.h}
        fill="none"
        stroke="#e09a56"
        strokeWidth={0.004}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Notice({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "danger" | "ok" }) {
  return (
    <p
      className={cn(
        "rounded-sm border px-3 py-2 text-xs leading-relaxed",
        tone === "danger" && "border-danger/40 text-danger",
        tone === "ok" && "border-teal/40 text-teal",
        tone === "neutral" && "border-line text-muted",
      )}
    >
      {children}
    </p>
  );
}

function normPoint(event: React.PointerEvent, img: HTMLImageElement): { x: number; y: number } {
  const rect = img.getBoundingClientRect();
  return {
    x: clamp01((event.clientX - rect.left) / rect.width),
    y: clamp01((event.clientY - rect.top) / rect.height),
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function clampZoom(value: number): number {
  return Math.min(5, Math.max(1, value));
}
