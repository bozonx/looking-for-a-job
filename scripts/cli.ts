#!/usr/bin/env node
/**
 * Единая точка входа движка `looking-for-a-job` (`job <команда>`).
 * Запускается из папки проекта пользователя (data/, profile/, config/, .env)
 * и делегирует выполнение скриптам или Nuxt UI внутри движка (ENGINE_ROOT).
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ENGINE_ROOT = path.resolve(import.meta.dirname, '..');
const USER_ROOT = process.env.JOB_ROOT || process.cwd();

const SCRIPTS: Record<string, { file: string; preset?: string[] }> = {
  collect: { file: 'collect.ts' },
  'collect:remoteok': { file: 'collect.ts', preset: ['remoteok'] },
  'prepare-scoring': { file: 'prepare-scoring.ts' },
  pending: { file: 'pending.ts' },
  dedupe: { file: 'dedupe.ts' },
  score: { file: 'score.ts' },
  rescore: { file: 'score.ts', preset: ['--all'] },
  validate: { file: 'validate.ts' },
  insights: { file: 'insights.ts' },
  'prefilter-review': { file: 'prefilter-review.ts' },
  calibrate: { file: 'calibrate.ts' },
  'fetch-page': { file: 'fetch-page.ts' },
  top: { file: 'top.ts' },
  cleanup: { file: 'cleanup.ts' },
  'check-alive': { file: 'check-alive.ts' },
  'resolve-urls': { file: 'resolve-urls.ts' },
  'render-resume': { file: 'render-resume.ts' },
  'resume-check': { file: 'resume-check.ts' },
  browser: { file: 'browser.ts' },
  'browser:start': { file: 'browser.ts', preset: ['start'] },
  'apply-set': { file: 'apply-set.ts' },
  'apply-mark': { file: 'apply-mark.ts' },
  'apply-targets': { file: 'apply-targets.ts' },
  channels: { file: 'channels.ts' },
  'migrate-scoring': { file: 'migrate-scoring.ts' },
  geoscreen: { file: 'geoscreen.ts' },
};

const DATA_GITIGNORE = `# Зависимости, окружение и кэш
node_modules/
.env
.env.*
!.env.example
*.log
.nuxt/
.output/

# Вакансии, логи запусков и состояние (локальные рабочие данные)
data/vacancies/
data/runs/
data/state/
data/pending_batch_*.json
`;

function syncAgentFiles(targetRoot: string): void {
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    const src = path.join(ENGINE_ROOT, name);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(targetRoot, name));
  }
  const srcPlaybooks = path.join(ENGINE_ROOT, 'playbooks');
  const dstPlaybooks = path.join(targetRoot, 'playbooks');
  if (fs.existsSync(srcPlaybooks)) {
    fs.mkdirSync(dstPlaybooks, { recursive: true });
    for (const file of fs.readdirSync(srcPlaybooks)) {
      if (file.endsWith('.md')) {
        fs.copyFileSync(path.join(srcPlaybooks, file), path.join(dstPlaybooks, file));
      }
    }
  }
  console.log('✓ AGENTS.md и playbooks/ синхронизированы с движком');
}

function copyIfMissing(src: string, dst: string): void {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyIfMissing(path.join(src, entry), path.join(dst, entry));
    }
  } else if (!fs.existsSync(dst)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function buildUserPackageJson(name: string): Record<string, unknown> {
  const scripts: Record<string, string> = {
    dev: 'job dev',
    'ui:build': 'job ui:build',
    sync: 'job sync',
  };
  for (const key of Object.keys(SCRIPTS)) scripts[key] = `job ${key}`;
  return {
    name,
    private: true,
    type: 'module',
    engines: { node: '>=23.6' },
    scripts,
    dependencies: {
      'looking-for-a-job': `file:${path.relative(USER_ROOT, ENGINE_ROOT) || '.'}`,
    },
  };
}

function initProject(): void {
  if (path.resolve(USER_ROOT) === path.resolve(ENGINE_ROOT)) {
    console.error('✗ Команда init предназначена для отдельной папки проекта данных, а не корня движка.');
    process.exit(1);
  }

  for (const dir of ['vacancies', 'runs', 'state', 'generated', 'backups']) {
    fs.mkdirSync(path.join(USER_ROOT, 'data', dir), { recursive: true });
  }

  // Шаблоны profile/*.example.md (не затирает существующие файлы)
  const srcProfile = path.join(ENGINE_ROOT, 'profile');
  if (fs.existsSync(srcProfile)) {
    const copyExamples = (srcDir: string, dstDir: string) => {
      fs.mkdirSync(dstDir, { recursive: true });
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        const s = path.join(srcDir, entry.name);
        const d = path.join(dstDir, entry.name);
        if (entry.isDirectory()) copyExamples(s, d);
        else if (entry.name.endsWith('.example.md') && !fs.existsSync(d)) fs.copyFileSync(s, d);
      }
    };
    copyExamples(srcProfile, path.join(USER_ROOT, 'profile'));
  }

  // Стартовый config/ и .env (не затирает существующие файлы)
  copyIfMissing(path.join(ENGINE_ROOT, 'config'), path.join(USER_ROOT, 'config'));
  copyIfMissing(path.join(ENGINE_ROOT, '.env.example'), path.join(USER_ROOT, '.env'));

  const pkgPath = path.join(USER_ROOT, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    const pkg = buildUserPackageJson(path.basename(USER_ROOT));
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    console.log('✓ Создан package.json');
  }

  const giPath = path.join(USER_ROOT, '.gitignore');
  if (!fs.existsSync(giPath)) {
    fs.writeFileSync(giPath, DATA_GITIGNORE);
    console.log('✓ Создан .gitignore');
  }

  syncAgentFiles(USER_ROOT);
  console.log('✓ Проект данных инициализирован. Установите зависимость: npm install');
}

function runNode(scriptArgs: string[]): number {
  const res = spawnSync(
    process.execPath,
    ['--env-file-if-exists=.env', ...scriptArgs],
    {
      cwd: USER_ROOT,
      env: { ...process.env, JOB_ROOT: USER_ROOT },
      stdio: 'inherit',
    },
  );
  return res.status ?? 1;
}

function printHelp(): void {
  const cmds = ['init', 'sync', 'dev', 'ui:build', ...Object.keys(SCRIPTS)].join(', ');
  console.log(`Использование: job <команда> [аргументы]\n\nДоступные команды:\n  ${cmds}`);
}

const [, , cmd, ...rest] = process.argv;
if (!cmd || cmd === '--help' || cmd === '-h') {
  printHelp();
  process.exit(0);
}

if (cmd === 'init') {
  initProject();
  process.exit(0);
}

if (cmd === 'sync') {
  if (path.resolve(USER_ROOT) !== path.resolve(ENGINE_ROOT)) syncAgentFiles(USER_ROOT);
  else console.log('В корне движка sync не требуется.');
  process.exit(0);
}

function resolveNuxtBin(): string {
  const candidates = [
    () => createRequire(import.meta.url).resolve('nuxt/bin/nuxt.mjs'),
    () => createRequire(path.join(USER_ROOT, 'package.json')).resolve('nuxt/bin/nuxt.mjs'),
    () => path.join(ENGINE_ROOT, 'node_modules/nuxt/bin/nuxt.mjs'),
  ];
  for (const get of candidates) {
    try {
      const p = get();
      if (fs.existsSync(p)) return p;
    } catch {
      // пробуем следующий вариант
    }
  }
  console.error(`✗ Не найден Nuxt. Установите зависимости в папке движка:\n  cd ${ENGINE_ROOT} && npm install`);
  process.exit(1);
}

if (cmd === 'dev' || cmd === 'ui:build') {
  const nuxtBin = resolveNuxtBin();
  const sub = cmd === 'dev' ? 'dev' : 'build';
  const appDir = path.join(ENGINE_ROOT, 'app');
  process.exit(runNode([nuxtBin, sub, appDir, ...rest]));
}

const spec = SCRIPTS[cmd];
if (!spec) {
  console.error(`✗ Неизвестная команда: ${cmd}`);
  printHelp();
  process.exit(1);
}

const scriptPath = path.join(ENGINE_ROOT, 'scripts', spec.file);
process.exit(runNode([scriptPath, ...(spec.preset ?? []), ...rest]));
