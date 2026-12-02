import { useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const POE_MARK_PALETTE = [
  { id: "ink", label: "Ink", hex: "#101f24", rgb: [0.06, 0.12, 0.14] as const, checkColor: "#fff" },
  { id: "deepTeal", label: "Deep teal", hex: "#086978", rgb: [0.03, 0.41, 0.47] as const, checkColor: "#fff" },
  { id: "teal", label: "Teal", hex: "#0b9294", rgb: [0.04, 0.57, 0.58] as const, checkColor: "#fff" },
  { id: "mint", label: "Mint", hex: "#91cdbd", rgb: [0.57, 0.80, 0.73] as const, checkColor: "#173d3a" },
  { id: "sand", label: "Sand", hex: "#ead9a2", rgb: [0.92, 0.85, 0.64] as const, checkColor: "#493b1c" },
  { id: "amber", label: "Amber", hex: "#e99b00", rgb: [0.91, 0.61, 0] as const, checkColor: "#442900" },
  { id: "orange", label: "Orange", hex: "#c96900", rgb: [0.79, 0.41, 0] as const, checkColor: "#fff" },
  { id: "rust", label: "Rust", hex: "#b94c0b", rgb: [0.73, 0.30, 0.04] as const, checkColor: "#fff" },
  { id: "crimson", label: "Crimson", hex: "#bd2923", rgb: [0.74, 0.16, 0.14] as const, checkColor: "#fff" },
  { id: "wine", label: "Wine", hex: "#a3202a", rgb: [0.64, 0.13, 0.16] as const, checkColor: "#fff" },
] as const;

export const POE_MARK_COLORS = [
  ...POE_MARK_PALETTE,
  { id: "red", label: "Red", hex: "#d62828", rgb: [0.84, 0.16, 0.16] as const },
  { id: "green", label: "Green", hex: "#218c4b", rgb: [0.13, 0.55, 0.29] as const },
  { id: "pink", label: "Pink", hex: "#e84393", rgb: [0.91, 0.26, 0.58] as const },
  { id: "purple", label: "Purple", hex: "#7651c9", rgb: [0.46, 0.32, 0.79] as const },
] as const;

export type PoeMarkColorId = typeof POE_MARK_COLORS[number]["id"];

export interface PoePdfMark {
  pageNumber: number;
  points: { x: number; y: number }[];
  thickness: number;
  colorId: PoeMarkColorId;
}

export interface PoePdfComment {
  pageNumber: number;
  x: number;
  y: number;
  text: string;
  colorId: PoeMarkColorId;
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
  placementEnabled,
  commentPlacementEnabled,
  pendingComment,
  removalEnabled,
  marks,
  comments,
  selectedColor,
  onPlaceMark,
  onPlaceComment,
  onRemoveMark,
  onRemoveComment,
}: {
  src: string;
  placementEnabled: boolean;
  commentPlacementEnabled: boolean;
  pendingComment: string;
  removalEnabled: boolean;
  marks: PoePdfMark[];
  comments: PoePdfComment[];
  selectedColor: PoeMarkColorId;
  onPlaceMark: (mark: PoePdfMark) => void;
  onPlaceComment: (comment: PoePdfComment) => void;
  onRemoveMark: (mark: PoePdfMark) => void;
  onRemoveComment: (comment: PoePdfComment) => void;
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
    <div className={`poe-pdf-viewer${placementEnabled ? " placing-checkmark" : ""}${commentPlacementEnabled ? " placing-comment" : ""}${removalEnabled ? " removing-checkmark" : ""}`}>
      {Array.from({ length: document.numPages }, (_, index) => (
        <PoePdfPage
          key={`${src}-${index + 1}`}
          document={document}
          pageNumber={index + 1}
          placementEnabled={placementEnabled}
          commentPlacementEnabled={commentPlacementEnabled}
          pendingComment={pendingComment}
          removalEnabled={removalEnabled}
          marks={marks.filter((mark) => mark.pageNumber === index + 1)}
          comments={comments.filter((comment) => comment.pageNumber === index + 1)}
          selectedColor={selectedColor}
          onPlaceMark={onPlaceMark}
          onPlaceComment={onPlaceComment}
          onRemoveMark={onRemoveMark}
          onRemoveComment={onRemoveComment}
        />
      ))}
    </div>
  );
}

