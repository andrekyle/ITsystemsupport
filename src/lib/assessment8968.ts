import instrument from '../data/assessment8968.json';

export { instrument };
/** Only this qualification and this exact standard use the supplied instrument. */
export function usesAssessment8968(qualification: string, unit: string): boolean {
  return qualification.trim() === '67465' && unit.trim() === '8968';
}
export const instrumentAnswerKey = (id: string) => `assessment-instrument.67465.8968.v1.answer.${id}`;
export const instrumentMarkKey = (id: string) => `assessment-instrument.67465.8968.v1.mark.${id}`;
