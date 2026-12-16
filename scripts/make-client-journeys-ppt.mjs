import pptxgen from 'pptxgenjs';
import fs from 'node:fs';
import path from 'node:path';

// Editable, high-level client presentation. Run from the repository root.
const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = 'ITSS Learn';
pptx.subject = 'Facilitator, learner, client and assessment journeys';
pptx.title = 'One programme. Four connected journeys.';
pptx.company = 'ITSS Learn';
pptx.lang = 'en-ZA';
pptx.theme = { headFontFace: 'Aptos Display', bodyFontFace: 'Aptos', lang: 'en-ZA' };
const C = { navy: '102C46', blue: '0F6CBD', teal: '087E83', ink: '20364A', muted: '5C7083', light: 'EFF5FA', line: 'D8E4EF', white: 'FFFFFF', green: '44734A' };
const W = 13.333, H = 7.5;
const boxes = [];
function text(s, t, x, y, w, h, size = 20, color = C.ink, extra = {}) {
  boxes.push({ slide: pptx._slides.length, x, y, w, h, text: t });
  s.addText(t, { x, y, w, h, fontFace: 'Aptos', fontSize: size, color, margin: 0, breakLine: false, valign: 'mid', ...extra });
}
function rect(s, x, y, w, h, color, radius = false) {
  s.addShape(radius ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, { x, y, w, h, rectRadius: .15, radius: .15, line: { color, transparency: 100 }, fill: { color } });
}
function line(s, x, y, w, color = C.line) {
  s.addShape(pptx.ShapeType.line, { x, y, w, h: 0, line: { color, width: 1.4 } });
}
function base(section, title, subtitle, notes, dark = false) {
  const s = pptx.addSlide();
  s.background = { color: dark ? C.navy : C.white };
  const fg = dark ? C.white : C.navy;
  text(s, section.toUpperCase(), .65, .42, 11.8, .3, 12, dark ? '9DCAE9' : C.blue, { bold: true, charSpacing: 2 });
  text(s, title, .65, 1, 12, .95, 34, fg, { bold: true });
  if (subtitle) text(s, subtitle, .65, 2.02, 11.9, .65, 19, dark ? 'C4D7E7' : C.muted);
  line(s, .65, 6.92, 12.03, dark ? '38546D' : C.line);
  text(s, 'ITSS LEARN  /  CLIENT OVERVIEW', .65, 7.05, 10.8, .18, 10, dark ? 'A4BDD2' : C.muted);
  text(s, String(pptx._slides.length).padStart(2, '0'), 12.1, 7.02, .55, .25, 11, dark ? 'A4BDD2' : C.muted, { align: 'right' });
  s.addNotes(notes);
  return s;
}
function ribbon(s, message, y = 6.05) {
  rect(s, .65, y, 12.03, .58, C.light, true);
  text(s, message, .9, y + .08, 11.5, .4, 18, C.blue, { bold: true });
}
function journey(s, steps, color = C.blue) {
  const gap = .24, width = (12.03 - gap * (steps.length - 1)) / steps.length;
  steps.forEach(([title, body], i) => {
    const x = .65 + i * (width + gap);
    rect(s, x, 3.04, width, 2.48, C.light, true);
    text(s, String(i + 1).padStart(2, '0'), x + .2, 3.25, width - .4, .45, 26, color, { bold: true });
    text(s, title, x + .2, 3.91, width - .4, .5, 22, C.navy, { bold: true });
    text(s, body, x + .2, 4.55, width - .4, .72, 18, C.muted);
  });
}