function PoePdfPage({
  document,
  pageNumber,
  placementEnabled,
  commentPlacementEnabled,
  pendingComment,
  removalEnabled,
  marks,
  comments,
  selectedColor,
  onPlaceMark,
  onPlaceComment,
  onRemoveMark,
  onRemoveComment,
}: {
  document: PDFDocumentProxy;
  pageNumber: number;
  placementEnabled: boolean;
  commentPlacementEnabled: boolean;
  pendingComment: string;
  removalEnabled: boolean;
  marks: PoePdfMark[];
  comments: PoePdfComment[];
  selectedColor: PoeMarkColorId;
  onPlaceMark: (mark: PoePdfMark) => void;
  onPlaceComment: (comment: PoePdfComment) => void;
  onRemoveMark: (mark: PoePdfMark) => void;
  onRemoveComment: (comment: PoePdfComment) => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null);
  const [visible, setVisible] = useState(false);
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

  function placeAnnotation(event: ReactMouseEvent<SVGSVGElement>) {
    if ((!placementEnabled && !commentPlacementEnabled) || !viewport) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * viewport.width / bounds.width;
    const y = (event.clientY - bounds.top) * viewport.height / bounds.height;
    if (placementEnabled) {
      const markWidth = viewport.width * 0.26;
      const markHeight = viewport.height * 0.09;
      const left = Math.max(0, Math.min(viewport.width - markWidth, x - markWidth / 2));
      const top = Math.max(0, Math.min(viewport.height - markHeight, y - markHeight / 2));
      const screenPoints: [number, number][] = [
        [left, top + markHeight * 0.52],
        [left + markWidth * 0.2, top + markHeight],
        [left + markWidth, top],
      ];
      const points = screenPoints.map(([screenX, screenY]) => {
        const [pdfX, pdfY] = viewport.convertToPdfPoint(screenX, screenY);
        return { x: pdfX, y: pdfY };
      });
      onPlaceMark({
        pageNumber,
        points,
        thickness: Math.max(1, (viewport.width / viewport.scale) * 0.0025),
        colorId: selectedColor,
      });
      return;
    }

    if (!pendingComment.trim()) return;
    const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y);
    const pageWidth = viewport.width / viewport.scale;
    const pageHeight = viewport.height / viewport.scale;
    onPlaceComment({
      pageNumber,
      x: Math.max(12, Math.min(Math.max(12, pageWidth - 160), pdfX)),
      y: Math.max(40, Math.min(pageHeight - 16, pdfY)),
      text: pendingComment,
      colorId: selectedColor,
    });
  }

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
          aria-label={`Annotation editing layer for PDF page ${pageNumber}`}
          style={{
            cursor: placementEnabled || commentPlacementEnabled ? "crosshair" : removalEnabled ? "pointer" : "default",
            pointerEvents: placementEnabled || commentPlacementEnabled || removalEnabled ? "auto" : "none",
          }}
          onClick={placeAnnotation}
        >
          {marks.map((mark, index) => {
            const points = mark.points.map((point) => viewport.convertToViewportPoint(point.x, point.y));
            const path = points.map(([x, y], pointIndex) => `${pointIndex ? "L" : "M"}${x} ${y}`).join(" ");
            const color = POE_MARK_COLORS.find((option) => option.id === mark.colorId);
            return color && <g
              key={index}
              className="poe-pdf-mark"
              role={removalEnabled ? "button" : undefined}
              tabIndex={removalEnabled ? 0 : -1}
              aria-label={removalEnabled ? `Remove ${color.label.toLowerCase()} checkmark from page ${pageNumber}` : undefined}
              onClick={(event) => {
                event.stopPropagation();
                if (removalEnabled) onRemoveMark(mark);
              }}
              onKeyDown={(event) => {
                if (!removalEnabled || (event.key !== "Enter" && event.key !== " ")) return;
                event.preventDefault();
                event.stopPropagation();
                onRemoveMark(mark);
              }}
            >
              <path
                className="poe-pdf-mark-hit-area"
                d={path}
                fill="none"
                stroke="transparent"
                strokeWidth={Math.max(24, mark.thickness * viewport.scale * 4)}
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents="stroke"
              />
              <path
                className="poe-pdf-mark-visible"
                d={path}
                fill="none"
                stroke={color.hex}
                strokeWidth={mark.thickness * viewport.scale}
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents="none"
              />
            </g>;
          })}
        </svg>
      )}
      {viewport && comments.map((comment, index) => {
        const color = POE_MARK_COLORS.find((option) => option.id === comment.colorId);
        if (!color) return null;
        const [x, y] = viewport.convertToViewportPoint(comment.x, comment.y);
        return <div
          key={`${comment.pageNumber}-${index}`}
          className="poe-pdf-comment"
          style={{
            left: `${x / viewport.width * 100}%`,
            top: `${y / viewport.height * 100}%`,
            color: color.hex,
            borderColor: color.hex,
            pointerEvents: removalEnabled ? "auto" : "none",
          }}
          role={removalEnabled ? "button" : undefined}
          tabIndex={removalEnabled ? 0 : -1}
          aria-label={removalEnabled ? `Remove ${color.label.toLowerCase()} comment from page ${pageNumber}` : undefined}
          onClick={(event) => {
            if (!removalEnabled) return;
            event.stopPropagation();
            onRemoveComment(comment);
          }}
          onKeyDown={(event) => {
            if (!removalEnabled || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            event.stopPropagation();
            onRemoveComment(comment);
          }}
        >{comment.text}</div>;
      })}
      {error && <p className="poe-pdf-page-error" role="alert">Page {pageNumber}: {error}</p>}
    </div>
  );
}
