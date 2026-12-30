import html2canvas from "html2canvas";
import { PDFDocument, StandardFonts } from "pdf-lib";

/** Capture the existing workbook pages; never rebuild or reflow them as text. */
export async function workbookAssessmentPdf(source: HTMLElement, learner: string, unit: string, onProgress?: (message: string) => void, signal?: AbortSignal, kind: "workbook" | "summative" = "workbook"): Promise<File> {
  signal?.throwIfAborted();
  const label = kind === "summative" ? "summative assessment" : "workbook";
  const stage = document.createElement("div");
  // Preserve the learner screen's ancestor selectors (notably the compact
  // .content workbook rules) instead of switching to the default print layout.
  if (source.closest(".content")) stage.className = "content";
  stage.style.cssText = "position:absolute;left:-20000px;top:0;width:980px;max-width:none;min-width:0;padding:0;margin:0;background:white;pointer-events:none;";
  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute("disabled");
  const originals = source.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input,textarea,select");
  const copies = clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input,textarea,select");
  originals.forEach((field, index) => {
    const copy = copies[index];
    if (!copy) return;
    copy.value = field.value;
    copy.disabled = false;
    if (field instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
      copy.checked = field.checked;
      copy.setAttribute("value", field.value);
      copy.toggleAttribute("checked", field.checked);
    }
    if (field instanceof HTMLSelectElement && copy instanceof HTMLSelectElement) {
      [...copy.options].forEach((option, optionIndex) => option.toggleAttribute("selected", field.options[optionIndex]?.selected ?? false));
    }
    if (field instanceof HTMLTextAreaElement) copy.textContent = field.value;
  });
  clone.querySelectorAll(".no-print,.document-actions,.document-signature-actions,.document-signature-file").forEach(node => node.remove());
  clone.querySelectorAll<HTMLElement>(".sheet-fit,.sheet-fit-mid,.sheet-fit-inner").forEach(node => {
    node.style.transform = "none";
    node.style.height = "auto";
    node.style.maxHeight = "none";
    if (!node.classList.contains("sheet-fit-inner")) node.style.width = "auto";
  });
  stage.append(clone); document.body.append(stage);
  try {
    await document.fonts.ready;
    signal?.throwIfAborted();
    await Promise.all([...clone.querySelectorAll("img")].map(async image => {
      let url: string | undefined;
      try {
        const timeout = AbortSignal.timeout(30000);
        const response = await fetch(image.currentSrc || image.src, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
        if (!response.ok) throw new Error("Image unavailable");
        url = URL.createObjectURL(await response.blob());
        const bitmap = new Image(); bitmap.src = url; await bitmap.decode();
        // SVG foreignObject images cannot load nested external resources. Embed
        // decoded pixels so logos, scans and signatures survive the capture.
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 2000 / Math.max(bitmap.naturalWidth, bitmap.naturalHeight));
        canvas.width = Math.max(1, Math.round(bitmap.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.naturalHeight * ratio));
        canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        image.src = canvas.toDataURL("image/png"); await image.decode();
      } catch { signal?.throwIfAborted(); throw new Error("A workbook image could not be loaded. Please retry."); }
      finally { if (url) URL.revokeObjectURL(url); }
    }));
    signal?.throwIfAborted();
    const candidates = [...clone.querySelectorAll<HTMLElement>(".lw-page,.replica-page,.clean-html-page,.srf-page,.pt-page")];
    const pages = candidates.filter(page => !candidates.some(other => other !== page && other.contains(page)));
    if (!pages.length) throw new Error("The original workbook pages are not available yet. Refresh and try again.");
    const sourceCandidates = [...source.querySelectorAll<HTMLElement>(".lw-page,.replica-page,.clean-html-page,.srf-page,.pt-page")];
    const sourcePages = sourceCandidates.filter(page => !sourceCandidates.some(other => other !== page && other.contains(page)));
    // Preserve the paper width, but measure the prepared copy's natural height.
    // Reusing the live sheet's height can shrink the cover background below its
    // information table after images, saved fields and fonts have settled.
    pages.forEach((page, index) => {
      const original = sourcePages[index];
      if (!original) return;
      Object.assign(page.style, { width: `${original.offsetWidth}px`, height: "auto", minHeight: `${original.offsetHeight}px`, boxSizing: "border-box" });
      const coverPanel = page.querySelector<HTMLElement>(".lw-cover-panel");
      if (coverPanel) coverPanel.style.flexShrink = "0";
    });
    pages.forEach(page => {
      page.style.height = `${Math.max(page.offsetHeight, page.scrollHeight)}px`;
    });
    const pdf = await PDFDocument.create();
    pdf.setTitle(`${learner} - US ${unit} completed ${label}`);
    pdf.setSubject("Original workbook layout with saved learner answers");
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (const page of pages) {
      signal?.throwIfAborted();
      onProgress?.(`Preparing ${label} page ${pages.indexOf(page) + 1} of ${pages.length}...`);
      await new Promise(resolve => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      const pageWidth = page.offsetWidth;
      const canvas = await html2canvas(page, { scale: 3, backgroundColor: "#ffffff", useCORS: true, foreignObjectRendering: true,
        // Filter BEFORE html2canvas copies computed styles. Removing siblings in
        // onclone is too late: it has already traversed every workbook page and
        // the entire application, including the live workbook a second time.
        ignoreElements: element => !element.ownerDocument.head.contains(element)
          && element !== page && !element.contains(page) && !page.contains(element),
        // Keep the same media-query layout as the measured source document.
        logging: false, windowWidth: document.documentElement.clientWidth, windowHeight: window.innerHeight,
        onclone: (doc, clonedPage) => {
          // Serialize only this page, not every workbook page and the entire POE.
          // Keep its ancestor chain so the original workbook CSS still applies.
          let branch: Element = clonedPage;
          while (branch.parentElement && branch !== doc.body) {
            [...branch.parentElement.children].forEach(sibling => { if (sibling !== branch) sibling.remove(); });
            branch = branch.parentElement;
          }
          doc.querySelectorAll<HTMLElement>(".sheet-fit-inner").forEach(node => node.style.transform = "none");
          Object.assign(clonedPage.style, { position: "fixed", left: "0", top: "0", margin: "0", width: `${pageWidth}px`, transform: "none" });
        } });
      if (signal?.aborted) { canvas.width = 0; canvas.height = 0; signal.throwIfAborted(); }
      if (!canvas.width || !canvas.height) throw new Error("The workbook page could not be captured.");
      // JPEG embeds the browser-encoded image directly. PNG requires pdf-lib
      // to decode and recompress millions of pixels on the UI thread for every
      // page, which leaves the preview looking stuck halfway through a book.
      // Keep the original 3x resolution and high quality for small print.
      const image = await pdf.embedJpg(canvas.toDataURL("image/jpeg", 0.96));
      const width = 595.28, height = width * canvas.height / canvas.width;
      const sheet = pdf.addPage([width, height]);
      sheet.drawImage(image, { x: 0, y: 0, width, height });
      // Keep filled responses searchable as well as visible in the page image.
      const answers = [...page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input,textarea,select")]
        .filter(field => !(field instanceof HTMLInputElement && ["file", "hidden", "checkbox", "radio"].includes(field.type)))
        .map(field => field.value).filter(Boolean).join("\n").replace(/[^\x20-\x7e\n]/g, " ");
      if (answers) sheet.drawText(answers, { x: 1, y: 1, size: 1, opacity: 0, font, maxWidth: width - 2 });
      canvas.width = 0; canvas.height = 0;
    }
    onProgress?.(`Saving ${label} PDF...`);
    const bytes = await pdf.save();
    signal?.throwIfAborted();
    return new File([new Uint8Array(bytes).buffer], `US-${unit}-completed-${label.replace(/ /g, "-")}-original-layout-v4.pdf`, { type: "application/pdf" });
  } finally { stage.remove(); }
}
