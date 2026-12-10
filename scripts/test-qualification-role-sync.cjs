const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const events = [];
let saved = [{ id: 'admin-profile', role: 'Learner', cloudUserId: 'admin-auth' }];
let saveError = false;
let grantError = false;
const supabase = {
  from(table) {
    assert.equal(table, 'app_state');
    return {
      select() { return this; },
      eq() { return this; },
      async maybeSingle() { events.push('read'); return { data: { value: JSON.stringify(saved) } }; },
      async upsert(row) {
        events.push('save');
        if (saveError) return { error: { message: 'Save denied' } };
        saved = JSON.parse(row.value); return {};
      },
    };
  },
  async rpc(name, params) {
    events.push('grant');
    assert.equal(name, 'sync_qualification_administrator');
    assert.deepEqual(params, { profile_owner: 'owner-auth', profile_id: 'admin-profile' });
    return grantError ? { error: { message: 'Permission denied' } } : {};
  },
};
const moduleExports = {};
new Function('require', 'exports', ts.transpile(fs.readFileSync('src/lib/directory.ts', 'utf8'), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
}))(name => name === './supabase' ? { supabase } : name === './tenant' ? { TENANT_ID: 'investec' } : {}, moduleExports);
(async () => {
  const update = patch => moduleExports.updateCloudProfile('owner-auth', 'admin-profile', patch);
  assert.equal(await update({ role: 'Admin' }), null);
  assert.deepEqual(events, ['read', 'save', 'grant'], 'Persist the role before resolving server access');
  assert.equal(saved[0].role, 'Admin');
  events.length = 0;
  assert.equal(await update({ role: 'Learner' }), null);
  assert.deepEqual(events, ['read', 'save', 'grant'], 'Demotion also synchronizes access');
  events.length = 0;
  assert.equal(await update({ name: 'Updated name' }), null);
  assert.deepEqual(events, ['read', 'save'], 'Ordinary profile edits do not alter grants');
  events.length = 0; saveError = true;
  assert.match(await update({ role: 'Admin' }), /Could not save/);
  assert.deepEqual(events, ['read', 'save'], 'Failed role saves cannot grant access');
  events.length = 0; saveError = false; grantError = true;
  assert.match(await update({ role: 'Admin' }), /qualification access could not be updated.*Permission denied/);
  console.log('PASS: Admin promotion, demotion, save ordering, ordinary edits, failed saves and permission-sync errors.');
})().catch(error => { console.error(error); process.exitCode = 1; });
