import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, imports = {}, overrides = {}) {
  const module = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, {
    module, exports: module.exports, require: name => {
      assert.ok(name in imports, `Unexpected import: ${name}`);
      return imports[name];
    },
    Request, Response, ReadableStream, TextEncoder, AbortSignal, setInterval, clearInterval,
    ...overrides,
  });
  return module.exports;
}
const errors = load('../src/lib/qualificationPackErrors.ts');
const { qualificationAiFailure: message } = errors;
assert.match(message(401), /server.*credentials/);
assert.match(message(401), /administrator.*API key/);
assert.doesNotMatch(message(401), /Sign out/);
assert.match(message(429, 'insufficient_quota'), /billing/);
assert.match(message(429), /Wait a minute/);
assert.match(message(403), /permissions/);
assert.match(message(404), /model/);
assert.match(message(504), /smaller/);
assert.match(message(503), /Wait a few minutes/);
assert.match(message(400), /configuration/);
assert.match(message(418), /administrator/);

for (const [status, code] of [[401, 'invalid_api_key'], [429, 'insufficient_quota'], [429, 'rate_limit_exceeded'], [503, '']]) {
  const replies = [
    Response.json(true), Response.json('tenant'),
    Response.json([{ value: [{ id: 'pack', name: 'Example', files: [{ relativePath: 'Module/Unit/file.pdf' }] }] }]),
    Response.json({ error: { code, message: 'PRIVATE PROVIDER DETAIL' } }, { status }),
  ];
  const { default: handler } = load('../api/qualification-pack.ts', {
    '../src/lib/qualificationPackErrors': errors,
    '../src/lib/aiModels': { CONTENT_MODELS: [], selectAiModel: () => 'test-model' },
    '../src/lib/qualificationPack': { readQualificationDraft: () => { throw new Error('Must not parse a failed AI response'); } },
  }, {
    process: { env: { SUPABASE_URL: 'https://example.invalid', SUPABASE_ANON_KEY: 'test', OPENAI_API_KEY: 'test' } },
    fetch: async () => { assert.ok(replies.length); return replies.shift(); },
  });
  const response = await handler(new Request('https://example.invalid/api/qualification-pack', {
    method: 'POST', headers: { Authorization: 'Bearer test' }, body: JSON.stringify({ packId: 'pack' }),
  }));
  const result = await response.json();
  assert.equal(result.error, message(status, code));
  assert.doesNotMatch(result.error, /PRIVATE PROVIDER DETAIL/);
  assert.equal(replies.length, 0);
}
console.log('Qualification-pack failure guidance and streamed API checks passed.');