{
  const s = base('The connected programme', 'One programme.\nFour connected journeys.', 'A clear path from learning and support to assessment and client visibility.',
    'Open with the purpose: give the client a simple view of how people work together. This is a high-level walkthrough, not a feature-by-feature demonstration. The four areas are the facilitator journey, learner journey, client portal and assessment journey. Allow approximately 8–10 minutes for the deck.', true);
  // Give the two-line cover title more room than the standard heading.
  s._slideObjects.splice(1, 1);
  text(s, 'One programme.\nFour connected journeys.', .65, 1.05, 11.7, 1.55, 42, C.white, { bold: true });
  s._slideObjects.splice(1, 1);
  text(s, 'From learning and support to assessment and client visibility.', .65, 2.95, 11.7, .6, 22, 'C4D7E7');
  ['Facilitator', 'Learner', 'Client portal', 'Assessment'].forEach((name, i) => {
    const x = .65 + i * 3.08;
    rect(s, x, 4.45, 2.79, 1.12, '203E58', true);
    text(s, name, x + .18, 4.73, 2.43, .5, 22, C.white, { bold: true });
  });
}
{
  const s = base('The big picture', 'Connected work. Clear ownership.', 'Each participant has a distinct role in moving the programme forward.',
    'The facilitator supports delivery and evidence readiness. The learner engages with the programme and submits work. The assessor reviews evidence and records decisions; the moderator reviews those assessment decisions. The client portal provides a published view of programme information. Client visibility is not an additional assessment approval stage.');
  journey(s, [ ['Facilitator', 'Guide learning and prepare evidence.'], ['Learner', 'Learn, practise and submit work.'], ['Assessment team', 'Assess and moderate the evidence.'], ['Client', 'Review published programme information.'] ]);
  ribbon(s, 'Shared programme records connect delivery, evidence and oversight.');
}
{
  const s = base('01 / Facilitator journey', 'Guide learning. Keep the programme moving.', 'The facilitator connects planned delivery with learner support and evidence readiness.',
    'Walk through the facilitator experience in four stages. Prepare the assigned programme and learning activities. Deliver sessions and record attendance. Monitor learner activity and follow up where support is needed. Review available evidence and hand work to the assigned assessor. The facilitator prepares the handover; assessment decisions belong to the assessor.');
  journey(s, [ ['Prepare', 'Organise the programme and activities.'], ['Deliver', 'Guide sessions and record attendance.'], ['Support', 'Monitor progress and follow up.'], ['Hand over', 'Prepare evidence for assessment.'] ]);
  ribbon(s, 'Client value: clearer delivery ownership and earlier visibility of support needs.');
}
{
  const s = base('02 / Learner journey', 'A clear path from learning to evidence.', 'Learners can access their work, complete activities and respond to feedback.',
    'Describe the learner experience as a simple progression. Join and access the assigned programme. Use learning materials and complete activities. Build and submit evidence of work. Review feedback and address requested corrections. Submitting work is not the same as achieving competence; assessment and moderation remain separate steps.');
  journey(s, [ ['Get started', 'Access the assigned programme.'], ['Learn & practise', 'Use resources and complete activities.'], ['Submit evidence', 'Build a portfolio of completed work.'], ['Act on feedback', 'Review feedback and make corrections.'] ], C.teal);
  ribbon(s, 'Client value: a consistent learner experience with visible work and feedback.');
}
{
  const s = base('03 / Client portal', 'A clear window into your programme.', 'Published information brings programme oversight into one place.',
    'The client portal brings together the published learner cohort, programme and qualification information, shared documents and reports. The AI assistant can help summarise the published cohort and available dashboard records. Visibility depends on what has been published and the records available; missing records should not be presented as learner failure. Keep the discussion at the level of oversight and follow-up rather than promising unrestricted access to all internal records.');
  const items = [ ['Programme view', 'See the published cohort and qualification information.'], ['Progress view', 'Review recorded activity and available attendance.'], ['Documents & reports', 'Access shared programme documents and reports.'], ['AI assistance', 'Ask questions about published programme records.'] ];
  items.forEach(([title, body], i) => {
    const x = .65 + (i % 2) * 6.16, y = 2.96 + Math.floor(i / 2) * 1.38;
    rect(s, x, y, 5.87, 1.18, C.light, true);
    text(s, title, x + .22, y + .15, 5.4, .35, 22, C.navy, { bold: true });
    text(s, body, x + .22, y + .61, 5.4, .43, 18, C.muted);
  });
  ribbon(s, 'Client value: informed conversations using shared, published information.');
}
{
  const s = base('04 / Assessment journey', 'F → A → M: a clear quality pathway.', 'Facilitator → Assessor → Moderator',
    'F means Facilitator, A means Assessor and M means Moderator. The facilitator prepares learner evidence and submits it to the assigned assessor. The assessor reviews evidence, records the assessment outcome and applies assessment sign-off before sending it to moderation. The moderator reviews the assessment decisions and confirms or returns them for correction. Internal moderation completion is not a promise of external certification.');
  const roles = [ ['F', 'Facilitator', 'Prepare and submit\nlearner evidence.', 'Ready for assessment', C.blue], ['A', 'Assessor', 'Review evidence and\nrecord assessment decisions.', 'Ready for moderation', C.teal], ['M', 'Moderator', 'Review decisions and\nconfirm or return them.', 'Internal moderation complete', C.green] ];
  roles.forEach(([letter, title, body, status, color], i) => {
    const x = .65 + i * 4.13;
    rect(s, x, 2.96, 3.77, 2.83, C.light, true);
    text(s, letter, x + .22, 3.13, .6, .6, 36, color, { bold: true });
    text(s, title, x + .22, 3.88, 3.32, .4, 25, C.navy, { bold: true });
    text(s, body, x + .22, 4.45, 3.32, .67, 19, C.muted);
    text(s, status, x + .22, 5.32, 3.32, .25, 13, color, { bold: true });
    if (i < 2) text(s, '→', x + 3.78, 3.98, .35, .48, 25, C.blue, { align: 'center' });
  });
  ribbon(s, 'Each handover has an owner, a status and a recorded decision.');
}
{
  const s = base('Assessment / Feedback loop', 'Corrections return to the right person.', 'Work can move back for improvement before progressing again.',
    'The workflow explicitly supports returns. An assessor can return work to the facilitator with a correction note. A moderator can return work to the assessor with a correction note. After the responsible person addresses the feedback, work is resubmitted through the relevant review stage. The intention is accountable follow-up and a visible history of actions, rather than losing the work in email.');
  const rows = [ ['A → F', 'Assessor to Facilitator', 'Address evidence gaps and resubmit for assessment.'], ['M → A', 'Moderator to Assessor', 'Address review feedback and resubmit for moderation.'] ];
  rows.forEach(([route, title, body], i) => {
    const y = 3.04 + i * 1.4;
    rect(s, .65, y, 12.03, 1.17, C.light, true);
    text(s, route, .9, y + .3, 1.55, .45, 28, C.blue, { bold: true });
    text(s, title, 2.75, y + .15, 9.5, .36, 23, C.navy, { bold: true });
    text(s, body, 2.75, y + .65, 9.5, .35, 19, C.muted);
  });
  ribbon(s, 'Feedback → correction → resubmission → review');
}
{
  const s = base('The client outcome', 'Clarity from delivery to oversight.', 'One connected view of the people, evidence and decisions behind the programme.',
    'Close on practical value rather than technical features. Facilitators have a delivery and support journey. Learners have a clear path through activities, evidence and feedback. The assessment team has defined handovers and correction routes. Clients have published information for oversight and discussion. Suggested next step: agree a representative cohort and demonstrate one learner moving through these journeys.', true);
  const outcomes = [ ['Clear responsibilities', 'Everyone knows their part in the journey.'], ['Visible evidence', 'Work and feedback support informed review.'], ['Informed oversight', 'Published information supports client conversations.'] ];
  outcomes.forEach(([title, body], i) => {
    const x = .65 + i * 4.13;
    rect(s, x, 3.12, 3.77, 2.1, '203E58', true);
    text(s, title, x + .23, 3.4, 3.31, .64, 25, C.white, { bold: true });
    text(s, body, x + .23, 4.28, 3.31, .65, 19, 'C4D7E7');
  });
  text(s, 'Next: walk through one learner, from learning to moderation.', .65, 5.95, 12, .55, 23, '9DCAE9', { bold: true });
}

for (const box of boxes) {
  if (box.x < 0 || box.y < 0 || box.x + box.w > W + .01 || box.y + box.h > H + .01) throw new Error(`Off-slide text on slide ${box.slide}`);
}
const out = path.resolve('deliverables', 'ITSS-Learn-Client-Journeys.pptx');
fs.mkdirSync(path.dirname(out), { recursive: true });
await pptx.writeFile({ fileName: out });
console.log(`Created ${pptx._slides.length} slides: ${out}`);
