import type { ReactNode } from "react";
import { Icon } from "../icons";
import "./presentation-panel.css";

export function PresentationPanel({ unitCode, title, actions, toolbar, children }: {
  unitCode: string;
  title?: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return <section className="presentation-panel" aria-label="Facilitator presentation">
    <header className="presentation-panel-heading">
      <div><span className="presentation-unit">Unit standard {unitCode}</span><h2>Facilitator presentation</h2><p>{title || "One presentation at a time for this unit standard."}</p></div>
      {actions && <div className="presentation-primary-action">{actions}</div>}
    </header>
    {toolbar && <div className="presentation-panel-toolbar">{toolbar}</div>}
    <div className="presentation-panel-content">{children}</div>
  </section>;
}

export function PresentationEmptyState({ staff, hasSource = false }: { staff: boolean; hasSource?: boolean }) {
  return <div className="presentation-empty">
    <Icon name="presenter" size={32} />
    <h3>{hasSource ? "Add a PDF to present these slides" : "No presentation uploaded"}</h3>
    <p>{staff ? "Upload a PDF up to 10 MB. Export PowerPoint slides as a PDF first. Replacing the PDF updates this presentation." : "Your facilitator has not uploaded a presentation yet."}</p>
  </div>;
}
