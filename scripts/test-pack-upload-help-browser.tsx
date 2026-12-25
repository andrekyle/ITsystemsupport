import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QualificationPackUploadHelp } from "../src/components/QualificationPackUploadHelp";
import "../src/styles.css";
import "../src/design-system.css";

function Fixture() {
  const [open, setOpen] = useState(false);
  return <div className="qualification-packs"><div className="ob-toolbar"><div className="ob-toolbar-actions"><button className="btn sm ob-upload-guide-button" onClick={() => setOpen(true)}>How to upload a qualification pack</button></div></div>{open && <QualificationPackUploadHelp onClose={() => setOpen(false)} />}</div>;
}
createRoot(document.getElementById("fixture")!).render(<Fixture />);
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
async function test() {
  await tick();
  const trigger = document.querySelector<HTMLButtonElement>(".ob-upload-guide-button")!;
  for (const theme of ["light", "dark"]) {
    document.documentElement.dataset.theme = theme;
    trigger.focus(); trigger.click(); await tick();
    const dialog = document.querySelector<HTMLElement>(".ob-upload-guide")!;
    assert(dialog.textContent?.includes("59201 Generic Management"), "Generic Management example is present");
    const qcto = dialog.querySelector<HTMLElement>('[aria-label="Example QCTO module folder structure"]')!;
    assert(qcto?.textContent?.includes("242101-000-00-KM-01"), "QCTO coded module example is present");
    const moduleRow = [...qcto.querySelectorAll<HTMLElement>(".ob-guide-folder")].find(row => row.textContent === "242101-000-00-KM-01")!;
    assert(moduleRow.parentElement?.querySelectorAll(":scope > ul > li > .ob-guide-file").length === 4, "QCTO materials sit directly inside the coded module folder");
    assert(dialog.querySelectorAll(".ob-explorer-folder").length > 0, "Explorer folder icons are present");
    for (const [kind, color] of [["word", "rgb(24, 90, 189)"], ["pdf", "rgb(198, 40, 40)"], ["powerpoint", "rgb(196, 62, 28)"]]) {
      const icon = dialog.querySelector<SVGElement>(`.ob-explorer-${kind}`);
      assert(icon && getComputedStyle(icon).color === color, `${kind} files use their expected icon color`);
    }
    const body = dialog.querySelector<HTMLElement>(".modal-body")!;
    assert(body.scrollHeight > body.clientHeight, "Long instructions scroll within the body");
    const close = dialog.querySelector<HTMLButtonElement>(".modal-close")!;
    const footer = dialog.querySelector<HTMLButtonElement>(".modal-actions button")!;
    for (const control of [close, footer]) {
      const box = control.getBoundingClientRect();
      assert(box.top >= 0 && box.bottom <= innerHeight, "Both close controls stay inside the viewport");
    }
    assert(dialog.scrollWidth <= dialog.clientWidth + 1, "Guide has no horizontal overflow");
    assert(document.activeElement === close, "Focus enters the guide");
    close.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
    assert(document.activeElement === footer, "Shift+Tab keeps focus inside the guide");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await tick();
    assert(!document.querySelector(".ob-upload-guide"), "Escape closes the guide");
    assert(document.activeElement === trigger, "Focus returns to the help button");
    await new Promise(resolve => setTimeout(resolve, 200));
    assert(getComputedStyle(trigger).backgroundColor === "rgb(180, 35, 24)", `Help button is red: ${getComputedStyle(trigger).backgroundColor}`);
  }
}
test().then(() => { document.body.dataset.result = "passed"; document.getElementById("result")!.textContent = "PASS: guide scrolling, visible close controls, keyboard dismissal, focus restoration and red button in both themes."; }).catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
