import assert from 'node:assert/strict';
import handler from '../api/recover-profile';
process.env.SUPABASE_URL = 'https://recovery.invalid';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
let confirmed = true, trusted = true, duplicate = false, oldOwner = false;
let writes = 0;
let databaseStatus = 200;
const original = globalThis.fetch;
const profile = { id: 'staff-profile', name: 'Staff', role: 'Facilitator', enrolment: { email: 'staff@example.com' }, passwordHash: 'private' };
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'staff-auth', email: 'staff@example.com', email_confirmed_at: confirmed ? '2026-01-01' : null });
  if (url.endsWith('/rpc/current_tenant')) return Response.json('investec');
  if (url.endsWith('/rpc/is_client_portal')) return Response.json(false);
  if (url.includes('/rest/v1/admins')) {
    assert.match(url, /tenant_id=eq.investec/);
    if (databaseStatus !== 200) return Response.json({ code: databaseStatus === 401 ? 'PGRST301' : '42501', message: 'Test database access failure' }, { status: databaseStatus });
    return Response.json([{ user_id: 'admin' }]);
  }
  if (url.includes('/auth/v1/admin/users/')) return Response.json({ id: 'other' });
  if (url.includes('/rest/v1/app_state')) {
    if (init?.method === 'POST') {
      const record = JSON.parse(String(init.body));
      assert.equal(record.user_id, 'staff-auth');
      assert.equal(record.tenant_id, 'investec');
      const saved = JSON.parse(record.value)[0];
      assert.equal(saved.id, 'staff-profile');
      assert.equal(saved.cloudUserId, 'staff-auth');
      assert.equal(saved.passwordHash, undefined);
      writes++;
      return Response.json([{ user_id: 'staff-auth' }]);
    }
    assert.match(url, /tenant_id=eq.investec/);
    if (url.includes('user_id=eq.staff-auth')) return Response.json(null);
    return Response.json([{ user_id: trusted ? 'admin' : 'untrusted', value: JSON.stringify([
      { ...profile, ...(oldOwner ? { cloudUserId: '11111111-1111-4111-8111-111111111111' } : {}) },
      ...(duplicate ? [{ ...profile, id: 'duplicate' }] : []),
    ]) }]);
  }
  throw new Error(url);
};
const send = () => handler(new Request('http://localhost/api/recover-profile', { method: 'POST', headers: { authorization: 'Bearer test' } }));
try {
  databaseStatus = 401;
  let failure = await send();
  assert.equal(failure.status, 503);
  assert.match((await failure.json()).error, /server Supabase key is invalid/);
  databaseStatus = 403;
  failure = await send();
  assert.equal(failure.status, 503);
  assert.match((await failure.json()).error, /database permissions/);
  databaseStatus = 200;
  confirmed = false; assert.equal((await send()).status, 401); confirmed = true;
  trusted = false; assert.equal((await send()).status, 404); trusted = true;
  duplicate = true; assert.equal((await send()).status, 409); duplicate = false;
  oldOwner = true; assert.equal((await send()).status, 409); oldOwner = false;
  assert.equal(writes, 0);
  const response = await send();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).profile.id, 'staff-profile');
  assert.equal(writes, 1);
  console.log('Profile recovery passed: verified email, trusted source, tenant scope, duplicate and ownership rejection, persistence.');
} finally { globalThis.fetch = original; }

