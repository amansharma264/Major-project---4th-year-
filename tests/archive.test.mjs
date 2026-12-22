import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack } from '../src/utils/archive.js';
import { hideDataInCanvas, extractDataFromCanvas } from '../src/utils/stego.js';

test('Multiple binary files survive LSB framing and need matching board material', async () => {
  const data = new Uint8Array([0, 255, 128, 5]);
  const input = [new File([data], '雪.pdf'), new File([], 'empty')];
  const proof = 'a'.repeat(64);
  const archive = await pack(input, 'demo password', 'c'.repeat(32), proof);
  const frame = { data: new Uint8Array(128 * 128 * 4).fill(255) };
  const canvas = {
    width: 128,
    height: 128,
    getContext: () => ({ getImageData: () => frame, putImageData() {} }),
    toDataURL() {},
  };
  hideDataInCanvas(canvas, archive);
  const encoded = extractDataFromCanvas(canvas);
  assert.equal(encoded, archive);
  await assert.rejects(unpack(encoded, 'demo password', 'b'.repeat(64)));
  const result = await unpack(encoded, 'demo password', proof);
  assert.deepEqual(result, [
    { name: '雪.pdf', bytes: data },
    { name: 'empty', bytes: new Uint8Array() },
  ]);
});
