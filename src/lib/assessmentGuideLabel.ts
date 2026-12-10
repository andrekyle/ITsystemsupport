/** Normalize legacy display titles without changing stored answer keys. */
export function assessmentGuideLabel(text: string): string {
  return text.replace(/(?:learner(?: exercise)? workbooks?|assessment guides?)/gi, value => /s$/i.test(value) ? "Assessment Instruments" : "Assessment Instrument");
}
