import type { PracticalTaskDocument } from "../types";
import { builtUnitKey, readBuiltUnit } from "./builtUnits";
import { getFileUrl } from "./files";
import { loadUnitPack } from "./unitStorage";

/** Use the selected unit's published guide, never another unit's material. */
export async function workbookGuideContext(us: string, guide?: PracticalTaskDocument) {
  // Uploaded guides can still be hydrating from IndexedDB when View answers
  // is clicked. Wait before deciding that no reference material is available.
  await loadUnitPack(builtUnitKey(us));
  const built = readBuiltUnit(us);
  const document = guide ?? built?.content.learnerGuide;
  const learnerGuideName = document?.sourceName ?? document?.title ?? "Learner Guide";
  const text = document?.sourceText?.trim()
    || document?.replica?.pages.map((page, index) => `Page ${index + 1}\n${page.layer?.text.map(run => run.t).join(" ") ?? ""}`).join("\n").trim();
  if (text && /\S/.test(text.replace(/Page \d+/g, ""))) return { learnerGuideName, learnerGuideText: text };
  const sections = document?.sections.map(section => [section.title, section.description,
    ...(section.items ?? []).map(item => [item.text, item.guidance].filter(Boolean).join("\n")),
    ...(section.blocks ?? []).flatMap(block => block.kind === "item" ? [block.item.text, block.item.guidance ?? ""]
      : block.kind === "table" ? [block.headers.join(" | "), ...block.rows.map(row => row.join(" | "))] : []),
  ].filter(Boolean).join("\n")).join("\n");
  if (sections?.trim() && !document?.replica) return { learnerGuideName, learnerGuideText: sections };
  const file = built?.files.sourceDocuments?.learnerGuide;
  if (!file) return {};
  const url = await getFileUrl(file);
  if (url?.startsWith("data:application/pdf;base64,")) return { learnerGuideName, learnerGuideData: url };
  if (url?.startsWith("https://")) return { learnerGuideName, learnerGuideUrl: url };
  return {};
}
