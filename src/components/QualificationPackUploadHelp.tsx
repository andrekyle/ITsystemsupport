import { useEffect } from "react";
import { Modal } from "./Modal";
import { Icon } from "../icons";
import "./qualification-pack-upload-help.css";

const example = [
  { name: "01 Professional Team Development", units: [
    { name: "12433 Use communication techniques effectively", files: ["Learner guide.pdf", "Workbook.docx"] },
    { name: "252037 Build teams to achieve goals and objectives", files: ["Assessment.pdf"] },
  ] },
  { name: "02 Professional Conflict and Change Management", units: [
    { name: "114226 Interpret and manage conflicts within the workplace", files: ["Learner guide.pdf", "Activities.docx"] },
  ] },
];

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
    <p>Prepare one main folder per qualification. Keep its modules, unit standards and learning materials together, then upload the whole folder.</p>
    <h2>Example: Generic Management · SAQA 59201</h2>
    <p className="ob-guide-caption">Example excerpt from the app’s programme structure. Repeat for every module and unit standard in your approved training plan.</p>
    <div className="ob-guide-tree" aria-label="Example qualification folder structure">
      <div className="ob-guide-folder"><Icon name="folder" size={18} /><strong>59201 Generic Management</strong></div>
      <ul>{example.map(module => <li key={module.name}>
        <div className="ob-guide-folder"><Icon name="folder" size={17} /><span>{module.name}</span></div>
        <ul>{module.units.map(unit => <li key={unit.name}>
          <div className="ob-guide-folder"><Icon name="folder" size={17} /><span>{unit.name}</span></div>
          <ul>{unit.files.map(file => <li key={file}><div className="ob-guide-file"><Icon name="document" size={16} /><span>{file}</span></div></li>)}</ul>
        </li>)}</ul>
      </li>)}</ul>
    </div>
    <h2>Prepare your folder</h2>
    <ol className="ob-guide-steps">
      <li><strong>Name the main folder with the qualification code and title.</strong><p>For example, “59201 Generic Management”. This identifies the qualification and keeps it separate from other packs.</p></li>
      <li><strong>Create a folder for each module.</strong><p>Use your approved training plan’s module names. Prefix them with 01, 02 and so on to make their intended order clear. Modules group related unit standards into course sections.</p></li>
      <li><strong>Put each unit standard inside its correct module.</strong><p>Use the exact unit-standard code and title in its folder name. The code supports metadata lookups; the folder’s location tells the app which module it belongs to. Avoid vague names such as “Unit 1” and duplicate unit-standard folders.</p></li>
      <li><strong>Add the matching learning materials.</strong><p>Put guides, workbooks, presentations, activities and assessments inside the relevant unit-standard folder. Use clear filenames and include the actual documents. Empty folders may not be included in browser uploads.</p></li>
    </ol>
    <h2>Upload and review</h2>
    <ol className="ob-guide-steps" start={5}>
      <li><strong>Choose Upload pack, then the folder upload option.</strong><p>Select Choose folder and pick the main qualification folder, including all its subfolders. Check the selected files and their paths, confirm the selection, complete the pack name and access settings, then upload. The current pack limit is 500 MB in total.</p></li>
      <li><strong>Check the uploaded pack before creating the course.</strong><p>Confirm that every module, unit-standard folder and document is present. An administrator can then choose Create course, select the pack and read it. Review the qualification details, module assignments, unit metadata and AI suggestions before creating the course.</p></li>
    </ol>
    <div className="ob-guide-note"><strong>Why the folder structure matters</strong><p>The course builder reads the pack name and folder paths to suggest the course structure. It does not read the documents’ contents during that step. Clear folder names and nesting establish the relationships; your files supply the learning materials. AI descriptions and outcomes still need your review.</p></div>
    <h2>Using a QCTO programme instead?</h2>
    <p>Keep its exact programme code, including an SP prefix where supplied, and follow its approved curriculum. Preserve official KM/PM/WM module codes when present. Topics without codes can remain resource folders; do not invent SAQA unit-standard codes or force the Generic Management structure onto a different programme.</p>
  </Modal>;
}
