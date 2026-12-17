import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'page-centering-'));
writeFileSync(join(dir, 'test.css'), ['src/styles.css', 'src/pages/users-directory.css', 'src/pages/qualification-packs.css', 'src/pages/declaration-settings.css'].map(path => readFileSync(path, 'utf8')).join('\n'));
writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="test.css"></head><body style="display:block;overflow:auto"><main class="content"><div class="content-inner" id="fixture"></div></main><pre id="result"></pre><script>
try {
 const shell=document.querySelector('.content-inner');
 for (const name of ['people-tabs-page user-management-settings','user-detail-settings','qualification-packs','section-d-settings','poe-page-content','reports-content-layout','lesson-screen']) {
  shell.innerHTML='<div class="'+name+'" style="min-height:100px">Page content</div>';
  const page=shell.firstElementChild;
  const bounds=page.getBoundingClientRect();
  const parent=shell.getBoundingClientRect();
  if(Math.abs(bounds.left+bounds.width/2-(parent.left+parent.width/2))>1)throw Error(name+' not centred');
  if(bounds.left < -1 || bounds.right > innerWidth+1)throw Error(name+' overflows viewport');
  if(Math.abs(parent.left-(innerWidth-parent.right))>1)throw Error('Unequal shell margins');
 }
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: centred page containers and no horizontal overflow';
} catch(error) {document.body.dataset.result='failed';document.getElementById('result').textContent=String(error);}
</script></body></html>`);
await runBrowserTest(dir, {width: 1600, height: 900});
await runBrowserTest(dir, {width: 390, height: 844});
