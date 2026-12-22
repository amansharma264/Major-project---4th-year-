import test from 'node:test';
import assert from 'node:assert/strict';
import { measure } from '../src/utils/metrics.js';
test('RGB metric reference values include partial edge tiles', () => {
  const pixels = new Uint8Array(9 * 9 * 4);
  const same = measure(pixels, pixels, 9, 9);
  assert.equal(same.ssim, 1);
  assert.equal(same.psnr, '∞');
  const changed = pixels.slice();
  changed[320] = 1;
  const r = measure(pixels, changed, 9, 9);
  assert.equal(r.changed, 1);
  assert.equal(r.mse, 1 / 243);
  assert.equal(r.histograms[3][1], 1);
  assert.ok(r.ssim < 1);
  assert.equal(r.capacity, 3);
});
