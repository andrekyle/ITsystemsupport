import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
import { parseColor, contrastRatio } from '../design-rules/apple-design/scripts/contrast.mjs';

// Check the actual text pairs, including selected rows, in both appearances.
const css = readFileSync('src/components/mpact-apple-workspace.css', 'utf8');
const tokens = block => Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[\da-f]{6})/gi)].map(match => [match[1], match[2]]));
const light = tokens(css.slice(css.indexOf('{') + 1, css.indexOf('}')));
const darkStart = css.indexOf("html[data-theme='dark']");
const dark = { ...light, ...tokens(css.slice(css.indexOf('{', darkStart), css.indexOf('}', darkStart))) };
const themes = [light, dark].map(t => ({ label: t['--label'], secondary: t['--label-2'], surfaces: ['--bg-cell', '--bg-grouped', '--bg-sidebar', '--fill-2', '--selection'].map(key => t[key]), accent: t['--accent-text'], fill: t['--accent-fill'] }));
let lowest = Infinity;
for (const theme of themes) {
  const pairs = theme.surfaces.flatMap(bg => [theme.label, theme.secondary, theme.accent].map(fg => [fg, bg]));
  pairs.push(['#ffffff', theme.fill]);
  for (const [fg, bg] of pairs) {
    const ratio = contrastRatio(parseColor(fg), parseColor(bg));
    if (ratio < 4.5) throw Error(`Contrast ${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
    lowest = Math.min(lowest, ratio);
  }
}
console.log(`PASS: light/dark text contrast, minimum ${lowest.toFixed(2)}:1`);

const dir = mkdtempSync(join(tmpdir(), 'regional-apple-'));
const output = resolve('tmp-media/regional-apple');
mkdirSync(output, { recursive: true });
const mock = `const supabase = { rpc: async()=>{await new Promise(r=>setTimeout(r,100));if(!document.querySelector('.mpact-regional-loading [role="status"]')||document.querySelector('.mpact-results-table'))throw Error('Initial results flashed before data loaded');return {data:true}}, from:()=>({select:()=>({eq:()=>({like:()=>({order:async()=>({data:[]})})})})}) };`;
await build({
  stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
    import {createRoot} from 'react-dom/client';
    import {MpactRegionalDocuments} from './src/components/MpactRegionalDocuments';
    import {Icon} from './src/icons';
    const labels = ['Dashboard', 'My account', 'Your cohort', 'B-BBEE compliance', 'Evidence and reports', 'Regional learner documents'];
    createRoot(document.getElementById('app')).render(<main className="client-portal client-mpact client-tab-regional">
      <header className="client-header"><div id="client-regional-search"/><div className="client-user-menu"><span>Provider administrator</span><button>Sign out</button></div></header>
      <div className="client-content">
        <div className="client-page-heading"><div><span className="client-eyebrow">PROGRAMME OVERSIGHT</span><h1>Learner Documents</h1><p>Provider-published records for your organisation.</p></div><button>Refresh</button></div>
        <aside className="client-preview-notice"><div><strong>Provider preview</strong><p>Use Regional learner documents to manage learner uploads.</p></div><a href="#">Manage client access</a></aside>
        <div className="client-account-root"><nav className="client-side-tabs"><div className="client-sidebar-brand"><div className="client-brand"><img src="${'file:///' + resolve('public/logos/mpact.svg').replaceAll('\\', '/')}" alt="Mpact" /></div></div>{labels.map((label, i)=><button key={label} className={i===5?'active':''}><Icon className="client-tab-icon" name={['dashboard','person','menu','shield','document','folder'][i]}/>{i===5?<span className="client-tab-label">{label}</span>:label}</button>)}</nav>
          <div className="client-main-panels"><MpactRegionalDocuments/></div>
        </div>
      </div>
    </main>);
    window.appleAppearance = {
      async click(text) { const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(text)); if(!button) throw Error('Missing '+text); button.click(); await new Promise(r=>setTimeout(r,250)); },
      assertFit() { if(document.documentElement.scrollWidth>innerWidth) throw Error('Page overflow'); const panel=document.querySelector('.mpact-document-sidebar'); if(panel&&panel.scrollWidth>panel.clientWidth+1) throw Error('Inspector overflow'); if(panel&&innerWidth>760&&getComputedStyle(document.querySelector('.client-side-tabs button')).fontSize!=='0px') throw Error('Collapsed navigation labels are visible'); }
    };
    setTimeout(()=>{document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: Apple regional workspace';},500);
  ` },
  bundle: true, jsx: 'automatic', outfile: join(dir, 'test.js'), loader: { '.png': 'dataurl' }, define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'mock', setup(b) { b.onResolve({ filter: /maplibre-gl-worker\.mjs\?worker&url$/ }, () => ({ path: resolve('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'), namespace: 'worker-file' })); b.onLoad({ filter: /.*/, namespace: 'worker-file' }, args => ({ contents: readFileSync(args.path), loader: 'file' })); b.onLoad({ filter: /MpactRegionalDocuments\.tsx$/ }, args => ({ loader: 'tsx', contents: readFileSync(args.path, 'utf8').replace("import { supabase } from '../lib/supabase';", mock) })); } }],
});
writeFileSync(join(dir, 'app.css'), ['src/styles.css', 'src/pages/client-portal.css', 'src/pages/client-mpact.css','src/components/mpact-apple-workspace.css', 'src/design-system.css'].map(p => readFileSync(p, 'utf8')).join('\n'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body style="margin:0"><div id="app"></div><pre id="result" style="display:none"></pre><script src="test.js"></script></body></html>');

for (const width of [1400, 390]) for (const theme of ['light', 'dark']) {
  await runBrowserTest(dir, { width, height: 1000, deviceScaleFactor: width === 1400 ? 2 : 1 }, { media: 'screen', beforeCheck: async (page, command) => {
    const evaluate = async expression => {
      const result = await command(page, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    };
    const capture = async name => {
      await evaluate('appleAppearance.assertFit()');
      const shot = await command(page, 'Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(output, `${width}-${theme}-${name}.png`), Buffer.from(shot.data, 'base64'));
    };
    await evaluate(`new Promise(r=>{const check=()=>window.appleAppearance&&document.body.dataset.result?r():setTimeout(check,30);check();})`);
    await evaluate(`document.documentElement.dataset.theme='${theme}'`);
    await evaluate(`{ const input=document.querySelector('.mpact-results-toolbar input'); if(!input)throw Error('Search missing from toolbar'); if(input.getBoundingClientRect().height>40)throw Error('Search is oversized'); if(!document.querySelector('.mpact-results-table'))throw Error('Results table missing'); }`);
    await evaluate(`{const search=document.querySelector('.mpact-results-search input').getBoundingClientRect();const filter=document.querySelector('.mpact-type-select button').getBoundingClientRect();if(search.height!==28||filter.height!==28)throw Error('Control heights: '+search.height+' / '+filter.height);if(innerWidth>760&&Math.abs(search.top-filter.top)>1)throw Error('Controls not aligned');}`);
    await evaluate(`document.querySelector('.mpact-page-size .nice-select-btn').click()`);
    await evaluate(`new Promise(r=>setTimeout(r,100))`);
    await evaluate(`{const panel=document.querySelector('.mpact-page-size [role="listbox"]');if(!panel)throw Error('Page size dropdown missing');const trigger=document.querySelector('.mpact-page-size button').getBoundingClientRect();if(panel.getBoundingClientRect().bottom>trigger.top)throw Error('Page size dropdown must open upward');[...panel.querySelectorAll('[role="option"]')].find(o=>o.textContent.trim()==='5').click();}`);
    await evaluate(`new Promise(r=>setTimeout(r,100))`);
    await evaluate(`{if(document.querySelector('.mpact-page-size [role="listbox"]'))throw Error('Dropdown stayed open');if(document.querySelector('.mpact-page-size button').textContent.trim()!=='5')throw Error('Page size did not update');}`);
    await evaluate(`document.querySelector('.mpact-type-select button').click()`);
    await evaluate(`new Promise(r=>setTimeout(r,100))`);
    await capture('dropdown');
    await evaluate(`document.querySelector('.mpact-type-select button').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await capture('groups');
    await evaluate(`appleAppearance.click('Employed learners')`);
    await evaluate(`new Promise(r=>{const check=()=>document.querySelector('.regional-map-canvas')?r():setTimeout(check,30);check();})`);
    await evaluate(`new Promise(r=>{const end=Date.now()+5000;const check=()=>[...document.querySelectorAll('.regional-map-tiles')].some(c=>c instanceof HTMLCanvasElement&&c.getContext('2d').getImageData(0,0,1,1).data[3])||Date.now()>end?r():setTimeout(check,100);check();})`);
    await evaluate(`{const tile=[...document.querySelectorAll('canvas.regional-map-tiles')].find(t=>t.width===256);if(tile&&devicePixelRatio>1&&parseFloat(tile.style.width)!==128)throw Error('Map tiles are not rendering at retina density');}`);
    await capture('map');
    await evaluate(`appleAppearance.click('Regional groups')`);
    await evaluate(`appleAppearance.click('Unemployed learners')`);
    await evaluate(`{const next=document.querySelector('.mpact-page-numbers button[aria-label="Page 2"]');if(!next)throw Error('Numbered pagination missing');next.click();}`);
    await evaluate(`new Promise(r=>setTimeout(r,100))`);
    await evaluate(`{if(!document.querySelector('.mpact-results-pagination').textContent.includes('6 - 10 of 15'))throw Error('Page range incorrect');document.querySelector('.mpact-page-numbers button[aria-label="Page 1"]').click();}`);
    await evaluate(`new Promise(r=>setTimeout(r,100))`);
    await evaluate(`appleAppearance.click('Fina Nkuna')`);
    await capture('learner');
    if (width === 1400) { await evaluate(`document.documentElement.style.fontSize='200%'`); await capture('large-text'); }
  } });
}
