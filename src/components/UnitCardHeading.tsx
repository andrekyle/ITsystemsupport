import { useEffect, useRef, useState, type ReactNode, type PointerEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { UnitCardLayout } from "../data/courses";

const DEFAULT_LAYOUT: UnitCardLayout = { x: 0, y: 0, width: 90, height: 0 };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** One course-wide layout, measured relative to each card's available width. */
export function UnitCardHeading({ layout = DEFAULT_LAYOUT, editable, toolsTargetId, onChange, children }: {
  layout?: UnitCardLayout;
  editable: boolean;
  toolsTargetId: string;
  onChange: (layout: UnitCardLayout) => void;
  children: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [toolsTarget, setToolsTarget] = useState<HTMLElement | null>(null);
  useEffect(() => { setToolsTarget(editable ? document.getElementById(toolsTargetId) : null); }, [editable, toolsTargetId]);
  const gesture = useRef<{ pointer: number; mode: "move" | "resize"; left: number; top: number; width: number; initial: UnitCardLayout }>();
  function start(event: PointerEvent<HTMLButtonElement>, mode: "move" | "resize") {
    if (event.button !== 0 || !stage.current) return;
    event.preventDefault();
    event.stopPropagation();
    const heading = stage.current.querySelector<HTMLElement>(".module-unit-heading")!;
    gesture.current = { pointer: event.pointerId, mode, left: event.clientX, top: event.clientY,
      width: stage.current.clientWidth, initial: { ...layout, height: heading.offsetHeight } };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function adjust(initial: UnitCardLayout, mode: "move" | "resize", dx: number, dy: number) {
    return mode === "move"
      ? { ...initial, x: clamp(initial.x + dx, 0, 100 - initial.width), y: clamp(initial.y + dy, 0, 200) }
      : { ...initial, width: clamp(initial.width + dx, 25, 100 - initial.x), height: clamp(initial.height + dy, 40, 500) };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId || !current.width) return;
    onChange(adjust(current.initial, current.mode, (event.clientX - current.left) / current.width * 100, event.clientY - current.top));
  }
  function key(event: KeyboardEvent<HTMLButtonElement>, mode: "move" | "resize") {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 10 : 1;
    const initial = { ...layout, height: stage.current?.querySelector<HTMLElement>(".module-unit-heading")?.offsetHeight ?? layout.height };
    onChange(adjust(initial, mode, event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0,
      event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0));
  }
  const handle = (mode: "move" | "resize") => <button type="button" className={`unit-heading-${mode}`}
    aria-label={`${mode === "move" ? "Move" : "Resize"} all unit card headings`}
    data-app-tooltip={`${mode === "move" ? "Drag to move" : "Drag to resize"} all headings. Arrow keys adjust; Shift makes larger changes.`}
    onClick={event => event.stopPropagation()} onPointerDown={event => start(event, mode)} onPointerMove={move}
    onPointerUp={() => { gesture.current = undefined; }} onPointerCancel={() => { gesture.current = undefined; }}
    onLostPointerCapture={() => { gesture.current = undefined; }} onKeyDown={event => key(event, mode)}>
    {mode === "move" ? "Move" : "Resize"}
  </button>;
  return <div ref={stage} className={`unit-heading-stage${editable ? " is-editing" : ""}`} style={{ paddingTop: layout.y }}>
    <div className="module-unit-heading" style={{ marginLeft: `${layout.x}%`, width: `${layout.width}%`, minHeight: layout.height }}>
      {children}
      {editable && toolsTarget && createPortal(<>{handle("move")}{handle("resize")}</>, toolsTarget)}
    </div>
  </div>;
}
