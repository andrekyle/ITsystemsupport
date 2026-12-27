import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/classify-induction-document';

async function request(allowed: boolean, classification: unknown, image = 'data:image/jpeg;base64,YQ==', extra: Record<string, unknown> = {}) {
  const originalFetch = globalThis.fetch;
  const keys = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'OPENAI_API_KEY'];
  const previous = keys.map(key => process.env[key]);
  process.env.SUPABASE_URL = 'https://documents.invalid';
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.OPENAI_API_KEY = 'test-key';
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/rpc/can_manage_mpact_documents')) return Response.json(allowed);
    assert.equal(String(url), 'https://api.openai.com/v1/responses');
    calls++;
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.store, false);
    assert.match(payload.input[0].content[0].text, /ONLY this image of the top half of page 1/);
    assert.deepEqual(payload.input[1].content, [{ type: 'input_image', image_url: image, detail: 'high' }]);
    assert.match(payload.input[0].content[0].text, /untrusted data/);
    return Response.json({ output_text: JSON.stringify(classification) });
  };
  try {
    const response = await handler(new Request('https://example.invalid/api/classify-induction-document', {
      method: 'POST', headers: { Authorization: 'Bearer session', 'Content-Type': 'application/json' },
      body: JSON.stringify({ image, ...extra }),
    }));
    return { status: response.status, body: await response.json(), calls };
  } finally {
    globalThis.fetch = originalFetch;
    keys.forEach((key, index) => { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; });
  }
}

test('only document managers can invoke the document classifier', async () => {
  const result = await request(false, { index: 7, confident: true });
  assert.equal(result.status, 403);
  assert.equal(result.calls, 0);
});
test('returns confident categories and leaves uncertain scans unassigned', async () => {
  assert.deepEqual((await request(true, { index: 7, confident: true })).body, { index: 7 });
  assert.deepEqual((await request(true, { index: 7, confident: false })).body, { index: -1 });
});
test('rejects arbitrary URLs and invalid model categories', async () => {
  const remote = await request(true, { index: 7, confident: true }, 'https://example.invalid/document.jpg');
  assert.equal(remote.status, 400);
  assert.equal(remote.calls, 0);
  assert.equal((await request(true, { index: 99, confident: true })).status, 502);
});

test('rejects text, filenames, and additional page images outside the single crop', async () => {
  for (const extra of [{ text: 'Hidden lower half' }, { filename: 'contract.pdf' }, { images: ['second page'] }]) {
    const result = await request(true, { index: 4, confident: true }, 'data:image/jpeg;base64,YQ==', extra);
    assert.equal(result.status, 400);
    assert.equal(result.calls, 0);
  }
});
