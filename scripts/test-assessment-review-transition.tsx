import { createRoot } from 'react-dom/client';
import { AssessmentUploadPanel } from '../src/components/AssessmentUploadPanel';
import '../src/styles.css';
import '../src/design-system.css';
import '../src/pages/unit-content-layout.css';

const tick = () => new Promise(resolve => setTimeout(resolve, 80));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
async function test() {
  let complete!: () => void;
  window.fetch = async () => {
    await new Promise<void>(resolve => { complete = resolve; });
    return Response.json({ workbook: { title: 'Assessment', outcomes: [{ id: 'so1', specificOutcome: 1,
      title: 'Understand networks', learningOutcomes: ['Identify network devices.'],
      questions: [{ task: 1, text: 'Describe a router.', marks: 5 }] }] } });
  };
  let reviewScrolls = 0;
  const originalScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = function(options) {
    if (this.classList.contains('assessment-upload-review')) reviewScrolls++;
    originalScroll.call(this, options);
  };
  createRoot(document.getElementById('fixture')!).render(<AssessmentUploadPanel
    unit={{ us: '114059', title: 'Networks' } as any}
    content={{ lesson: [], exercises: [], assignments: [], quiz: [] }} hasAssessment={false} />);
  await tick();
  assert(document.querySelector('.assessment-upload-area'), 'Upload placeholder appears before processing');
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const transfer = new DataTransfer();
  transfer.items.add(new File(['fixture'], 'assessment.pdf', { type: 'application/pdf' }));
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  for (let i = 0; i < 100 && !complete; i++) await tick();
  assert(complete, 'Extraction started');
  assert(document.querySelector('.assessment-upload-area'), 'Placeholder remains during extraction');
  complete();
  for (let i = 0; i < 100 && !document.querySelector('.assessment-upload-review'); i++) await tick();
  const review = document.querySelector<HTMLElement>('.assessment-upload-review');
  assert(review, 'Extracted activities appear');
  assert(document.querySelector('[aria-label="Assessment processing"]')?.getAttribute('aria-valuenow') === '70', 'Review begins at 70 percent');
  assert(!document.querySelector('.assessment-upload-area'), 'Large upload placeholder is removed for review');
  assert(document.activeElement === review && reviewScrolls === 1, 'Review is brought into view and focused');
  assert(getComputedStyle(review.closest('section')!).minHeight === '0px', 'Empty-state minimum height is removed');
  const title = review.querySelector<HTMLInputElement>('.assessment-review-title')!;
  title.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, 'Edited title');
  title.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
  assert(title.value === 'Edited title' && document.activeElement === title && reviewScrolls === 1, 'Editing keeps focus without scrolling again');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: upload placeholder collapses at 70%, review is focused, and editing retains focus';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
