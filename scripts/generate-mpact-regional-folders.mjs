import { readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const root = 'artifacts/MPACT Regional Groups';
const paths = [];
function walk(relative = '') {
  for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = relative ? `${relative}/${entry.name}` : entry.name;
    paths.push(path); walk(path);
  }
}
walk();
const id = path => createHash('sha256').update(path).digest('hex').slice(0, 16);
const folders = paths.sort().map(path => {
  const parts = path.split('/');
  const name = parts.pop().replace('Unemplyed Learners_Mpact Operations', 'Unemployed learners').replace('Employed Learners_Mpact Operations', 'Employed learners');
  return { id: id(path), parent: parts.length ? id(parts.join('/')) : '', name, path };
});
writeFileSync('src/lib/mpactRegionalFolders.ts', 'export interface RegionalFolder { id: string; parent: string; name: string; path: string; kind?: \'region\' | \'folder\' }\nexport const MPACT_REGIONAL_FOLDERS: RegionalFolder[] = ' + JSON.stringify(folders, null, 2) + ';\n');
console.log(`Generated ${folders.length} regional folders.`);
