import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'evidence-dialog-'));
await build({
  stdin: { contents: `
    import { createRoot } from 'react-dom/client';
    import { useState } from 'react';
    import { Modal } from './src/components/Modal';
    import './src/styles.css';
    import './src/design-system.css';
    function Fixture() {
      const [open, setOpen] = useState(true);
      return open && <Modal title="Learner assessment evidence" className="learner-evidence-modal" showCloseButton
        onClose={() => setOpen(false)} actions={<button onClick={() => setOpen(false)}>Close evidence</button>}>
        {Array.from({length: 60}, (_, i) => <p key={i}>Completed workbook US {10135 + i} — evidence review</p>)}
      </Modal>;
    }
    createRoot(document.getElementById('fixture')).render(<Fixture />);
  `, resolveDir: resolve('.'), loader: 'tsx' },
  bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic',
  plugins: [{ name: 'assets', setup(builder) {
    builder.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? {path: args.path, external: true} : undefined);
  }}],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
for (const viewport of [{width: 1868, height: 657}, {width: 390, height: 657}]) {
  await runBrowserTest(dir, viewport, {beforeCheck: async (page, command) => {
    const result = await command(page, 'Runtime.evaluate', {expression: `
      (async () => {
        const assert = (ok, message) => { if (!ok) throw Error(message); };
        const dialog = document.querySelector('.learner-evidence-modal');
        const body = dialog.querySelector('.modal-body');
        const inView = element => { const r = element.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; };
        assert(inView(dialog), 'Dialog fits the viewport');
        assert(inView(dialog.querySelector('.modal-close')), 'Top close button remains visible');
        assert(inView(dialog.querySelector('.modal-actions')), 'Footer close action remains visible');
        assert(body.scrollHeight > body.clientHeight, 'Long evidence list has a scroll area');
        body.scrollTop = body.scrollHeight;
        assert(body.scrollTop > 0, 'Evidence content scrolls');
        assert(inView(dialog.querySelector('.modal-actions')), 'Footer remains visible after scrolling');
        dialog.querySelector('.modal-close').click();
        await new Promise(resolve => setTimeout(resolve, 50));
        assert(!document.querySelector('.learner-evidence-modal'), 'Top close button dismisses dialog');
        document.body.dataset.result = 'passed';
        document.getElementById('result').textContent = 'PASS: evidence dialog fits, scrolls, and closes at ' + innerWidth + 'px';
      })().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result').textContent = String(error); })
    `, awaitPromise: true});
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
  }});
}
