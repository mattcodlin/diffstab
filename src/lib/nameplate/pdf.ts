const PDF_MAX_EDGE = 3200;

export function fileIsPdf(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

export async function renderPdfPage(
  data: ArrayBuffer,
  pageNumber: number,
): Promise<{ bitmap: ImageBitmap; pageCount: number }> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
  }
  const doc = await pdfjs.getDocument({ data: data.slice(0) }).promise;
  try {
    const pageCount = doc.numPages;
    if (pageCount < 1) throw new Error("That PDF has no pages.");
    const page = await doc.getPage(Math.min(pageCount, Math.max(1, pageNumber)));
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(4, PDF_MAX_EDGE / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const task = page.render({ canvas, viewport });
    await task.promise;
    const bitmap = await createImageBitmap(canvas);
    return { bitmap, pageCount };
  } finally {
    await doc.destroy();
  }
}
