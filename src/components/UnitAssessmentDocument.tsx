import type { EditableUnitDocument, Profile, UnitStandard } from "../types";
import type { WorkbookMemoItem } from "../store";
import { TemplateLearnerWorkbook } from "./TemplateLearnerWorkbook";
import { PracticalTask } from "./PracticalTask";

/** Shared by the unit tab and portfolio so both display the same saved document. */
export function UnitAssessmentDocument({ document, unit, profile, values, onChange, onSave, memoItems = [], summative = false, customTab = true }: {
  document: EditableUnitDocument; unit: UnitStandard; profile: Profile;
  values: Record<string, string | boolean>;
  onChange: (key: string, value: string | boolean) => void;
  onSave: () => Promise<void>; memoItems?: WorkbookMemoItem[]; summative?: boolean; customTab?: boolean;
}) {
  const prefix = `editable-document.${document.id}.`;
  if (customTab && document.workbook) return <TemplateLearnerWorkbook workbook={document.workbook} unit={unit} profile={profile} memoItems={memoItems} summative={summative}
    values={Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key.slice(prefix.length), value]))}
    onChange={(key, value) => onChange(`${prefix}${key}`, value)} onSave={onSave} />;
  return <PracticalTask document={document.document} unitId={unit.us} profile={profile} storagePrefix={prefix} values={values} onChange={onChange} onSave={onSave}
    presentation={!customTab && /workbook/i.test(document.title) ? "workbook" : undefined} />;
}
