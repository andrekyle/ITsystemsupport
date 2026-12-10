import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { UnitCardHeading } from '../src/components/UnitCardHeading';
import { UnitCardBanner } from '../src/components/UnitCardBanner';
import type { UnitCardLayout } from '../src/data/courses';

function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function Fixture({ editing }: { editing: boolean }) {
  const [layout, setLayout] = useState<UnitCardLayout>();
  return <div className="module-unit-grid">{Array.from({ length: 5 }, (_, i) => {
    const target = `tile-tools-${i}`;
    const title = i === 0 ? 'Business reports' : 'Interpret and manage conflicts within the workplace';
    const height = i % 2 ? 300 : 360;
    const src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}"><rect width="900" height="${height}" fill="navy"/></svg>`)}`;
    return <div className="module-unit-item" key={i}>
      <div className="unit-row module-unit-card has-photo has-reference-header">
        <span className="module-unit-media"><UnitCardBanner src={src} alt={title} referenceHeader code={`US ${i}`} title={title} caption="Module 1"
          editable={editing} disabled={false} toolsTargetId={target} onUpload={() => {}} onBusyChange={() => {}} /></span>
        <div className="main"><UnitCardHeading layout={layout} editable={editing} toolsTargetId={target} onChange={setLayout}>
          <span className="module-unit-code">US {i}</span><span className="t">{title}</span>
        </UnitCardHeading></div><span className="chev">›</span>
      </div>
      {editing && <div className="unit-heading-tools" id={target} />}
    </div>;
  })}</div>;
}
async function test() {
  const root = createRoot(document.getElementById('fixture')!);
  flushSync(() => root.render(<Fixture editing={false} />));
  for (const img of document.querySelectorAll<HTMLImageElement>('img')) { img.loading = 'eager'; await img.decode(); }
  await tick();
  const cards = () => [...document.querySelectorAll<HTMLElement>('.module-unit-card')];
  const baseline = cards().map(card => card.getBoundingClientRect().height);
  for (const [i, card] of cards().entries()) {
    const rect = card.getBoundingClientRect();
    assert(Math.abs(rect.height - baseline[0]) < 1, 'Cards must have equal heights');
    for (const element of [card, ...card.querySelectorAll('.module-unit-banner, .module-unit-photo')]) {
      assert(parseFloat(getComputedStyle(element).borderTopLeftRadius) === 0, 'Corners must remain square');
    }
    const img = card.querySelector<HTMLImageElement>('img')!;
    const bounds = img.getBoundingClientRect();
    assert(Math.abs(bounds.width / bounds.height - img.naturalWidth / img.naturalHeight) < .01, 'Banner must preserve its natural proportions');
    const heading = card.querySelector('.module-unit-heading')!.getBoundingClientRect();
    assert(rect.bottom - heading.bottom < 85, 'Card must not reserve a large empty area below the title');
  }
  flushSync(() => root.render(<Fixture editing />));
  await tick();
  assert(document.querySelectorAll('.unit-heading-tools .unit-heading-move').length === 5, 'Move controls mount outside every card');
  for (const [i, card] of cards().entries()) {
    assert(!card.querySelector('button, input, .unit-banner-upload, .banner-image-download'), 'Editing controls must be outside the card');
    assert(Math.abs(card.getBoundingClientRect().height - baseline[i]) < 1, 'Editing must not add whitespace inside cards');
    const tools = card.parentElement!.querySelector('.unit-heading-tools')!.getBoundingClientRect();
    assert(tools.top >= card.getBoundingClientRect().bottom - 1, 'Tools must appear below the tile');
  }
  const resize = document.querySelector<HTMLButtonElement>('.unit-heading-resize')!;
  resize.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await tick();
  const widths = [...document.querySelectorAll<HTMLElement>('.module-unit-heading')].map(heading => heading.style.width);
  assert(widths.every(width => width === '89%'), 'External resize controls still update all headings');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = `PASS at ${innerWidth}px: equal compact cards, natural banner proportions, external editing tools and shared resizing.`;
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
