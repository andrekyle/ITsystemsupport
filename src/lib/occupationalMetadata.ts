import { normalizeOccupationalModuleCode, occupationalModuleCode } from "./saqaCodes";

export interface OccupationalModuleMetadata {
  us: string;
  title: string;
  nqf: number;
  credits: number;
  sourceCode: string;
}

export function saqaQualificationUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !["allqs.saqa.org.za", "regqs.saqa.org.za"].includes(url.hostname)
      || !["/showQualification.php", "/viewQualification.php"].includes(url.pathname)
      || !/^[1-9]\d{0,8}$/.test(url.searchParams.get("id") ?? "") || url.username || url.password || url.port) return null;
    return `https://allqs.saqa.org.za/showQualification.php?id=${url.searchParams.get("id")}`;
  } catch { return null; }
}

export function saqaRecordText(html: string): string {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;|\u00a0/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&#0*39;|&apos;/gi, "'").replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ").trim();
}

/** Titles and numbers come from module rows, not the model's memory. */
export function readOccupationalModuleRows(text: string, codes: string[], includeKinds: ("KM" | "PM" | "WM")[] = []): OccupationalModuleMetadata[] {
  const start = text.search(/QUALIFICATION RULES/i);
  const end = text.slice(start).search(/EXIT LEVEL OUTCOMES/i);
  if (start < 0 || end < 0) throw new Error("SAQA did not provide a qualification rules section with occupational module details.");
  const section = text.slice(start, start + end);
  const row = /(\d{6,7}\s*-\s*\d{2,3}\s*-\s*\d{2}\s*-\s*(KM|PM|WM)\s*-?\s*(\d{1,3}))\s*,\s*(.*?)\s*,\s*(?:NQF\s+)?Level\s*(\d{1,2})\s*,\s*(\d+)\s*Credits?\b/gi;
  const rows = [...section.matchAll(row)].map(match => ({
    us: normalizeOccupationalModuleCode(match[1]) ?? match[1].replace(/\s+/g, "").replace(/-(KM|PM|WM)(\d)/i, "-$1-$2").toUpperCase(),
    suffix: `${match[2].toUpperCase()}-${Number(match[3])}`,
    sourceCode: match[1].trim(), title: match[4].trim(), nqf: Number(match[5]), credits: Number(match[6]),
  }));
  const requested = [...codes];
  for (const kind of includeKinds) {
    const found = rows.filter(row => row.suffix.startsWith(`${kind}-`));
    if (!found.length) throw new Error(`The SAQA qualification does not list any ${kind} modules for this heading.`);
    const prefixes = new Set([...codes, ...rows.map(row => row.us)].filter(occupationalModuleCode).map(code => code.slice(0, 13)));
    for (const row of found) {
      if (!occupationalModuleCode(row.us) && prefixes.size !== 1) throw new Error(`The printed SAQA code ${row.sourceCode} cannot be mapped to a unique curriculum.`);
      const code = occupationalModuleCode(row.us) ? row.us : `${[...prefixes][0]}-${kind}-${row.suffix.split('-')[1].padStart(2, '0')}`;
      if (!requested.some(existing => existing.toUpperCase() === code)) requested.push(code);
    }
  }
  if (requested.length > 100) throw new Error("This curriculum contains more than 100 requested learning modules.");
  return requested.map(us => {
    const suffix = /-(KM|PM|WM)-(\d+)$/i.exec(us)!;
    const exact = rows.filter(row => row.us === us.toUpperCase());
    // Some SAQA pages contain malformed printed prefixes. A unique suffix in
    // an independently verified parent record can identify that printed row;
    // retain its original code so this discrepancy is visible to the reviewer.
    const matches = exact.length ? exact : rows.filter(row => !occupationalModuleCode(row.us) && row.suffix === `${suffix[1].toUpperCase()}-${Number(suffix[2])}`);
    if (matches.length !== 1 || !matches[0].title || matches[0].nqf < 1 || matches[0].nqf > 10 || matches[0].credits < 0) {
      throw new Error(`The SAQA qualification record does not contain an unambiguous title, NQF level and credits for ${us}.`);
    }
    const match = matches[0];
    return { us, title: match.title, nqf: match.nqf, credits: match.credits, sourceCode: match.sourceCode };
  });
}
