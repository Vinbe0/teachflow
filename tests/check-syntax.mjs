import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

function modules(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? modules(filename) : /\.(m?js)$/.test(filename) ? [filename] : [];
  });
}

const app = modules(fileURLToPath(new URL('../app/src/', import.meta.url)));
const tests = modules(fileURLToPath(new URL('./', import.meta.url)));
for (const filename of [...app, ...tests]) {
  new vm.SourceTextModule(fs.readFileSync(filename, 'utf8'), { identifier: filename });
}
console.log(`Syntax OK: ${app.length} application modules, ${tests.length} test/support modules.`);
