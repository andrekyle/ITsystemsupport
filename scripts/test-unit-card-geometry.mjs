import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'unit-card-geometry-'));
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const cards = Array.from({ length: 5 }, (_, index) => `
  <div class="module-unit-item">
    <div class="unit-row module-unit-card has-photo${index % 2 ? ' has-reference-header' : ''}">
      <span class="module-unit-media"><span class="module-unit-banner${index === 4 ? ' unit-card-banner-empty' : ''}">
        <img class="module-unit-photo" alt="Banner" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='300'%3E%3Crect fill='navy' width='900' height='300'/%3E%3C/svg%3E">
      </span></span>
      <div class="main"><div class="unit-heading-stage${index === 3 ? ' is-editing' : ''}" ${index === 3 ? 'style="padding-top:200px"' : ''}>
        <div class="module-unit-heading" ${index === 3 ? 'style="min-height:500px;width:25%"' : ''}>
          <span class="module-unit-code">US ${252027 + index}</span>
          <span class="t">${index === 0 ? 'Short title' : 'Devise and apply strategies to establish and maintain workplace relationships '.repeat(index)}</span>
        </div>
      </div></div>
      <span class="chev">›</span>
    </div>
  </div>`).join('');
writeFileSync(join(dir, 'index.html'), `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style>
  <div style="padding:24px"><div class="module-unit-grid">${cards}</div>
  <div class="module-unit-grid" style="margin-top:20px">${cards}</div></div><pre id="result"></pre>
  <script>
    requestAnimationFrame(() => {
      try {
        const cards = [...document.querySelectorAll('.module-unit-card')];
        const baseline = cards[0].getBoundingClientRect();
        for (const card of cards) {
          const rect = card.getBoundingClientRect();
          if (Math.abs(rect.width - rect.height) > 1) throw new Error('Tile is not square: ' + rect.width + 'x' + rect.height);
          if (Math.abs(rect.width - baseline.width) > 1 || Math.abs(rect.height - baseline.height) > 1) throw new Error('Tile dimensions differ');
          const banner = card.querySelector('.module-unit-media').getBoundingClientRect();
          if (Math.abs(banner.height - (rect.height - 2) * .34) > 1) throw new Error('Banner height differs');
        }
        document.body.dataset.result = 'passed';
        document.getElementById('result').textContent = 'PASS at ' + innerWidth + 'px: all ten tiles are equal squares across modules, title lengths, banner types and edited headings.';
      } catch (error) {
        document.body.dataset.result = 'failed';
        document.getElementById('result').textContent = String(error);
      }
    });
  </script>`);
for (const width of [1440, 900, 390]) await runBrowserTest(dir, { width, height: 900 });
