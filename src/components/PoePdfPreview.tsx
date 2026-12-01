import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const POE_MARKUP_RGB = [0.07, 0.22, 0.62] as const;
const MARKUP_COLOR = "rgb(18, 56, 158)";

export interface PoePdfStroke {
  pageNumber: number;
  points: { x: number; y: number }[];
  width: number;
}

type Viewport = ReturnType<PDFPageProxy["getViewport"]>;

function srcToParams(src: string) {
  if (!src.startsWith("data:")) return { url: src };
  const base64 = src.split(",")[1] ?? "";
  const binary = atob(base64);
  const data = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) data[index] = binary.charCodeAt(index);
  return { data };
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "The PDF could not be displayed.";
}

export function PoePdfPreview({
  src,
  drawingEnabled,
  strokes,
  onAddStroke,
}: {
  src: string;
  drawingEnabled: boolean;
  strokes: PoePdfStroke[];
  onAddStroke: (stroke: PoePdfStroke) => void;
}) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setDocument(null);
    setError("");
    const task = pdfjs.getDocument(srcToParams(src));
    task.promise.then((loaded) => {
      if (cancelled) return;
      setDocument(loaded);
    }).catch((reason: unknown) => {
      if (!cancelled) setError(errorText(reason));
    });
    return () => {
      cancelled = true;
      void task.destroy().catch(() => {});
    };
  }, [src]);

  if (error) return <div className="poe-pdf-error" role="alert">Could not display this PDF: {error}</div>;
  if (!document) return <div className="poe-pdf-loading" role="status">Loading PDF…</div>;

  return (
    <div className={`poe-pdf-viewer${drawingEnabled ? " drawing-enabled" : ""}`}>
      {Array.from({ length: document.numPages }, (_, index) => (
        <PoePdfPage
          key={`${src}-${index + 1}`}
          document={document}
          pageNumber={index + 1}
          drawingEnabled={drawingEnabled}
          strokes={strokes.filter((stroke) => stroke.pageNumber === index + 1)}
          onAddStroke={onAddStroke}
        />
      ))}
    </div>
  );
}

function PoePdfPage({
  document,
  pageNumber,
  drawingEnabled,
  strokes,
  onAddStroke,
}: {
  document: PDFDocumentProxy;
  pageNumber: number;
  drawingEnabled: boolean;
  strokes: PoePdfStroke[];
  onAddStroke: (stroke: PoePdfStroke) => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null);
  const [visible, setVisible] = useState(false);
  const [activeStroke, setActiveStroke] = useState<PoePdfStroke | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setPageSize(null);
    void document.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setPageSize({ width: base.width, height: base.height });
    }).catch((reason: unknown) => {
      if (!cancelled) setError(errorText(reason));
    });
    return () => { cancelled = true; };
  }, [document, pageNumber]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const observer = new ResizeObserver((entries) => {
      const nextWidth = Math.floor(entries[0]?.contentRect.width ?? 0);
      if (nextWidth > 0) setWidth(nextWidth);
    });
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      setVisible(!!entries[0]?.isIntersecting);
    }, { root: shell.parentElement, rootMargin: "500px 0px" });
    observer.observe(shell);
    return () => observer.disconnect();
  }, [document, pageNumber]);

  useEffect(() => {
    if (!width || !visible) return;
    let cancelled = false;
    let renderTask: ReturnType<PDFPageProxy["render"]> | undefined;
    setViewport(null);
    setError("");
    void document.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const scale = width / base.width;
      const nextViewport = page.getViewport({ scale });
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      const renderViewport = page.getViewport({ scale: scale * pixelRatio });
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) throw new Error("A canvas is not available to render this page.");
      canvas.width = Math.ceil(renderViewport.width);
      canvas.height = Math.ceil(renderViewport.height);
      canvas.style.width = `${nextViewport.width}px`;
      canvas.style.height = `${nextViewport.height}px`;
      renderTask = page.render({ canvas, viewport: renderViewport });
      return renderTask.promise.then(() => {
        if (!cancelled) setViewport(nextViewport);
      });
    }).catch((reason: unknown) => {
      if (!cancelled) setError(errorText(reason));
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [document, pageNumber, visible, width]);

  function pdfPoint(event: ReactPointerEvent<SVGSVGElement>): { x: number; y: number } {
    if (!viewport) return { x: 0, y: 0 };
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * viewport.width / bounds.width;
    const y = (event.clientY - bounds.top) * viewport.height / bounds.height;
    const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y);
    return { x: pdfX, y: pdfY };
  }

  function startStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (!drawingEnabled || !viewport) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setActiveStroke({ pageNumber, points: [pdfPoint(event)], width: 2.5 });
  }

  function extendStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (!activeStroke) return;
    const point = pdfPoint(event);
    setActiveStroke((current) => current ? { ...current, points: [...current.points, point] } : current);
  }

  function finishStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (!activeStroke) return;
    const point = pdfPoint(event);
    const last = activeStroke.points[activeStroke.points.length - 1];
    const points = last && Math.hypot(last.x - point.x, last.y - point.y) < 0.5
      ? activeStroke.points
      : [...activeStroke.points, point];
    onAddStroke({ ...activeStroke, points });
    setActiveStroke(null);
  }

  const visibleStrokes = activeStroke ? [...strokes, activeStroke] : strokes;

  return (
    <div
      className="poe-pdf-page-shell"
      ref={shellRef}
      style={pageSize ? { aspectRatio: `${pageSize.width} / ${pageSize.height}` } : undefined}
    >
      <canvas ref={canvasRef} aria-label={`PDF page ${pageNumber}`} />
      {viewport && (
        <svg
          className="poe-pdf-draw-layer"
          viewBox={`0 0 ${viewport.width} ${viewport.height}`}
          aria-label={`Drawing layer for PDF page ${pageNumber}`}
          style={{ cursor: drawingEnabled ? "crosshair" : "default", pointerEvents: drawingEnabled ? "auto" : "none" }}
          onPointerDown={startStroke}
          onPointerMove={extendStroke}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        >
          {visibleStrokes.map((stroke, index) => {
            const points = stroke.points.map((point) => viewport.convertToViewportPoint(point.x, point.y));
            const path = points.map(([x, y], pointIndex) => `${pointIndex ? "L" : "M"}${x} ${y}`).join(" ");
            return points.length === 1
              ? <circle key={index} cx={points[0][0]} cy={points[0][1]} r={stroke.width * viewport.scale / 2} fill={MARKUP_COLOR} />
              : <path key={index} d={path} fill="none" stroke={MARKUP_COLOR} strokeWidth={stroke.width * viewport.scale} strokeLinecap="round" strokeLinejoin="round" />;
          })}
        </svg>
      )}
      {error && <p className="poe-pdf-page-error" role="alert">Page {pageNumber}: {error}</p>}
    </div>
  );
}
