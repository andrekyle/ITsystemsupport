const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const source = fs.readFileSync('src/pages/People.tsx', 'utf8');
const start = source.indexOf('  const cloudById =');
const end = source.indexOf('  const localIds =', start);
assert(start >= 0 && end > start);
const code = ts.transpile(source.slice(start, end) + '\nreturn {local, findCloudMatch};', {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS});
const run = new Function('cloudProfiles', 'cloud', 'localRaw', 'profile', 'identityKeys', 'newerLogin', code);
const viewer = {id:'viewer', role:'Super User', name:'Owner'};
const stale = {id:'old-dimpho', name:'Dimpho', role:'Moderator', cloudUserId:'deleted-account', enrolment:{email:'dimpho@example.test'}, lastLogin:'2026-12-09'};
const current = {...stale, id:'current-dimpho', role:'Admin', cloudUserId:'current-account', lastLogin:'2026-12-01'};
const keys = p => p.enrolment?.email ? [p.enrolment.email] : [];
const newer = (a,b) => !!a && (!b || Date.parse(a)>Date.parse(b));
for(const profiles of [[stale,current],[current,stale]]) {
  const result = run(profiles, {owners:{'old-dimpho':'other-owner','current-dimpho':'current-account'}}, [viewer,stale], viewer, keys, newer);
  assert.equal(result.findCloudMatch(stale).id,current.id);
  assert.deepEqual(result.local,[viewer], 'Retired local duplicate must not hide the remote account');
}
const sameId = {...current, role:'Moderator'};
const result = run([current], {owners:{'current-dimpho':'current-account'}}, [viewer,sameId], viewer, keys, newer);
assert.equal(result.local[1].role,'Admin', 'Owner role must replace stale local role');
assert.equal(result.local[0].role,'Super User');
const offline = run([], {owners:{}}, [viewer,stale], viewer, keys, newer);
assert.equal(offline.local[1].role,'Moderator', 'Keep local profiles when cloud is unavailable');
console.log('PASS: canonical account wins over newer stale duplicates, roles refresh, current viewer and offline profiles are preserved.');
