import { useEffect } from "react";
import { Modal } from "./Modal";
import "./qualification-pack-upload-help.css";

const example = [
  { name: "01 Professional Team Development", units: [
    { name: "12433 Use communication techniques effectively", files: ["Learner guide.pdf", "Workbook.docx", "Presentation.pptx"] },
    { name: "252037 Build teams to achieve goals and objectives", files: ["Assessment.pdf", "Evidence tracker.xlsx"] },
  ] },
  { name: "02 Professional Conflict and Change Management", units: [
    { name: "114226 Interpret and manage conflicts within the workplace", files: ["Learner guide.pdf", "Activities.docx"] },
  ] },
];

function ExplorerIcon({ file }: { file?: string }) {
  if (!file) return <svg className="ob-explorer-icon ob-explorer-folder" viewBox="0 0 24 24" aria-hidden="true"><path fill="#d99b16" d="M2 5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v11H2Z" /><path fill="#ffce52" d="M2 9h20v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" /><path fill="#ffe49a" d="M2 9h20v2H2Z" /></svg>;
  const extension = file.split(".").pop()?.toLowerCase();
  const kind = extension === "pdf" ? "pdf" : extension === "docx" ? "word" : extension === "pptx" ? "powerpoint" : extension === "xlsx" ? "excel" : "file";
  const label = kind === "word" ? "W" : kind === "powerpoint" ? "P" : kind === "excel" ? "X" : kind === "pdf" ? "PDF" : "FILE";
  return <svg className={`ob-explorer-icon ob-explorer-${kind}`} viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 2h10l5 5v15H5Z" /><path fill="#fff" opacity=".5" d="M15 2v6h5Z" /><path stroke="#fff" strokeWidth="1.2" opacity=".65" d="M8 11h9M8 14h9M8 17h9" /><rect x="1" y="10" width="16" height="11" rx="2" fill="currentColor" /><text x="9" y="18" textAnchor="middle" fill="#fff" fontFamily="Segoe UI, sans-serif" fontWeight="700" fontSize={kind === "pdf" || kind === "file" ? "5.5" : "9"}>{label}</text></svg>;
}

