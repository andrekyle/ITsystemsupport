/** Match AI quotations back to original answer offsets, tolerating formatting
 * changes only. Never use semantic/fuzzy matching to invent correct evidence. */
export function workbookSegmentRanges(answer: string, segments: readonly string[]) {
  const normalize = (text: string) => {
    let value = "";
    const starts: number[] = [];
    const ends: number[] = [];
    for (let index = 0; index < text.length; index++) {
      const character = text[index].toLowerCase();
      const next = /\s/.test(character) ? " "
        : /[‘’]/.test(character) ? "'"
        : /[“”]/.test(character) ? '"'
        : /[–—]/.test(character) ? "-" : character;
      if (next === " " && value.endsWith(" ")) ends[ends.length - 1] = index + 1;
      else {
        for (let unit = 0; unit < next.length; unit++) {
          value += next[unit]; starts.push(index); ends.push(index + 1);
        }
      }
    }
    return { value, starts, ends };
  };
  const source = normalize(answer);
  const ranges: Array<{ start: number; end: number }> = [];
  for (const segment of segments) {
    const quote = normalize(segment).value.trim();
    if (!quote) continue;
    let from = 0;
    while (from < source.value.length) {
      const index = source.value.indexOf(quote, from);
      if (index < 0) break;
      const start = source.starts[index];
      const end = source.ends[index + quote.length - 1];
      if (!ranges.some(range => range.start === start && range.end === end)) ranges.push({ start, end });
      from = index + quote.length;
    }
  }
  return ranges.sort((a, b) => a.start - b.start || b.end - a.end);
}
