import type { PDFPageProxy } from "pdfjs-dist";
import { supabase } from "./supabase";
import { loadContentModel, recordTokenUsage } from "./tokens";

/** Recover only pages without a PDF text layer; text-based pages stay local. */
export async function readAssessmentPage(page: PDFPageProxy, pageNumber: number, unitId?: string): Promise<string> {
  const base = page.getViewport({scale: 1});
  const viewport = page.getViewport({scale: Math.min(2, 1600 / base.width)});
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d", {willReadFrequently: true});
  if (!context) throw new Error(`Page ${pageNumber} could not be read. Browser canvas is unavailable.`);
  try {
    await page.render({canvas, canvasContext: context, viewport, background: "rgb(255,255,255)"}).promise;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let blank = true;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 245 || pixels[i + 1] < 245 || pixels[i + 2] < 245) { blank = false; break; }
    }
    if (blank) return `[Blank source page ${pageNumber}]`;
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    const response = await fetch("/api/read-assessment-page", {
      method: "POST", headers: {"Content-Type": "application/json", ...(token ? {Authorization: `Bearer ${token}`} : {})},
      body: JSON.stringify({image: canvas.toDataURL("image/jpeg", 0.92), pageNumber, model: loadContentModel()}),
      signal: AbortSignal.timeout(90_000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Page ${pageNumber} could not be read.`);
    if (result.usage && unitId) void recordTokenUsage({us: unitId, model: result.model, promptTokens: result.usage.input_tokens ?? 0,
      completionTokens: result.usage.output_tokens ?? 0, totalTokens: result.usage.total_tokens ?? 0});
    if (result.blank === true) return `[Blank source page ${pageNumber}]`;
    if (typeof result.text !== "string" || !result.text.trim()) throw new Error(`Page ${pageNumber} could not be transcribed. Upload a clearer PDF.`);
    return result.text.trim();
  } finally { canvas.width = 0; canvas.height = 0; }
}
