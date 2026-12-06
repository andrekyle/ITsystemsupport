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
    for (const character of paragraph) {
      if (line && context.measureText(line + character).width > width - 4) { lines.push(line); line = ""; }
      line += character;
    }
    lines.push(line);
  }
  const height = lines.length * 24 + 6;
  canvas.width = Math.ceil(width * 2); canvas.height = height * 2;
  context.scale(2, 2); context.font = '18px "Poe Handwriting"';
  context.fillStyle = color; context.textBaseline = "top";
  lines.forEach((line, index) => context.fillText(line, 2, index * 24 + 2));
  return { data: canvas.toDataURL("image/png"), width, height };
}
