import { useId, useState, type ReactNode } from "react";
import { Icon } from "../icons";

export function ManagementSetting({ title, description, icon, children }: {
  title: string; description: string; icon: string; children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  return <section className="management-setting">
    <div className="management-setting-row">
      <span className="management-setting-icon"><Icon name={icon} size={23} /></span>
      <div className="management-setting-copy"><h3 id={`${id}-title`}>{title}</h3><p>{description}</p></div>
      <button type="button" className="management-setting-action" aria-expanded={open} aria-controls={id}
        aria-label={`${open ? "Close" : "Setup"} ${title.toLowerCase()}`}
        onClick={() => { setVisited(true); setOpen(value => !value); }}>{open ? "Close" : "Setup"}</button>
    </div>
    <div id={id} className="management-setting-body" role="region" aria-labelledby={`${id}-title`} hidden={!open}>
      {visited && children}
    </div>
  </section>;
}
