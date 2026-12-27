import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inductionCoverSize } from '../src/lib/inductionCover';

test('half-page sizing never includes pixels from the lower half', () => {
  for (const [width, height] of [[595, 842], [600, 1001], [1200, 800], [600, 10000]]) {
    const crop = inductionCoverSize(width, height);
    assert.equal(crop.sourceHeight, Math.floor(height / 2));
    assert.ok(crop.height <= height / 2 * crop.scale);
    assert.ok(crop.width <= 1400 && crop.height <= 1400);
  }
  assert.throws(() => inductionCoverSize(0, 800));
});
