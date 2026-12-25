/** Match specific editing tasks before broad content words such as "slide". */
export function editingArtwork(title: string): string {
  if (/reset|restore|discard/i.test(title)) return "/images/learning-activities/editor-reset.svg";
  if (/finish editing|save/i.test(title)) return "/images/learning-activities/editor-save.svg";
  if (/text formatting|replace text|rename/i.test(title)) return "/images/learning-activities/editor-text.svg";
  if (/quiz|self assessment/i.test(title)) return "/images/checklist/quiz.svg";
  if (/video/i.test(title)) return "/images/learning-activities/lesson.svg";
  if (/image|slide content/i.test(title)) return "/images/learning-activities/gallery.svg";
  if (/calendar|timing/i.test(title)) return "/images/learning-activities/training-calendar.svg";
  if (/structure|course and modules/i.test(title)) return "/images/learning-activities/qualification-packs.svg";
  if (/sign/i.test(title)) return "/images/learning-activities/signature-blue.svg";
  if (/question/i.test(title)) return "/images/learning-activities/questions.svg";
  return "/images/learning-activities/forms.svg";
}
