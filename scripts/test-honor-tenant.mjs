import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transform } from 'esbuild';

const { code } = await transform(readFileSync('src/lib/tenant.ts', 'utf8'), {
  loader: 'ts', format: 'cjs', define: { 'import.meta.env': '{}' },
});
function tenant(pathname) {
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, URLSearchParams,
    window: { location: { pathname, hostname: 'localhost', search: '' } } });
  return module.exports;
}
const mpact = tenant('/clients/mpact');
for (const path of ['/clients/honor', '/clients/honor/']) {
  const honor = tenant(path);
  assert.equal(honor.TENANT_ID, 'honor');
  assert.notEqual(honor.TENANT_ID, mpact.TENANT_ID);
  assert.equal(honor.TENANT.id, 'honor');
  assert.equal(honor.TENANT.name, 'HONOR');
  assert.equal(honor.TENANT.logo, '/logos/honor.svg');
}
assert.equal(mpact.TENANT.name, 'Mpact');
assert.equal(tenant('/clients/investec').TENANT_ID, 'investec');
assert.equal(tenant('/clients/discovery').TENANT_ID, 'discovery');
assert.equal(tenant('/clients/honor-other').TENANT_ID, 'investec');
console.log('PASS: HONOR has its own tenant; other routes retain their scope.');
