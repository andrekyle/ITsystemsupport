import { LoadingIndicator } from "./LoadingIndicator";
import { Icon } from "../icons";
import { useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const POE_MARK_PALETTE = [
  { id: "swatchRed", label: "Red", hex: "#ef4444", rgb: [239 / 255, 68 / 255, 68 / 255] as const, checkColor: "#fff" },
  { id: "swatchOrange", label: "Orange", hex: "#f97316", rgb: [249 / 255, 115 / 255, 22 / 255] as const, checkColor: "#fff" },
  { id: "swatchGreen", label: "Green", hex: "#22c55e", rgb: [34 / 255, 197 / 255, 94 / 255] as const, checkColor: "#fff" },
  { id: "swatchBlue", label: "Blue", hex: "#3b82f6", rgb: [59 / 255, 130 / 255, 246 / 255] as const, checkColor: "#fff" },
  { id: "swatchPink", label: "Pink", hex: "#ec4899", rgb: [236 / 255, 72 / 255, 153 / 255] as const, checkColor: "#fff" },
  { id: "swatchSlate", label: "Slate", hex: "#64748b", rgb: [100 / 255, 116 / 255, 139 / 255] as const, checkColor: "#fff" },
] as const;

// Keep historical IDs and their RGB values stable for saved PDF annotations.
const POE_MARK_ROLE_COLORS = [
  { id: "qmsAssessor", label: "Assessor (Red)", hex: "#c62828", rgb: [0.78, 0.16, 0.16] as const, checkColor: "#fff" },
  { id: "qmsFacilitator", label: "Facilitator (Blue)", hex: "#1976d2", rgb: [0.10, 0.46, 0.82] as const, checkColor: "#fff" },
  { id: "qmsModerator", label: "Moderator (Green)", hex: "#2e7d32", rgb: [0.18, 0.49, 0.20] as const, checkColor: "#fff" },
  { id: "qmsExternal", label: "External moderator (Purple)", hex: "#7b1fa2", rgb: [123 / 255, 31 / 255, 162 / 255] as const, checkColor: "#fff" },
  { id: "qmsLearner", label: "Learner (Black)", hex: "#111111", rgb: [0.07, 0.07, 0.07] as const, checkColor: "#fff" },
  { id: "qmsReassessment", label: "Re-assessment (Pink)", hex: "#f48fb1", rgb: [244 / 255, 143 / 255, 177 / 255] as const, checkColor: "#5b1630" },
] as const;

const POE_MARK_LEGACY_COLORS = [
  { id: "ink", label: "Ink", hex: "#101f24", rgb: [0.06, 0.12, 0.14] as const },
  { id: "deepTeal", label: "Deep teal", hex: "#086978", rgb: [0.03, 0.41, 0.47] as const },
  { id: "teal", label: "Teal", hex: "#0b9294", rgb: [0.04, 0.57, 0.58] as const },
  { id: "mint", label: "Mint", hex: "#91cdbd", rgb: [0.57, 0.80, 0.73] as const },
  { id: "sand", label: "Sand", hex: "#ead9a2", rgb: [0.92, 0.85, 0.64] as const },
  { id: "amber", label: "Amber", hex: "#e99b00", rgb: [0.91, 0.61, 0] as const },
  { id: "orange", label: "Orange", hex: "#c96900", rgb: [0.79, 0.41, 0] as const },
  { id: "rust", label: "Rust", hex: "#b94c0b", rgb: [0.73, 0.30, 0.04] as const },
  { id: "crimson", label: "Crimson", hex: "#bd2923", rgb: [0.74, 0.16, 0.14] as const },
  { id: "wine", label: "Wine", hex: "#a3202a", rgb: [0.64, 0.13, 0.16] as const },
  { id: "red", label: "Red", hex: "#d62828", rgb: [0.84, 0.16, 0.16] as const },
  { id: "green", label: "Green", hex: "#218c4b", rgb: [0.13, 0.55, 0.29] as const },
  { id: "pink", label: "Pink", hex: "#e84393", rgb: [0.91, 0.26, 0.58] as const },
  { id: "purple", label: "Purple", hex: "#7651c9", rgb: [0.46, 0.32, 0.79] as const },
] as const;

export const POE_MARK_COLORS = [...POE_MARK_PALETTE, ...POE_MARK_ROLE_COLORS, ...POE_MARK_LEGACY_COLORS] as const;

export type PoeMarkColorId = typeof POE_MARK_COLORS[number]["id"];

export interface PoePdfMark {
  kind?: "check" | "cross";
  pageNumber: number;
  points: { x: number; y: number }[];
  thickness: number;
  colorId: PoeMarkColorId;
}

export interface PoePdfComment {
  handwritten?: boolean;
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

// A source change must discard the old PDF proxy, page canvases and pending renders together.
export function PoePdfPreview(props: Parameters<typeof PoePdfDocument>[0]) {
  return <PoePdfDocument key={props.src} {...props} />;
}

function PoePdfDocument({
  src,
  placementEnabled,
  commentPlacementEnabled,
  pendingComment,
  marks,
  comments,
  selectedColor,
  markKind,
  onRemoveMark,
  handwritingEnabled,
  onMoveComment,
  onRemoveComment,
  onPlaceMark,
  onPlaceComment,
}: {
  src: string;
  placementEnabled: boolean;
  commentPlacementEnabled: boolean;
  pendingComment: string;
  marks: PoePdfMark[];
  comments: PoePdfComment[];
  selectedColor: PoeMarkColorId;
  markKind?: "check" | "cross";
  onRemoveMark?: (mark: PoePdfMark) => void;
  handwritingEnabled?: boolean;
  onMoveComment?: (comment: PoePdfComment, next: PoePdfComment) => void;
  onRemoveComment?: (comment: PoePdfComment) => void;
  onPlaceMark: (mark: PoePdfMark) => void;
  onPlaceComment: (comment: PoePdfComment) => void;
}) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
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

  return (
    <div className={`poe-pdf-viewer${placementEnabled ? " placing-checkmark" : ""}${commentPlacementEnabled ? " placing-comment" : ""}`}>
      {error && <div className="poe-pdf-error" role="alert">Could not display this PDF: {error}</div>}
      {!document && !error && <div className="poe-pdf-loading"><LoadingIndicator label="Loading PDF…" /></div>}
      {document && Array.from({ length: document.numPages }, (_, index) => (
        <PoePdfPage
          key={index + 1}
          document={document}
          pageNumber={index + 1}
          placementEnabled={placementEnabled}
          commentPlacementEnabled={commentPlacementEnabled}
          pendingComment={pendingComment}
          marks={marks.filter((mark) => mark.pageNumber === index + 1)}
          comments={comments.filter((comment) => comment.pageNumber === index + 1)}
          selectedColor={selectedColor}
          markKind={markKind}
          onRemoveMark={onRemoveMark}
          handwritingEnabled={handwritingEnabled}
          onMoveComment={onMoveComment}
          onRemoveComment={onRemoveComment}
          onPlaceMark={onPlaceMark}
          onPlaceComment={onPlaceComment}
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
  marks,
  comments,
  selectedColor,
  markKind,
  onRemoveMark,
  handwritingEnabled,
  onMoveComment,
  onRemoveComment,
  onPlaceMark,
  onPlaceComment,
}: {
  document: PDFDocumentProxy;
  pageNumber: number;
  placementEnabled: boolean;
  commentPlacementEnabled: boolean;
  pendingComment: string;
  marks: PoePdfMark[];
  comments: PoePdfComment[];
  selectedColor: PoeMarkColorId;
  markKind?: "check" | "cross";
  onRemoveMark?: (mark: PoePdfMark) => void;
  handwritingEnabled?: boolean;
  onMoveComment?: (comment: PoePdfComment, next: PoePdfComment) => void;
  onRemoveComment?: (comment: PoePdfComment) => void;
  onPlaceMark: (mark: PoePdfMark) => void;
  onPlaceComment: (comment: PoePdfComment) => void;
}) {
  const [note, setNote] = useState<{ x: number; y: number; text: string } | null>(null);
  useEffect(() => { if (!handwritingEnabled) setNote(null); }, [handwritingEnabled]);
  const drag = useRef<{comment: PoePdfComment; startX: number; startY: number; x: number; y: number} | null>(null);
  const [dragPosition, setDragPosition] = useState<{comment:PoePdfComment; x:number; y:number} | null>(null);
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
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 3);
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

  function placeAnnotation(event: ReactMouseEvent<SVGSVGElement>, kind = markKind ?? "check") {
    if ((!placementEnabled && !commentPlacementEnabled && !handwritingEnabled) || !viewport) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * viewport.width / bounds.width;
    const y = (event.clientY - bounds.top) * viewport.height / bounds.height;
    if (handwritingEnabled) {
      const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y);
      setNote({x: Math.max(8, Math.min(viewport.width / viewport.scale - 100, pdfX)), y: Math.max(100, pdfY), text: ""});
      return;
    }
    if (placementEnabled) {
      const markWidth = kind === "cross" ? viewport.height * 0.0675 : viewport.width * 0.195;
      // Preserve the original width, but keep the tick's shape independent of page proportions.
      const markHeight = kind === "cross" ? markWidth : markWidth * 0.75;
      const left = Math.max(0, Math.min(viewport.width - markWidth, x - markWidth / 2));
      const top = Math.max(0, Math.min(viewport.height - markHeight, y - markHeight / 2));
      const screenPoints: [number, number][] = kind === "cross" ? [
        [left, top], [left + markWidth, top + markHeight],
        [left + markWidth, top], [left, top + markHeight],
      ] : [
        [left, top + markHeight * 0.52],
        [left + markWidth * 0.3, top + markHeight],
        [left + markWidth, top],
      ];
      const points = screenPoints.map(([screenX, screenY]) => {
        const [pdfX, pdfY] = viewport.convertToPdfPoint(screenX, screenY);
        return { x: pdfX, y: pdfY };
      });
      onPlaceMark({
        kind,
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
            cursor: placementEnabled || commentPlacementEnabled || handwritingEnabled ? "crosshair" : "default",
            pointerEvents: placementEnabled || commentPlacementEnabled || handwritingEnabled || onRemoveMark ? "auto" : "none",
          }}
          onClick={event => placeAnnotation(event, "check")}
          onContextMenu={event => {
            if (!placementEnabled || commentPlacementEnabled || handwritingEnabled) return;
            placeAnnotation(event, "cross");
          }}
        >
          {marks.map((mark, index) => {
            const points = mark.points.map((point) => viewport.convertToViewportPoint(point.x, point.y));
            const path = points.map(([x, y], pointIndex) => `${pointIndex && !(mark.kind === "cross" && pointIndex === 2) ? "L" : "M"}${x} ${y}`).join(" ");
            const color = POE_MARK_COLORS.find((option) => option.id === mark.colorId);
            return color && <g
              key={index}
              className="poe-pdf-mark"
            >
              <path
                className="poe-pdf-mark-hit-area"
                d={path}
                fill="none"
                stroke="transparent"
                strokeWidth={Math.max(24, mark.thickness * viewport.scale * 4)}
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents={onRemoveMark ? "stroke" : "none"}
                style={{ cursor: onRemoveMark ? "pointer" : undefined }}
                onClick={event => { if (onRemoveMark) { event.stopPropagation(); onRemoveMark(mark); } }}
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
      {viewport && note && handwritingEnabled && (() => {
        const [x, y] = viewport.convertToViewportPoint(note.x, note.y);
        return <div className="poe-handwriting-composer" style={{left: x, top: y, width: Math.min(240, viewport.width - x)}}>
          <textarea autoFocus aria-label="Handwritten note" maxLength={300} placeholder="Type your note?" value={note.text} onChange={event => setNote({...note, text:event.target.value})} />
          <div className="poe-handwriting-actions"><button type="button" className="poe-toolbar-icon" aria-label="Add handwritten note" data-tooltip="Add note" disabled={!note.text.trim()} onClick={() => {
            onPlaceComment({pageNumber, x:note.x, y:note.y, text:note.text.trim(), colorId:selectedColor, handwritten:true}); setNote(null);
          }}><Icon name="check" size={16} /></button>
          <button type="button" className="poe-toolbar-icon" aria-label="Cancel handwritten note" data-tooltip="Cancel" onClick={() => setNote(null)}><Icon name="close" size={16} /></button></div>
        </div>;
      })()}
      {viewport && comments.map((comment, index) => {
        const color = POE_MARK_COLORS.find((option) => option.id === comment.colorId);
        if (!color) return null;
        const [x, y] = viewport.convertToViewportPoint(dragPosition?.comment === comment ? dragPosition.x : comment.x, dragPosition?.comment === comment ? dragPosition.y : comment.y);
        return <div
          key={`${comment.pageNumber}-${index}`}
          className={comment.handwritten ? "poe-pdf-handwritten" : "poe-pdf-comment"}
          data-movable={comment.handwritten && !!onMoveComment || undefined}
          tabIndex={comment.handwritten && onMoveComment ? 0 : undefined}
          aria-label={comment.handwritten && onMoveComment ? "Move handwritten note" : undefined}
          onPointerDown={event => {
            if (!comment.handwritten || !onMoveComment) return;
            event.preventDefault(); event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {comment, startX:event.clientX, startY:event.clientY, x:comment.x, y:comment.y};
          }}
          onPointerMove={event => {
            const active=drag.current;
            if (!active || active.comment !== comment) return;
            const [sx,sy]=viewport.convertToViewportPoint(comment.x,comment.y);
            const [px,py]=viewport.convertToPdfPoint(sx+event.clientX-active.startX,sy+event.clientY-active.startY);
            active.x=Math.max(8,Math.min(viewport.width/viewport.scale-100,px));
            active.y=Math.max(100,Math.min(viewport.height/viewport.scale-8,py));
            setDragPosition({comment,x:active.x,y:active.y});
          }}
          onPointerUp={event => {
            const active=drag.current; if (!active || active.comment!==comment) return;
            event.stopPropagation(); drag.current=null; setDragPosition(null);
            if (active.x!==comment.x || active.y!==comment.y) onMoveComment?.(comment,{...comment,x:active.x,y:active.y});
          }}
          onPointerCancel={() => {drag.current=null;setDragPosition(null);}}
          onClick={event => event.stopPropagation()}
          onKeyDown={event => {
            if (onRemoveComment && (event.key==="Delete" || event.key==="Backspace")) {event.preventDefault();event.stopPropagation();onRemoveComment(comment);return;}
            if (!onMoveComment || !comment.handwritten || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            onMoveComment(comment,{...comment,x:Math.max(8,Math.min(viewport.width/viewport.scale-100,comment.x+(event.key==="ArrowRight"?2:event.key==="ArrowLeft"?-2:0))),y:Math.max(100,Math.min(viewport.height/viewport.scale-8,comment.y+(event.key==="ArrowUp"?2:event.key==="ArrowDown"?-2:0)))});
          }}
          style={{
            left: `${x / viewport.width * 100}%`,
            top: `${y / viewport.height * 100}%`,
            color: color.hex,
            borderColor: color.hex,
            ...(comment.handwritten ? {fontSize:18 * viewport.scale, lineHeight:`${24 * viewport.scale}px`, width:Math.min(220, viewport.width / viewport.scale - comment.x - 12) * viewport.scale} : {}),
          }}
        ><span>{comment.text}</span>{onRemoveComment && <button type="button" className="poe-note-remove poe-toolbar-icon" aria-label="Remove note" data-tooltip="Remove note" onPointerDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();onRemoveComment(comment);}}><Icon name="close" size={14} /></button>}</div>;
      })}
      {error && <p className="poe-pdf-page-error" role="alert">Page {pageNumber}: {error}</p>}
    </div>
  );
}
