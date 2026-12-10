/** The standard navigation is independent of how much content a unit has. */
export const STANDARD_UNIT_TABS = [
  { id: "overview", label: "Learning activities", icon: "checklist" },
  { id: "lesson", label: "Video", icon: "play" },
  { id: "material", label: "Facilitator Presentation", icon: "presenter" },
  { id: "notes", label: "Notes", icon: "document" },
  { id: "workbook", label: "Assessment Instrument", icon: "document" },
  { id: "memo", label: "Memo", icon: "clipboard" },
  { id: "guide", label: "Learner Guide", icon: "book" },
  { id: "logbook", label: "Logbook", icon: "book" },
  { id: "quiz", label: "Quiz", icon: "clipboard" },
  { id: "selfassessment", label: "Self assessment", icon: "checkCircle" },
  { id: "evaluation", label: "Evaluation", icon: "chat" },
  { id: "plan", label: "Lesson plan", icon: "presenter" },
] as const;
