import "./editing-sidebar-compact.css";
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons";
import { usePhoneView } from "./usePhoneView";
import { editingArtwork } from "../lib/editingArtwork";

type EditingContextValue = {
  target: HTMLElement | null;
  register: (id: string) => () => void;
};

const EditingContext = createContext<EditingContextValue | null>(null);

export function InlineEditingTools({ children }: { children: ReactNode }) {
  return <EditingContext.Provider value={null}>{children}</EditingContext.Provider>;
}

/** True when editing tools render in place (full-screen editor or no provider) instead of in the sidebar. */
export function useInlineEditing() {
  return useContext(EditingContext) === null;
}

export function EditingProvider({ children }: { children: ReactNode }) {
  const phone = usePhoneView();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [editors, setEditors] = useState<string[]>([]);
  const [register] = useState(() => (id: string) => {
    setEditors(current => [...current, id]);
    return () => setEditors(current => current.filter(editor => editor !== id));
  });
  const active = !phone && editors.length > 0;
  return (
    <EditingContext.Provider value={{ target, register }}>
      <div className={`editing-layout${active ? " editing-layout-active" : ""}`}>
        {children}
        <aside className="editing-sidebar" aria-label="Editing tools" hidden={!active}>
          <header className="editing-sidebar-header">
            <img className="editing-sidebar-art" src="/images/checklist/sum-pa.svg" alt="" width="48" height="48" /><div><h2 className="editing-sidebar-title">Editing tools</h2><p>Edit content and settings.</p></div>
          </header>
          <div id="editing-sidebar-groups" className="editing-sidebar-groups" ref={setTarget} />
        </aside>
      </div>
    </EditingContext.Provider>
  );
}

export function EditingTools({ active, title, children, description, order = 50, defaultOpen = true, headerAction, standalone = false }: {
  active: boolean;
  title: string;
  children: ReactNode;
  description?: string;
  order?: number;
  defaultOpen?: boolean;
  headerAction?: ReactNode;
  standalone?: boolean;
}) {
  const context = useContext(EditingContext);
  const phone = usePhoneView();
  const id = useId();
  const register = context?.register;
  useEffect(() => {
    if (active && !phone && register) return register(id);
  }, [active, phone, register, id]);
  if (!active || phone) return null;
  const group = standalone ? <div className="editing-tool-action" style={{ order }}>{children}</div> : <details className="editing-tool-group" open={defaultOpen} style={{ order }}>
    <summary><img className="editing-group-art" src={editingArtwork(title)} alt="" width="32" height="32" /><h3>{title}</h3><Icon name="chevronDown" size={16} />{headerAction}</summary>
    <div className="editing-tool-group-body">
      {description && <p className="editing-tool-description">{description}</p>}
      {children}
    </div>
  </details>;
  return context?.target ? createPortal(group, context.target) : group;
}
