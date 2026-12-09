/** Разбор резюме и профиля: `npm test`. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anachronisms, checkAiPlacement, checkTrackPlaces, injectCommonSkills, langSection, parseCommonSkills, parseEducation, parseJobs, parseProjects, parseSoftSkills, projectRefs, resolveSoftSkills, resolveTrackKey, softSkillRefs, type TracksConfig } from './resume.ts';

const BODY = `## Summary
x

## Experience

### Acme Inc — Senior Frontend Engineer
Apr 2024 — Present · https://x
Stack: Vue.js, Pinia, Claude Code
- Built a thing with Vue 3.

### Delta Soft — Software Engineer
Aug 2015 — Sep 2018
Stack: React, Redux, Pinia, Next.js
- Did Vue 3 work with Redux Toolkit.

## Skills
- Tauri
`;

test('места работы: год окончания и пункты', () => {
  const jobs = parseJobs(BODY, new Date('2026-11-17'));
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0]!.endYear, 2026);
  assert.equal(jobs[1]!.endYear, 2018);
  assert.deepEqual(jobs[1]!.bullets, ['Did Vue 3 work with Redux Toolkit.']);
});

test('анахронизмы: длинные ключи раньше коротких, вне опыта не считаются', () => {
  const dates = { 'Vue 3': 2020, 'Vue.js': 2014, Pinia: 2021, Redux: 2015, 'Redux Toolkit': 2019, 'Next.js': 2016, 'Claude Code': 2025, Tauri: 2022 };
  const [acme, delta] = parseJobs(BODY, new Date('2026-11-17'));
  assert.deepEqual(anachronisms(acme!, dates), []);
  assert.deepEqual(anachronisms(delta!, dates).map(([t]) => t).sort(), ['Pinia', 'Redux Toolkit', 'Vue 3']);
});

test('проекты: грани hl[...] и ссылки на проекты с описанием', () => {
  const p = parseProjects(`## ed\n- name: My Editor\n- links: a | b\n- en: desc\n- hl[mobile, graphics]: Ships on mobile.\n`).get('ed')!;
  assert.deepEqual(p.links, ['a', 'b']);
  assert.deepEqual(p.highlights, [{ tags: ['mobile', 'graphics'], text: 'Ships on mobile.' }]);
  assert.deepEqual(projectRefs(['a', { id: 'b', desc: 'd' }]), [{ id: 'a' }, { id: 'b', desc: 'd' }]);
});

test('soft skills и образование по языку', () => {
  assert.deepEqual(langSection('## en\n- A\n- B\n\n## ru\n- В\n', 'ru'), ['В']);
  assert.deepEqual(langSection('## en\n- A\n- B\n\n## ru\n- В\n', 'en'), ['A', 'B']);
  assert.deepEqual(parseEducation('## Образование\n- en: X\n- ru: Икс\n\n## Другое\n- en: no\n', 'en'), ['X']);

  const pool = parseSoftSkills(
    `## ownership\n- tags: ownership, autonomy\n- en: Own EN\n- ru: Own RU\n\n## mentoring\n- tags: mentoring\n- en: Mentor EN\n- ru: Mentor RU\n\n## adaptability\n- tags: adaptability\n- en: Adapt EN\n- ru: Adapt RU\n`,
  );
  assert.equal(pool.size, 3);
  assert.deepEqual(pool.get('ownership')!.tags, ['ownership', 'autonomy']);
  assert.deepEqual(resolveSoftSkills(pool, 'en', undefined, 2), ['Own EN', 'Mentor EN']);
  assert.deepEqual(
    resolveSoftSkills(pool, 'ru', softSkillRefs(['adaptability', { id: 'ownership', text: 'Кастом' }]), 2),
    ['Adapt RU', 'Кастом'],
  );
});

test('проверка должностей и стека последних двух мест по треку', () => {
  const cfg: TracksConfig = {
    stacks: {
      react: { FE: 'React', STATE: ['Redux Toolkit', 'Redux'], META: 'Next.js' },
      vue: { FE: 'Vue.js', STATE: ['Pinia', 'Vuex'], META: 'Nuxt' },
      nest: { BE: 'NestJS' },
    },
    jobs: ['Acme', 'Beta'],
    tracks: {
      react: {
        title: 'Senior Frontend Engineer (React)',
        projects: [],
        places: {
          Acme: { stack: ['react', 'nest'], title: 'Senior Frontend Engineer' },
          Beta: { stack: ['react', 'nest'], title: 'Senior Frontend Developer' },
        },
      },
      fullstack: {
        title: 'Senior Full Stack Engineer',
        projects: [],
        places: {
          Acme: { stack: ['react', 'nest'], title: 'Senior Full Stack Engineer' },
          Beta: { stack: ['react', 'nest'], title: 'Senior Full Stack Developer' },
        },
      },
      ai_engineer: {
        title: 'Senior Software Engineer (AI)',
        projects: [],
        places: {
          Acme: { stack: ['react', 'nest'], title: 'Senior AI Engineer', focus: 'ai' },
          Beta: { stack: ['react', 'nest'], title: 'Senior Full Stack Engineer' },
        },
      },
    },
    title_variants: [],
    limits: { bullets: [6, 5], min_bullets: [4, 3], projects: [2, 3], pages: 2 },
  };

  const goodReact = parseJobs(`## Experience
### Acme — Senior Frontend Engineer
2024 — Present
Stack: React, TypeScript
- Built UI.
### Beta — Senior Frontend Developer
2021 — 2024
Stack: React, Next.js
- Built SSR.
`);
  assert.deepEqual(checkTrackPlaces(goodReact, 'react', cfg), []);

  const wrongStack = parseJobs(`## Experience
### Acme — Senior Frontend Engineer
2024 — Present
Stack: Vue.js, Pinia
- Built UI.
### Beta — Software Engineer
2021 — 2024
Stack: React, TypeScript
- Built app.
`);
  const warns = checkTrackPlaces(wrongStack, 'react', cfg);
  assert.equal(warns.length, 2);
  assert.match(warns[0]!, /основной фронтенд-стек.*React/);
  assert.match(warns[1]!, /должность на Beta/);

  const goodAi = parseJobs(`## Experience
### Acme — Senior AI Engineer
2024 — Present
Stack: LangGraph, TypeScript, NestJS
- Built RAG and AI agents.
### Beta — Senior Full Stack Engineer
2021 — 2024
Stack: React, NestJS, PostgreSQL
- Built microservices.
`);
  assert.deepEqual(checkTrackPlaces(goodAi, 'ai_engineer', cfg), []);
});

test('общие навыки: parseCommonSkills (skills.md и legacy) и injectCommonSkills', () => {
  const skillsMd = `# Навыки
<!-- - Ignored -->
## Общие (автоподстановка в PDF)
### CI/CD
- Git
- Docker
### Tools
- npm / pnpm

## Основные (коммерческие)
- React, TypeScript
`;
  assert.deepEqual(parseCommonSkills(skillsMd), ['Git', 'Docker', 'npm / pnpm']);

  const legacyMd = `## VCS
- Git
- GitHub
`;
  assert.deepEqual(parseCommonSkills(legacyMd), ['Git', 'GitHub']);

  const resume = `## Skills
- **Core:** React, Docker, pnpm

## Experience
`;
  const injected = injectCommonSkills(resume, 'en', ['Git', 'Docker', 'npm / pnpm']);
  assert.match(injected, /- \*\*Tools & Practices:\*\* Git\n/);
  assert.doesNotMatch(injected, /Tools & Practices:.*Docker/);
  assert.doesNotMatch(injected, /Tools & Practices:.*pnpm/);
});

test('resolveTrackKey и проверка AI-опыта только на последнем месте (checkAiPlacement)', () => {
  const cfg: TracksConfig = {
    stacks: {},
    jobs: ['JBS', 'ContentX', 'Shutterfly'],
    tracks: {
      ai_engineer: {
        file: 'ai-engineer',
        title: 'Senior Software Engineer (AI)',
        projects: [],
        places: {
          JBS: { stack: [], title: 'Senior AI Engineer', focus: 'ai' },
          ContentX: { stack: [], title: 'Senior Software Engineer (Platform & APIs)' },
          Shutterfly: { stack: [], title: 'Senior Software Engineer' },
        },
      },
    },
    title_variants: [],
    limits: { bullets: [6, 5, 4], min_bullets: [4, 3, 2], projects: [2, 3], pages: 2 },
  };
  assert.deepEqual(resolveTrackKey('ai_engineer', cfg), { key: 'ai_engineer', fileBase: 'ai-engineer' });
  assert.deepEqual(resolveTrackKey('ai-engineer', cfg), { key: 'ai_engineer', fileBase: 'ai-engineer' });
  assert.deepEqual(resolveTrackKey('unknown', cfg), { key: null, fileBase: 'unknown' });

  const jobs = parseJobs(`## Experience
### JBS — Senior AI Engineer
2024 — Present
- Built LangGraph AI agents and RAG.
### ContentX — Senior Software Engineer (Platform & APIs)
2021 — 2024
- Built LLM integration with OpenAI.
### Shutterfly — Frontend Developer
2018 — 2021
- Built UI.
`);
  const aiWarns = checkAiPlacement(jobs);
  assert.equal(aiWarns.length, 1);
  assert.match(aiWarns[0]!, /ContentX.*LLM/);

  const placeWarns = checkTrackPlaces(jobs, 'ai-engineer', cfg);
  assert.equal(placeWarns.length, 1);
  assert.match(placeWarns[0]!, /должность на Shutterfly/);
});
