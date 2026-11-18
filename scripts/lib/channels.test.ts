import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseChannels, channelFromUrl, extractChannels, mergeChannels } from './channels.ts';

test('каналы: адрес для резюме принимается, служебные адреса исключаются', () => {
  assert.deepEqual(extractChannels('Send your CV to jobs@acme.org'), [
    { type: 'email', value: 'jobs@acme.org', by: 'text' },
  ]);
  assert.deepEqual(extractChannels('Для вопросов и резюме - просьба обращаться в лс [@yakushkinahr](https://t.me/yakushkinahr)'), [
    { type: 'telegram', value: '@yakushkinahr', by: 'text' },
  ]);
  assert.deepEqual(extractChannels('Контакты: @t0ny\\_dev'), [
    { type: 'telegram', value: '@t0ny_dev', by: 'text' },
  ]);
  for (const text of [
    'Send your CV to support@acme.org',
    'For privacy questions email jobs@acme.org',
    'Contact accommodations@acme.org for adjustments',
    'Company news: https://t.me/acmenews',
    'Apply: https://facebook.com/sharer/example',
    'Обязательно пишите в поддержку https://t.me/freeIT_job',
  ]) assert.deepEqual(extractChannels(text), [], text);
});

test('Telegram-пост как source_url не становится личным каналом отклика', () => {
  assert.equal(channelFromUrl('https://t.me/program_job/6803'), null);
  assert.deepEqual(channelFromUrl('https://t.me/recruiter_hr'), { type: 'telegram', value: '@recruiter_hr', by: undefined });
  const chans = baseChannels(
    { source: 'telegram', source_url: 'https://t.me/program_job/6803', real_url: null, apply_channels: [] },
    '# Role — Company\n\nSource: [Telegram @program_job](https://t.me/program_job/6803)\n\n- **Канал:** @program_job\n\nКонтакты: [@Sadakovd](https://t.me/Sadakovd)\n',
  );
  assert.deepEqual(chans, [{ type: 'telegram', value: '@Sadakovd', by: 'text' }]);
});

test('mailto сохраняет тему и не дублируется при извлечении', () => {
  const url = 'mailto:Jobs@acme.org?subject=Vue+Developer';
  assert.deepEqual(channelFromUrl(url), { type: 'email', value: 'jobs@acme.org', by: undefined, note: 'тема: Vue Developer' });
  assert.deepEqual(extractChannels('Apply: ' + url), [
    { type: 'email', value: 'jobs@acme.org', by: 'text', note: 'тема: Vue Developer' },
  ]);
});

test('повреждённое кодирование mailto пропускается без потери других каналов', () => {
  for (const url of ['mailto:jobs%ZZ@acme.org', 'mailto:jobs@acme.org?subject=%E0%A4']) {
    assert.equal(channelFromUrl(url), null);
  }
  assert.ok(extractChannels('Apply: mailto:bad%ZZ@acme.org\nSend CV to hiring@acme.org')
    .some((c) => c.value === 'hiring@acme.org'));
});

test('слияние сохраняет ручную заметку и не меняет исходный массив', () => {
  const base = [{ type: 'email' as const, value: 'jobs@acme.org', by: 'agent' as const, note: 'приложить портфолио' }];
  const before = structuredClone(base);
  assert.deepEqual(mergeChannels(base, [
    { type: 'email', value: 'JOBS@acme.org', by: 'text' }, null,
    { type: 'telegram', value: '@recruiter', by: 'text' },
  ]), [...base, { type: 'telegram', value: '@recruiter', by: 'text' }]);
  assert.deepEqual(base, before);
});
