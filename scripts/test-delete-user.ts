import assert from 'node:assert/strict';
import handler from '../api/delete-user';

process.env.SUPABASE_URL = 'https://delete-test.invalid';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
const uid = '11111111-1111-4111-8111-111111111111';
let allowed = true, protectedUser = false, storageFailure = false;
let superUser = true, administrator = false;
let email = 'learner@example.com', tenant = 'investec';
let callerId = 'admin';
let lookupStatus = 200;
let lookupCode = 'user_not_found';
const writes: string[] = [];
const originalFetch = globalThis.fetch;
const profile = { id: 'learner', cloudUserId: uid, role: 'Learner', enrolment: { email: 'learner@example.com' } };
const saved = JSON.stringify([profile, { id: 'keep', name: 'Same Name' }]);
globalThis.fetch = async (input, init) => {
  const url = String(input), method = init?.method ?? 'GET';
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: callerId });
  if (url.endsWith('/rpc/can_manage_company_administration')) return Response.json(allowed);
  if (url.endsWith('/rpc/is_admin')) return Response.json(superUser);
  if (url.includes('/rest/v1/qualification_administrators')) return Response.json(administrator ? [{user_id:uid}] : []);
  if (url.endsWith('/rpc/is_client_portal')) return Response.json(false);
  if (url.endsWith('/rpc/current_tenant')) return Response.json('investec');
  if (url.includes('/rest/v1/deleted_profiles')) return Response.json([]);
  if (url.endsWith('/rpc/record_deleted_profiles')) {
    assert.deepEqual(JSON.parse(String(init?.body)), { target_tenant: 'investec', profile_ids: ['learner'] });
    writes.push('clean-copy');
    return Response.json(null);
  }
  if (url.includes('/auth/v1/admin/users/')) {
    if (method === 'GET' && lookupStatus !== 200) return Response.json({ error_code: lookupCode, message: 'Account lookup failed' }, { status: lookupStatus });
    if (method === 'DELETE') writes.push('delete-auth');
    return Response.json({ id: uid, email, app_metadata: { tenant_id: tenant } });
  }
  if (url.includes('/rest/v1/admins')) return Response.json(protectedUser ? [{ user_id: uid }] : []);
  if (url.includes('/rest/v1/app_state')) {
    if (url.includes('tenant_id=neq.')) return Response.json([]);
    assert.match(url, /tenant_id=eq.investec/);
    if (method === 'PATCH') {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(JSON.parse(body.value), [{ id: 'keep', name: 'Same Name' }]);
      writes.push('clean-copy');
      return Response.json([{ user_id: 'owner' }]);
    }
    if (url.includes('user_id=eq.owner')) return Response.json({ value: saved });
    return Response.json([{ user_id: 'owner', value: saved }]);
  }
  if (url.includes('/storage/v1/object/list/files')) {
    if (storageFailure) return Response.json({ message: 'Failed' }, { status: 400 });
    const { prefix } = JSON.parse(String(init?.body));
    return Response.json(prefix === `investec/${uid}` ? [{ id: 'file', name: 'evidence.pdf' }] : []);
  }
  if (url.endsWith('/storage/v1/object/files') && method === 'DELETE') {
    writes.push('delete-files');
    return Response.json([]);
  }
  throw new Error(`Unexpected request: ${method} ${url}`);
};
const send = (auth = true) => handler(new Request('http://localhost/api/delete-user', { method: 'POST', headers: auth ? { authorization: 'Bearer test' } : {}, body: JSON.stringify({ owner: 'owner', profileId: 'learner' }) }));
try {
  assert.equal((await send(false)).status, 401);
  allowed = false; assert.equal((await send()).status, 403); allowed = true;
  tenant = 'other'; assert.equal((await send()).status, 409); tenant = 'investec';
  email = 'admin@example.com'; assert.equal((await send()).status, 409); email = 'learner@example.com';
  callerId = uid; assert.equal((await send()).status, 409); callerId = 'admin';
  protectedUser = true; assert.equal((await send()).status, 409); protectedUser = false;
  superUser = false; administrator = true;
  assert.equal((await send()).status,403,'Company admin cannot delete another administrator');
  administrator = false;
  storageFailure = true; assert.equal((await send()).status, 500); storageFailure = false;
  assert.deepEqual(writes, []);
  const response = await send();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, deletedProfileIds: ['learner'], deletedUserId: uid });
  assert.deepEqual(writes, ['delete-files', 'delete-auth', 'clean-copy']);
  writes.length = 0;
  lookupStatus = 403;
  assert.equal((await send()).status, 409);
  assert.deepEqual(writes, []);
  lookupStatus = 404;
  lookupCode = 'unexpected_error';
  assert.equal((await send()).status, 409);
  assert.deepEqual(writes, []);
  lookupCode = 'user_not_found';
  const orphanResponse = await send();
  assert.equal(orphanResponse.status, 200);
  assert.deepEqual(await orphanResponse.json(), { ok: true, deletedProfileIds: ['learner'], deletedUserId: uid });
  assert.deepEqual(writes, ['clean-copy']);
  console.log('User deletion: access control, tenant and identity checks, protected accounts, storage failure and Auth deletion passed.');
} finally { globalThis.fetch = originalFetch; }
