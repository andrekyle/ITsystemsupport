import { INDUCTION_CHECKLIST_ITEMS } from './inductionChecklist';

// Match document headings rather than generic words such as "bank" or "identity".
const PATTERNS = [
  /information sharing consent|consent (?:to|for) (?:share|sharing|process|processing)|popia consent/,
  /anti bribery|anti corruption/,
  /registration form|learner registration|learner enrolment form|learner enrollment form/,
  /affidavit|sworn statement/,
  /fixed term (?:employment )?contract|fixed term (?:employment )?agreement/,
  /\beea ?1\b|employment equity declaration/,
  /code of ethics|code of conduct/,
  /bank confirmation|confirmation of bank(?:ing)? (?:details|account)|proof of bank(?:ing)? (?:details|account)/,
  /\bcv\b|curriculum vitae|\bresume\b/,
  /certificate of (?:achievement|competence|completion)|senior certificate|national (?:senior )?certificate|matric certificate|qualifications?|diploma|degree certificate/,
  /identity document|identity card|identity book|republic of south africa identity|\bid copy\b|\bcopy of id\b|\bpassport\b/,
  /\bsars\b|south african revenue service|tax registration|tax reference number|income tax number/,
  /proof of disability|disability (?:confirmation|certificate)|medical (?:confirmation|certificate) of disability/,
];
const normalize = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function matchInductionDocument(filename: string, text = ''): number {
  const match = (value: string) => PATTERNS.flatMap((pattern, index) => pattern.test(normalize(value)) ? [index] : []);
  // Content wins over a misleading filename; ambiguous content stays unassigned.
  const content = match(text.slice(0, 6000));
  if (content.length) return content.length === 1 ? content[0] : -1;
  const name = match(filename.replace(/\.[^.]+$/, ''));
  return name.length === 1 ? name[0] : -1;
}

export function inductionDocumentIndex(path: string, prefix: string): number {
  if (!path.startsWith(prefix)) return -1;
  const match = path.slice(prefix.length).match(/^checklist-(\d+)\//);
  const index = match ? Number(match[1]) : -1;
  return index >= 0 && index < INDUCTION_CHECKLIST_ITEMS.length ? index : -1;
}

export function inductionDocumentPath(prefix: string, index: number, id: string, filename: string): string {
  if (!Number.isInteger(index) || index < -1 || index >= INDUCTION_CHECKLIST_ITEMS.length) throw new Error('Choose a valid document category.');
  return `${prefix}${index < 0 ? '' : `checklist-${index}/`}${id}/${filename.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
}
