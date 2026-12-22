import assert from "node:assert/strict";
import handler from "../api/cover-image.ts";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const calls: Array<{ url: string; init?: RequestInit }> = [];
process.env.OPENAI_API_KEY = "test-key";
process.env.SUPABASE_URL = "https://test.invalid";
process.env.SUPABASE_ANON_KEY = "test-anon";
globalThis.fetch = (async (url, init) => {
  calls.push({ url: String(url), init });
  return String(url).includes("can_manage_qualifications")
    ? Response.json(true)
    : Response.json({ data: [{ b64_json: "aW1hZ2U=" }] });
}) as typeof fetch;
const base = { kind: "unit", title: "Server administration", label: "US 123", courseTitle: "Module 5", fullTile: true, consistentSet: true };
const send = (body: object) => handler(new Request("https://app.invalid/api/cover-image", { method: "POST", headers: { authorization: "Bearer test-token" }, body: JSON.stringify(body) }));
try {
  const textOnly = await send(base);
  assert.equal((await textOnly.json()).image, "data:image/jpeg;base64,aW1hZ2U=");
  assert.ok(calls.at(-1)?.url.endsWith("/images/generations"));
  assert.equal(typeof calls.at(-1)?.init?.body, "string");

  const referenceImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6O9sAAAAASUVORK5CYII=";
  const withSample = await send({ ...base, referenceImage });
  assert.equal((await withSample.json()).image, "data:image/jpeg;base64,aW1hZ2U=");
  assert.ok(calls.at(-1)?.url.endsWith("/images/edits"));
  const form = calls.at(-1)?.init?.body as FormData;
  assert.ok(form instanceof FormData);
  const sample = form.get("image") as File;
  assert.equal(sample.type, "image/png");
  assert.equal(await sample.arrayBuffer().then(buffer => buffer.byteLength), 68);
  assert.match(String(form.get("prompt")), /visual reference/);
  assert.match(String(form.get("prompt")), /Server administration/);
  assert.equal(form.get("output_format"), "jpeg");
  assert.equal(new Headers(calls.at(-1)?.init?.headers).has("Content-Type"), false);

  for (const invalid of ["https://example.com/sample.png", "data:image/svg+xml;base64,PHN2Zz4=", 123, "data:image/png;base64,???"]) {
    const before = calls.length;
    assert.equal((await send({ ...base, referenceImage: invalid })).status, 400);
    assert.equal(calls.length, before + 1, "Invalid samples must never reach the image service");
  }
  assert.equal((await send({ ...base, referenceImage: "x".repeat(2500001) })).status, 400);
  assert.equal((await send({ ...base, referenceImage: "x".repeat(2510001) })).status, 413);
  console.log("Cover image reference checks passed: text-only generation, reference upload, and invalid/oversized samples.");
} finally {
  globalThis.fetch = originalFetch;
  for (const name of ["OPENAI_API_KEY", "SUPABASE_URL", "SUPABASE_ANON_KEY"]) {
    if (originalEnv[name] === undefined) delete process.env[name]; else process.env[name] = originalEnv[name];
  }
}
