import assert from 'node:assert/strict';
import { readStorageDocument, signedDocumentUrl, ensureDocumentSession } from '../src/lib/clientDocumentRead.ts';

for (const bucket of ['files', 'client-evidence']) {
  let refreshes = 0, downloads = 0, signs = 0;
  let session = null;
  const client = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      refreshSession: async () => {
        refreshes++;
        session = { access_token: 'test-only', expires_at: Date.now() / 1000 + 3600 };
        return { data: { session }, error: null };
      },
    },
    storage: { from: requested => {
      assert.equal(requested, bucket);
      return {
        download: async path => {
          downloads++;
          assert.ok(session, 'Recover the session before reading');
          assert.equal(path, 'tenant/document.pdf');
          return { data: null, error: { status: 400, statusCode: '404', message: 'Bucket not found' } };
        },
        createSignedUrl: async (path, duration) => {
          signs++;
          assert.equal(path, 'tenant/document.pdf');
          assert.equal(duration, signs === 1 ? 300 : 3600);
          return { data: { signedUrl: 'https://storage.example/signed-test' }, error: null };
        },
      };
    } },
  };
  const send = async (url, init) => {
    assert.equal(url, 'https://storage.example/signed-test');
    assert.equal(init.cache, 'no-store');
    return new Response('%PDF-test', { headers: { 'Content-Type': 'application/pdf' } });
  };
  const result = await readStorageDocument(client, bucket, 'tenant/document.pdf', async () => {}, send);
  assert.equal(await result.text(), '%PDF-test');
  assert.deepEqual([refreshes, downloads, signs], [1, 1, 1]);
  await signedDocumentUrl(client, bucket, 'tenant/document.pdf');
  assert.equal(refreshes, 1, 'Do not renew a healthy session');

  client.auth.getSession = async () => ({ data: { session: null }, error: null });
  client.auth.refreshSession = async () => ({ data: { session: null }, error: new Error('Expired') });
  await assert.rejects(readStorageDocument(client, bucket, 'tenant/document.pdf'), /Sign in again/);
  assert.equal(downloads, 1, 'Do not send anonymous requests');
}

let signs = 0;
const denied = { storage: { from: () => ({
  download: async () => ({ data: null, error: { status: 403, message: 'Forbidden' } }),
  createSignedUrl: async () => { signs++; return { data: null, error: { status: 403 } }; },
}) } };
await assert.rejects(readStorageDocument(denied, 'files', 'test'), /permission/);
assert.equal(signs, 0, 'Do not retry permission denials through another route');
const missing = { storage: { from: () => ({
  download: async () => ({ data: null, error: { statusCode: '404' } }),
  createSignedUrl: async () => ({ data: null, error: { status: 403 } }),
}) } };
await assert.rejects(readStorageDocument(missing, 'files', 'test'), /permission/);
console.log('PASS: both document buckets, session restoration, signed fallback, and access denials');
let renewed = 0;
await ensureDocumentSession({storage: denied.storage, auth: {
  getSession: async () => ({data: {session: {access_token:'old',expires_at:Date.now()/1000+3600,user:{user_metadata:{client_account_image:'data:image/jpeg;base64,large'}}}},error:null}),
  refreshSession: async () => {renewed++;return {data:{session:{access_token:'compact'}},error:null};},
}});
assert.equal(renewed,1,'Renew an unexpired token carrying the legacy picture');
console.log('PASS: oversized legacy picture session renewed before document request');
