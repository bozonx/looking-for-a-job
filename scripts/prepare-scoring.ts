/** Готовит ссылки и проверяет активность кандидатов в очереди скоринга. */
import { spawnSync } from 'node:child_process';

function run(script: string, args: string[], capture = false): string {
  const result = spawnSync(process.execPath, ['--env-file-if-exists=.env', `scripts/${script}.ts`, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${script}: ${result.signal ?? result.status}`);
  return result.stdout ?? '';
}

const prepared = new Set<string>();
while (true) {
  const paths = run('pending', ['--paths'], true).trim().split('\n');
  const next = paths.filter((file) => file && !prepared.has(file));
  if (!next.length) break;
  run('resolve-urls', ['--eligible', ...next]);
  run('check-alive', ['--cached', ...next]);
  next.forEach((file) => prepared.add(file));
}
run('pending', []);
