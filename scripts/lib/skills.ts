/** Словарь навыков config/skills.yaml: нормализация синонимов к каноническому имени. */
import fs from 'node:fs';
import YAML from 'yaml';
import { configLayers } from './env.ts';

export interface SkillDict {
  /** любое написание (строчными) → каноническое имя */
  alias: Map<string, string>;
  canonical: Set<string>;
  /** одно написание у двух канонических имён (выигрывает последнее) — чинить в skills.yaml */
  conflicts: string[];
}

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function loadSkills(fileOrFiles: string | string[] = configLayers('skills.yaml')): SkillDict {
  const files = Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles];
  const alias = new Map<string, string>();
  const canonical = new Set<string>();
  const conflicts: string[] = [];
  const put = (k: string, c: string) => {
    const prev = alias.get(k);
    if (prev && prev !== c) conflicts.push(`«${k}»: ${prev} / ${c}`);
    alias.set(k, c);
  };
  for (const file of files) {
    const raw = (YAML.parse(fs.readFileSync(file, 'utf8')) ?? {}) as Record<string, string[] | null>;
    for (const [name, syn] of Object.entries(raw)) {
      const c = key(name);
      canonical.add(c);
      put(c, c);
      for (const s of syn ?? []) put(key(s), c);
    }
  }
  return { alias, canonical, conflicts };
}

/** Загрузить словарь из config/<name> со слиянием слоёв (база ядра + локальное дополнение). */
export function loadDict(name: string): SkillDict {
  return loadSkills(configLayers(name));
}

/** Каноническое имя; неизвестный навык возвращается нормализованным как есть. */
export function normSkill(s: string, d: SkillDict): { name: string; known: boolean; aliased: boolean } {
  const k = key(s);
  const c = d.alias.get(k);
  return c ? { name: c, known: true, aliased: c !== k } : { name: k, known: false, aliased: false };
}