export function QualificationPackUploadHelp({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>(".ob-upload-guide");
    dialog?.querySelector<HTMLButtonElement>("button")?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key === "Tab" && dialog) {
        const buttons = dialog.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previous?.focus(); };
  }, [onClose]);

  return <Modal title="How to upload a qualification pack" className="ob-upload-guide" showCloseButton onClose={onClose}
    actions={<button type="button" className="btn ghost" onClick={onClose}>Close guide</button>}>
    <p>Prepare one main folder per qualification or skills programme, with the learning materials organised inside it.</p>
    <figure className="ob-guide-diagram">
      <a href="/images/quali9.png" target="_blank" rel="noopener noreferrer" aria-label="Open Generic Management folder diagram at full size in a new tab">
        <img src="/images/quali9.png" width="1199" height="1312" alt="Generic Management SAQA 59201 folder diagram: one qualification folder contains module folders, each module contains coded unit-standard folders, and each unit-standard folder contains its learning materials." />
      </a>
      <figcaption>Qualification → module → unit standard → learning materials. <a href="/images/quali9.png" target="_blank" rel="noopener noreferrer">Open full-size diagram (new tab)</a></figcaption>
    </figure>
    <h2>Example: Generic Management · SAQA 59201</h2>
    <p className="ob-guide-caption">Example excerpt from the app’s programme structure. Repeat for every module and unit standard in your approved training plan.</p>
    <div className="ob-guide-tree" aria-label="Example qualification folder structure"><div className="ob-explorer-title"><ExplorerIcon /><span>File Explorer</span><span className="ob-explorer-example">Example folder layout</span></div><div className="ob-explorer-path">This PC <span aria-hidden="true">/</span> Documents <span aria-hidden="true">/</span> 59201 Generic Management</div><div className="ob-explorer-columns"><span>Name</span><span>Type</span></div><div className="ob-explorer-content">
      <div className="ob-guide-folder"><ExplorerIcon /><strong>59201 Generic Management</strong></div>
      <ul>{example.map(module => <li key={module.name}>
        <div className="ob-guide-folder"><ExplorerIcon /><span>{module.name}</span></div>
        <ul>{module.units.map(unit => <li key={unit.name}>
          <div className="ob-guide-folder"><ExplorerIcon /><span>{unit.name}</span></div>
          <ul>{unit.files.map(file => <li key={file}><div className="ob-guide-file"><ExplorerIcon file={file} /><span>{file}</span><small className="ob-explorer-type">{file.endsWith(".pdf") ? "PDF document" : file.endsWith(".docx") ? "Word document" : file.endsWith(".xlsx") ? "Excel worksheet" : file.endsWith(".pptx") ? "PowerPoint presentation" : "File"}</small></div></li>)}</ul>
        </li>)}</ul>
      </li>)}</ul>
    </div>
    </div>
    <h2>Example: QCTO knowledge module · 242101-000-00-KM-01</h2>
    <p>For a QCTO curriculum module, the coded folder is itself the learning module. Put its documents directly inside it; you do not need another unit-standard folder underneath.</p>
    <div className="ob-guide-tree" aria-label="Example QCTO module folder structure">
      <div className="ob-explorer-title"><ExplorerIcon /><span>File Explorer</span><span className="ob-explorer-example">QCTO curriculum example</span></div>
      <div className="ob-explorer-path">This PC <span aria-hidden="true">/</span> Documents <span aria-hidden="true">/</span> [Qualification ID and title]</div>
      <div className="ob-explorer-columns"><span>Name</span><span>Type</span></div>
      <div className="ob-explorer-content">
        <div className="ob-guide-folder"><ExplorerIcon /><strong>[Qualification ID and title]</strong></div>
        <ul><li>
          <div className="ob-guide-folder"><ExplorerIcon /><span>Knowledge Modules</span></div>
          <ul><li>
            <div className="ob-guide-folder"><ExplorerIcon /><span>242101-000-00-KM-01</span></div>
            <ul>{["Learner guide.pdf", "Workbook.docx", "Presentation.pptx", "Assessment.pdf"].map(file => <li key={file}>
              <div className="ob-guide-file"><ExplorerIcon file={file} /><span>{file}</span><small className="ob-explorer-type">{file.endsWith(".pdf") ? "PDF document" : file.endsWith(".docx") ? "Word document" : "PowerPoint presentation"}</small></div>
            </li>)}</ul>
          </li></ul>
        </li></ul>
      </div>
    </div>
    <ul className="ob-guide-steps">
      <li><strong>Keep the full module code.</strong> Use 242101-000-00-KM-01 exactly as supplied. You may append its official module title after the code.</li>
      <li><strong>Keep module groups separate.</strong> Place other KM-coded modules alongside it under Knowledge Modules. Put PM-coded modules under Practical Skills Modules and WM-coded modules under Work Experience Modules, where required by the curriculum.</li>
      <li><strong>Use the actual parent qualification details.</strong> Replace [Qualification ID and title] with the correct registration ID and title. The module code is not the qualification’s SAQA ID, and this is a separate example from Generic Management 59201.</li>
      <li><strong>Upload the main qualification folder.</strong> Choose folder should include all module groups, coded folders and their learning materials.</li>
    </ul>
    <p><strong>Why this works:</strong> the complete code identifies a learning module, its parent folder identifies the module group, and its documents stay together. The app can recognise the coded folder without requiring an extra nested unit-standard folder.</p>
    <h2>Prepare your folder</h2>
    <ol className="ob-guide-steps">
      <li><strong>Name the main folder clearly.</strong><p>Include the exact programme code and title. Add the NQF level and credits only when confirmed by the approved programme document.</p></li>
      <li><strong>Create folders for the main course sections.</strong><p>Follow the actual curriculum. Prefix names with 01, 02, etc. to make the intended order clear.</p></li>
      <li><strong>Put each topic's documents together.</strong><p>Keep its guide, workbook, activities and assessments inside the matching topic folder.</p></li>
      <li><strong>Keep official codes exactly as supplied.</strong><p>For SAQA unit standards, include the unit-standard code and title. For QCTO modules, preserve any official KM/PM/WM codes. Leave uncoded topics uncoded.</p></li>
    </ol>
    <h2>Upload and review</h2>
    <ol className="ob-guide-steps" start={5}>
      <li><strong>Upload the whole folder using Choose folder.</strong><p>Choose Upload pack, select the folder upload option, then select the main qualification folder. Check that the upload review retains its subfolders. Empty folders may not be included, so each resource folder should contain its actual materials. Confirm the selection, complete the pack name and access settings, then upload. The current pack limit is 500 MB in total.</p></li>
      <li><strong>Check the uploaded pack before creating the course.</strong><p>Confirm that every module, unit-standard folder and document is present. An administrator can then choose Create course, select the pack and read it. Review the qualification details, module assignments, unit metadata and AI suggestions before creating the course.</p></li>
    </ol>
    <div className="ob-guide-note"><strong>Why this matters</strong><p>The course builder reads the pack name and folder paths, not the contents of the documents, to suggest course structure. Clear nesting tells it which resources belong together; descriptive names identify their purpose; official codes support the appropriate metadata lookup. A pile of loose files leaves those relationships unclear. Always review the generated structure.</p></div>
    <h2>Using a QCTO programme instead?</h2>
    <p>Keep its exact programme code, including an SP prefix where supplied, and follow its approved curriculum. Preserve official KM/PM/WM module codes when present. Topics without codes can remain resource folders; do not invent SAQA unit-standard codes or force the Generic Management structure onto a different programme.</p>
  </Modal>;
}
