import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";

export function UnitTabButton({ label, icon, image, selected, editable, onSelect, onRename }: {
  label: string;
  icon: string;
  image?: string;
  selected: boolean;
  editable: boolean;
  onSelect: () => void;
  onRename: (label: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(label);
  const cancelled = useRef(false);
  const selectTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(selectTimer.current), []);
  const save = () => {
    if (!cancelled.current) {
      const next = draft.replace(/\s+/g, " ").trim();
      if (next && next !== label) onRename(next);
    }
    setEditing(false);
  };
  const className = `tab${selected ? " active" : ""}${image ? " unit-image-tab" : ""}`;
  const artwork = image ? <img src={image} alt="" width="32" height="32" /> : <Icon name={icon} size={16} />;
  if (editing && editable) return <div className={className} role="presentation">
    {artwork}
    <input autoFocus className="unit-tab-name-input" aria-label={`Rename ${label} tab`}
      value={draft} maxLength={80} onFocus={event => event.currentTarget.select()}
      onChange={event => setDraft(event.target.value)} onBlur={save}
      onKeyDown={event => {
        if (event.key === "Enter") { event.preventDefault(); save(); }
        if (event.key === "Escape") { event.preventDefault(); cancelled.current = true; setEditing(false); }
      }} />
  </div>;
  return <button type="button" role="tab" aria-selected={selected} className={className}
    data-app-tooltip={editable ? "Double-click or press F2 to rename this tab" : undefined}
    onClick={event => {
      // Allow the second click to start editing before navigation remounts the tab bar.
      if (!editable || event.detail === 0) { onSelect(); return; }
      clearTimeout(selectTimer.current);
      selectTimer.current = setTimeout(onSelect, 250);
    }} onDoubleClick={() => {
      if (!editable) return;
      clearTimeout(selectTimer.current);
      cancelled.current = false; setDraft(label); setEditing(true);
    }} onKeyDown={event => {
      if (!editable || event.key !== "F2") return;
      clearTimeout(selectTimer.current);
      event.preventDefault(); cancelled.current = false; setDraft(label); setEditing(true);
    }}>
    {artwork}{label}
  </button>;
}
