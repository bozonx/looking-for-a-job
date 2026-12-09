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
To: jobs@acme.com · Subject: Senior Engineer - Ivan Kozyrin · Вложение: Ivan_Kozyrin_en.pdf
Hi Acme team,
`;

  const r = checkApplication(app);
  assert.deepEqual(r.errors, []);
  assert.equal(r.warns.length, 1);
  assert.match(r.warns[0]!, /Experience with Drizzle\?/);
});

test('checkCoverLetter: ловит Markdown, типографику, списки, канцелярит и зарплату', () => {
  const letter = `Здравствуйте!

1. **Опыт:** имею практический опыт работы с «React» — ускорил LCP 3.6 s → 1.4 s.
- Сделал UI Kit на \`Storybook\`.
Желаемый уровень ЗП: от 3500 USD.`;

  const r = checkCoverLetter(letter);
  assert.ok(r.warns.some((w) => w.includes('Markdown-разметка')));
  assert.ok(r.warns.some((w) => w.includes('типографские кавычки')));
  assert.ok(r.warns.some((w) => w.includes('тире')));
  assert.ok(r.warns.some((w) => w.includes('юникод-стрелка')));
  assert.ok(r.warns.some((w) => w.includes('нумерованный список')));
  assert.ok(r.warns.some((w) => w.includes('точка/запятая в конце элемента списка')));
  assert.ok(r.warns.some((w) => w.includes('Имею практический опыт')));
  assert.ok(r.warns.some((w) => w.includes('желаемой зарплаты')));
});

test('checkApplication: проверяет ## Сообщение для telegram и игнорирует бэктики в служебных строках', () => {
  const cleanApp = `---
vacancy: test-tg-clean
apply_method: telegram
state: prepared
---

## Сообщение
Куда: \`@recruiter\` (https://t.me/recruiter)
Вложение: \`data/generated/test-tg-clean/Ivan_Kozyrin_ru.pdf\`

Здравствуйте! Откликаюсь на позицию Frontend Developer.

- 7 лет с React и TypeScript
- Резюме приложил в PDF

Буду рад обсудить задачи на созвоне.
`;
  const rClean = checkApplication(cleanApp);
  assert.deepEqual(rClean.errors, []);
  assert.deepEqual(rClean.warns, []);

  const badApp = `---
vacancy: test-tg-bad
apply_method: telegram
state: prepared
---

## Сообщение
Куда: \`@recruiter\`

1. **Резюме:** приложено.
Желаемая ЗП: 3500 USD.
`;
  const rBad = checkApplication(badApp);
  assert.deepEqual(rBad.errors, []);
  assert.ok(rBad.warns.some((w) => w.includes('## Сообщение: Markdown-разметка')));
  assert.ok(rBad.warns.some((w) => w.includes('## Сообщение: нумерованный список')));
  assert.ok(rBad.warns.some((w) => w.includes('## Сообщение: упоминание желаемой зарплаты')));
});

test('checkApplication: ошибка при отсутствии ## Сообщение для apply_method: telegram', () => {
  const app = `---
vacancy: test-tg-missing
apply_method: telegram
state: prepared
---

## Поля
`;
  const r = checkApplication(app);
  assert.ok(r.errors.some((e) => e.includes('## Сообщение')));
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
