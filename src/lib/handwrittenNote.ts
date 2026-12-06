/** Render the bundled handwriting font identically in previews and exported PDFs. */
export async function handwrittenNoteImage(text: string, color: string, width: number) {
  if (![...document.fonts].some(font => font.family === "Poe Handwriting" && font.status === "loaded")) {
    const url = new URL((import.meta.env.BASE_URL || "/") + "fonts/Caveat.ttf", window.location.href);
    const font = new FontFace("Poe Handwriting", `url("${url.href}")`);
    await font.load();
    document.fonts.add(font);
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Handwritten notes could not be rendered.");
  context.font = '18px "Poe Handwriting"';
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > width - 4) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  const height = lines.length * 24 + 6;
  // Keep even a word wider than the note intact instead of clipping its image.
  width = Math.max(width, ...lines.map(line => context.measureText(line).width + 4));
  canvas.width = Math.ceil(width * 2); canvas.height = height * 2;
  context.scale(2, 2); context.font = '18px "Poe Handwriting"';
  context.fillStyle = color; context.textBaseline = "top";
  lines.forEach((line, index) => context.fillText(line, 2, index * 24 + 2));
  return { data: canvas.toDataURL("image/png"), width, height };
}
