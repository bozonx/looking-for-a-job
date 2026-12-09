/**
 * Проверка пакета отклика data/generated/<id>/ (cover-letter.<lang>.md и application.md)
 * по правилам config/cover-letter.md и config/form-answers.md.
 *
 *   npm run apply-check -- <id> [--short]
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GENERATED_DIR } from './lib/apply.ts';
import { checkApplication, checkCoverLetter, type VacancyHints } from './lib/applycheck.ts';
import { loadAll } from './lib/vacancy.ts';

const args = process.argv.slice(2);
const short = args.includes('--short');
const id = args.find((a) => !a.startsWith('--'));

if (!id) {
  console.error('usage: npm run apply-check -- <id> [--short]');
  process.exit(2);
}

const dir = join(GENERATED_DIR, id);
if (!existsSync(dir)) {
  console.error(`✗ нет каталога пакета: ${dir}`);
  process.exit(1);
}

const vacancy = loadAll().find((v) => v.data.id === id)?.data as VacancyHints | undefined;
let failed = false;

function printReport(name: string, errors: string[], warns: string[]): void {
  console.log(`${errors.length ? '✗' : '✓'} ${name}${errors.length + warns.length ? '' : ' — ок'}`);
  for (const e of errors) console.log(`  ✗ ${e}`);
  for (const w of warns) console.log(`  ⚠ ${w}`);
  if (errors.length) failed = true;
}

const files = readdirSync(dir);
const letters = files.filter((f) => /^cover-letter\.[a-z]{2}\.md$/i.test(f));
for (const f of letters) {
  const r = checkCoverLetter(readFileSync(join(dir, f), 'utf8'), { short, vacancy });
  printReport(`${id}/${f}`, r.errors, r.warns);
}

const appFile = join(dir, 'application.md');
if (existsSync(appFile)) {
  const r = checkApplication(readFileSync(appFile, 'utf8'));
  printReport(`${id}/application.md`, r.errors, r.warns);
} else {
  console.log(`⚠ ${id}/application.md ещё не создан`);
}

if (!letters.length && !existsSync(appFile)) {
  console.log(`⚠ в ${id} нет ни cover-letter.<lang>.md, ни application.md`);
}

process.exit(failed ? 1 : 0);
