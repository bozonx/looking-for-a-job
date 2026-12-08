/** Тесты пофайлового fallback и слияния слоёв конфига (env.ts, skills.ts). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { configLayers, resolveConfig } from './env.ts';
import { loadSkills, normSkill } from './skills.ts';

function mkTree(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'job-cfg-'));
  for (const [rel, body] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
  return dir;
}

test('resolveConfig: берёт файл пользователя, а при отсутствии — дефолт из ядра', () => {
  const engine = mkTree({
    'config/weights.yaml': 'base: 1\n',
    'config/regions.yaml': 'base: 2\n',
  });
  const user = mkTree({
    'config/weights.yaml': 'override: 10\n',
  });
  try {
    assert.equal(resolveConfig('weights.yaml', user, engine), path.join(user, 'config/weights.yaml'));
    assert.equal(resolveConfig('regions.yaml', user, engine), path.join(engine, 'config/regions.yaml'));
  } finally {
    fs.rmSync(engine, { recursive: true, force: true });
    fs.rmSync(user, { recursive: true, force: true });
  }
});

test('configLayers: возвращает [ядро, пользователь] без дублей при совпадении корней', () => {
  const engine = mkTree({ 'config/skills.yaml': 'vue: [vuejs]\n' });
  const user = mkTree({ 'config/skills.yaml': 'vue: [vue 3]\ncustom: [cst]\n' });
  try {
    assert.deepEqual(configLayers('skills.yaml', user, engine), [
      path.join(engine, 'config/skills.yaml'),
      path.join(user, 'config/skills.yaml'),
    ]);
    assert.deepEqual(configLayers('skills.yaml', engine, engine), [
      path.join(engine, 'config/skills.yaml'),
    ]);
    assert.deepEqual(configLayers('missing.yaml', user, engine), []);
  } finally {
    fs.rmSync(engine, { recursive: true, force: true });
    fs.rmSync(user, { recursive: true, force: true });
  }
});

test('loadSkills: мержит локальные дополнения поверх базового словаря ядра без ложных конфликтов', () => {
  const engine = mkTree({
    'config/skills.yaml': 'vue: [vuejs, vue.js]\nreact: [reactjs]\n',
  });
  const user = mkTree({
    'config/skills.yaml': 'vue: [vue 3]\nmy-tool: [mytool]\n',
  });
  try {
    const dict = loadSkills(configLayers('skills.yaml', user, engine));
    assert.deepEqual(dict.conflicts, []);
    assert.equal(normSkill('vuejs', dict).name, 'vue');
    assert.equal(normSkill('Vue 3', dict).name, 'vue');
    assert.equal(normSkill('reactjs', dict).name, 'react');
    assert.equal(normSkill('mytool', dict).name, 'my-tool');
    assert.equal(normSkill('mytool', dict).known, true);
  } finally {
    fs.rmSync(engine, { recursive: true, force: true });
    fs.rmSync(user, { recursive: true, force: true });
  }
});
