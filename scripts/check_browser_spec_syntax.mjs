/** Fast syntax gate: browser test files must parse before slow browser installs. */
import ts from 'typescript';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (/\.spec\.tsx?$/.test(entry.name)) yield path;
  }
}
let count = 0;
let errors = 0;
for (const path of files('tests')) {
  const content = readFileSync(path, 'utf8');
  const source = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true,
    path.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  count++;
  for (const diagnostic of source.parseDiagnostics) {
    const loc = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    const msg = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
    console.error(`${path}:${loc.line + 1}:${loc.character + 1}: ${msg}`);
    errors++;
  }
}
if (errors) {
  console.error(`Invalid test syntax: ${errors} errors in ${count} specifications.`);
  process.exitCode = 1;
} else {
  console.log(`Playwright test syntax passed: ${count} specifications.`);
}
