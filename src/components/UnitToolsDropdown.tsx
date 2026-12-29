import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../icons";
import "./unit-tools-dropdown.css";

export function UnitToolsDropdown({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) ref.current.open = false;
    };
    const select = (event: MouseEvent) => {
      const action = (event.target as Element).closest("button:not(:disabled), a[href]");
      if (!action || !ref.current?.contains(action)) return;
      ref.current.open = false;
      ref.current.querySelector("summary")?.focus();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !ref.current?.open) return;
      event.stopPropagation();
      ref.current.open = false;
      ref.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("click", select);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("click", select);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return <details className="unit-tools-dropdown" ref={ref}>
    <summary>Tools <Icon name="chevronDown" size={13} /></summary>
    <div className="unit-tools-panel" aria-label="Unit tools">
      <div className="unit-management-actions">{children}</div>
    </div>
  </details>;
}
