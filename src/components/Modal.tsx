import type { ReactNode } from "react";
import { useState } from "react";

/** In-app modal dialog — replaces browser popups so all prompts share the app UI. */
export function Modal({
  title,
  children,
  actions,
  className,
  onClose,
  showCloseButton = false,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
  onClose: () => void;
  className?: string;
  showCloseButton?: boolean;
}) {
  // Dismissal is handled only by explicit actions so drafts survive stray clicks.
  return (
    <div className="modal-overlay no-print">
      <div
        className={`modal-card${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-title">{title}{showCloseButton && <button type="button" className="btn ghost modal-close" aria-label="Close dialog" onClick={onClose}>×</button>}</div>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">{actions}</div>
      </div>
    </div>
  );
}

/** Confirmation dialog with app-styled buttons. */
export function ConfirmModal({
  title,
  message,
  confirmLabel = "OK",
  cancelLabel = "Cancel",
  danger,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={() => { if (!busy) onCancel(); }}
      actions={
        <>
          <button className="btn ghost" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button className={`btn ${danger ? "danger" : "solid"}`} disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </>
      }
    >
      {message}
    </Modal>
  );
}

/** Text-input dialog (replaces window.prompt). */
export function PromptModal({
  title,
  message,
  placeholder,
  confirmLabel = "OK",
  cancelLabel = "Cancel",
  onSubmit,
  onCancel,
}: {
  title: string;
  message?: ReactNode;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  return (
    <Modal
      title={title}
      onClose={onCancel}
      actions={
        <>
          <button className="btn ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button className="btn primary" onClick={() => onSubmit(value)}>
            {confirmLabel}
          </button>
        </>
      }
    >
      {message && <p style={{ margin: "0 0 10px" }}>{message}</p>}
      <div className="field" style={{ marginBottom: 0 }}>
        <input
          autoFocus
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSubmit(value);
          }}
        />
      </div>
    </Modal>
  );
}

/** Notice dialog (replaces window.alert). */
export function AlertModal({
  title = "Notice",
  message,
  onClose,
}: {
  title?: string;
  message: ReactNode;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      actions={
        <button className="btn primary" onClick={onClose}>
          OK
        </button>
      }
    >
      {message}
    </Modal>
  );
}
