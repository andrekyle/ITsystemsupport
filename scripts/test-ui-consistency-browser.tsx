import { createRoot } from 'react-dom/client';
import { Icon } from '../src/icons';
import { Select } from '../src/components/Select';
import '../src/styles.css';
import '../src/pages/training-calendar.css';
import '../src/components/profile-audit-log.css';
import '../src/pages/users-directory.css';
import '../src/pages/client-portal.css';
import '../src/pages/dashboard-appearance.css';
import '../src/components/profile-settings.css';
import '../src/components/unit-builder.css';
import '../src/design-system.css';

const contexts = ['', 'calendar-page', 'profile-audit-log', 'profile-settings', 'vote-form', 'user-management-settings', 'qualification-packs ob-toolbar', 'client-portal'];
const customActions = ['profile-settings-save', 'profile-save-action', 'att-sign-button', 'client-primary', 'lesson-video-complete', 'management-setting-action'];
const tick = () => new Promise(resolve => setTimeout(resolve, 50));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
async function test() {
  createRoot(document.getElementById('fixture')!).render(<>{contexts.map((context, index) => <section key={index} className={context} data-context={context || 'base'}>
    <h1 className="page-title">Page title</h1><p className="page-sub">Supporting text</p>
    <h2 className="section-title"><Icon name="folder" size={24} />Section</h2>
    {['', 'sm', 'solid', 'primary', 'ghost'].map(variant => <button key={variant} className={`btn ${variant}`} data-variant={variant || 'default'}><Icon name="download" size={24} />Action</button>)}
    <button className="btn solid" disabled>Disabled</button>
    {customActions.map(action => <button key={action} className={action}><Icon name="save" />Save</button>)}
    <div className="client-page-heading"><h1>Client page title</h1></div>
    <Select value="a" options={[{value:'a',label:'Option'}]} onChange={()=>{}} ariaLabel="Example" />
  </section>)}</>);
  await tick();
  for (const theme of ['light', 'dark']) {
    document.documentElement.dataset.theme = theme; await tick();
    const reference = document.querySelector('[data-context="base"]')!;
    const primary = getComputedStyle(reference.querySelector('.btn.primary')!);
    for (const button of document.querySelectorAll(customActions.map(action => `.${action}`).join(','))) {
      const style = getComputedStyle(button);
      for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'minHeight', 'padding', 'borderRadius', 'backgroundColor', 'color'] as const) {
        assert(style[property] === primary[property], `${theme} custom action ${button.className}: ${property}`);
      }
    }
    for (const heading of document.querySelectorAll('.client-page-heading h1')) {
      const expected = getComputedStyle(reference.querySelector('.page-title')!);
      const actual = getComputedStyle(heading);
      for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight'] as const) {
        assert(actual[property] === expected[property], `${theme} client heading: ${property}`);
      }
    }
    for (const section of document.querySelectorAll('[data-context]')) {
      for (const selector of ['.page-title', '.page-sub', '.section-title', '.btn[data-variant="default"]', '.btn.sm', '.btn.solid:not(:disabled)', '.btn.primary', '.btn.ghost', '.nice-select-btn']) {
        const actual = getComputedStyle(section.querySelector(selector)!);
        const expected = getComputedStyle(reference.querySelector(selector)!);
        for (const property of ['fontFamily','fontSize','fontWeight','lineHeight','letterSpacing'] as const) {
          assert(actual[property] === expected[property], `${theme} ${section.getAttribute('data-context')} ${selector}: ${property}`);
        }
        if (selector.startsWith('.btn')) for (const property of ['minHeight','padding','borderRadius','backgroundColor','color'] as const) {
          assert(actual[property] === expected[property], `${theme} ${section.getAttribute('data-context')} ${selector}: ${property}`);
        }
      }
      for (const svg of section.querySelectorAll('.btn .app-icon')) {
        const style = getComputedStyle(svg);
        assert(style.width === '16px' && style.height === '16px' && style.strokeWidth === '1.1px', 'Action icons share size and stroke');
      }
      for (const button of section.querySelectorAll('.btn.primary, .btn.solid:not(:disabled)')) {
        assert(getComputedStyle(button).color === 'rgb(255, 255, 255)', 'Solid controls have white text');
        assert(getComputedStyle(button).backgroundColor === 'rgb(48, 48, 48)', 'Solid controls are charcoal in both themes');
      }
    }
  }
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: shared typography, button variants, sizes, colours and icons across eight page contexts in both themes.';
}
test().catch(error => { document.body.dataset.result='failed'; document.getElementById('result')!.textContent=String(error); });
