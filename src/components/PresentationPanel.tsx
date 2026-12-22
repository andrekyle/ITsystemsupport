import { useContext, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons";
import { DocumentActionsTargetContext } from "./DocumentActions";
import "./presentation-panel.css";

export function PresentationPanel({ unitCode, title, actions, toolbar, children }: {
  unitCode: string;
  title?: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const actionsTarget = useContext(DocumentActionsTargetContext);
  const primaryAction = actions && <span className="presentation-primary-action">{actions}</span>;
  return <section className="presentation-panel" aria-label="Facilitator presentation">
    {actionsTarget && primaryAction && createPortal(primaryAction, actionsTarget)}
    <header className="presentation-panel-heading">
      <div className="presentation-heading-copy"><img className="presentation-heading-art" src="/images/learning-activities/presentation.svg" alt="" width="64" height="64" /><div><span className="presentation-unit">Unit standard {unitCode}</span><h2>Facilitator presentation</h2><p>{title || "One presentation at a time for this unit standard."}</p></div></div>
      {((actions && !actionsTarget) || toolbar) && <div className="presentation-controls">
        {!actionsTarget && primaryAction}
        {toolbar && <div className="presentation-panel-toolbar">{toolbar}</div>}
      </div>}
    </header>
    <div className="presentation-panel-content">{children}</div>
  </section>;
}

export function PresentationEmptyState({ staff, hasSource = false }: { staff: boolean; hasSource?: boolean }) {
  return <div className="presentation-empty">
    <img className="presentation-empty-art" src="/images/learning-activities/presentation.svg" alt="" width="180" height="180" />
    <h3>{hasSource ? "Add a PDF to present these slides" : "No presentation uploaded"}</h3>
    <p>{staff ? "Upload a PDF up to 10 MB. Export PowerPoint slides as a PDF first. Replacing the PDF updates this presentation." : "Your facilitator has not uploaded a presentation yet."}</p>
  </div>;
}

export function PresentationSource({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  return <section className="presentation-source">
    <button type="button" className="presentation-source-toggle" aria-expanded={open} aria-controls={contentId} onClick={() => setOpen(value => !value)}>
      <span className="presentation-source-icon"><Icon name="presenter" size={21}/></span>
      <span className="presentation-source-copy"><span className="presentation-source-title">PowerPoint source <span className="presentation-source-badge">Optional</span></span><span className="presentation-source-description">Keep the editable slides with this presentation.</span></span>
      <span className="presentation-source-chevron" aria-hidden="true"><Icon name="chevronDown" size={18}/></span>
    </button>
    <div id={contentId} className="presentation-source-actions" hidden={!open}>{children}</div>
  </section>;
}
