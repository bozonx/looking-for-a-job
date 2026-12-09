import test from 'node:test';
import assert from 'node:assert/strict';
import { checkApplication, checkCoverLetter } from './applycheck.ts';

test('checkCoverLetter: чистое письмо проходит без ошибок и предупреждений', () => {
  const letter = `Hi Acme team,

Your workflow engine aligns closely with my recent work on multi-agent orchestration.
At JBS, I migrated the admin platform to Vue 3 and TypeScript, cutting bundle size by 420 KB.
I work remotely from Argentina (UTC-3) with full overlap for US hours.

Happy to jump on a quick call this week.`;

  const r = checkCoverLetter(letter);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warns, []);
});

test('checkCoverLetter: ловит клише, AI-штампы, утечку РФ и пропущенное кодовое слово', () => {
  const letter = `I am thrilled to apply! I am a passionate developer and a perfect fit.
In my previous role I was responsible for building APIs. Russian citizen.`;

  const r = checkCoverLetter(letter, {
    vacancy: {
      requirements_special: [{ type: 'keyword', details: 'указать кодовое слово "MANGO"' }],
    },
  });
  assert.ok(r.errors.some((e) => e.includes('passionate')));
  assert.ok(r.errors.some((e) => e.includes('perfect fit')));
  assert.ok(r.errors.some((e) => e.includes('thrilled/excited')));
  assert.ok(r.errors.some((e) => e.includes('гражданства/локации РФ')));
  assert.ok(r.errors.some((e) => e.includes('MANGO')));
  assert.ok(r.warns.some((w) => w.includes('I was responsible for')));
});

test('checkApplication: проверяет метку опоры и секцию Email', () => {
  const app = `---
vacancy: test-1
apply_method: email
state: prepared
---

## Развёрнутые ответы

### Why us?
I built a similar pipeline. · опора: прямой факт (JBS)

### Experience with Drizzle?
Used Prisma in prod.

## Email
To: jobs@acme.com · Subject: Senior Engineer — Ivan Kozyrin · Вложение: Ivan_Kozyrin_en.pdf
Hi Acme team,
`;

  const r = checkApplication(app);
  assert.deepEqual(r.errors, []);
  assert.equal(r.warns.length, 1);
  assert.match(r.warns[0]!, /Experience with Drizzle\?/);
});

test('checkApplication: ошибка при отсутствии ## Email для apply_method: email', () => {
  const app = `---
vacancy: test-2
apply_method: email
state: prepared
---

## Поля
`;
  const r = checkApplication(app);
  assert.ok(r.errors.some((e) => e.includes('## Email')));
});
