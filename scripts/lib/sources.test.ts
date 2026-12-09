/**
 * Согласованность источников: id провайдеров ↔ config/apply-priority.yaml ↔ BOARDS (target.ts) ↔ freshness_days
 * ↔ таблица config/sources.md. Падает, если новый источник добавлен не во все места. `npm test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { providers } from '../providers/index.ts';
import { BOARDS, applyMethodFromUrl, loadPriority, targetFromUrl } from './target.ts';
import { sourceConfig } from './job.ts';
import { ENGINE_ROOT, resolveConfig } from './env.ts';
import { feedProvider, parseSalaryText } from '../providers/feed.ts';
import { normalizeChannel, parseTelegramPage } from '../providers/telegram.ts';

const ids = Object.keys(providers);

test('каждый источник есть в apply-priority.yaml', () => {
  const p = loadPriority();
  assert.deepEqual(ids.filter((id) => !p.includes(id)), []);
});

test('каждый источник-агрегатор узнаётся по домену (BOARDS)', () => {
  // ats — первоисточник: его ссылки — домены ATS, а не площадки
  const boards = new Set(Object.values(BOARDS));
  assert.deepEqual(ids.filter((id) => id !== 'ats' && !boards.has(id)), []);
});

test('freshness_days: ключи — известные источники, у каждого источника есть срок', () => {
  const f = sourceConfig<Record<string, number | null>>('freshness_days') ?? {};
  assert.deepEqual(Object.keys(f).filter((k) => k !== 'default' && !ids.includes(k)), [], 'лишние ключи (опечатка?)');
  assert.deepEqual(ids.filter((id) => !(id in f)), [], 'нет явного срока');
});

test('каждый источник описан в таблице config/sources.md', () => {
  const md = fs.readFileSync(resolveConfig('sources.md'), 'utf8');
  assert.deepEqual(ids.filter((id) => !new RegExp(`^\\| ${id} \\|`, 'm').test(md)), []);
});

test('каждый источник есть в profile/accounts.example.md', () => {
  const md = fs.readFileSync(path.join(ENGINE_ROOT, 'profile', 'accounts.example.md'), 'utf8');
  assert.deepEqual(ids.filter((id) => id !== 'ats' && !new RegExp(`^\\| ${id} \\|`, 'm').test(md)), []);
});

test('ATS — по домену, не по подстроке', () => {
  assert.equal(applyMethodFromUrl('https://jobs.lever.co/acme/1'), 'ats-lever');
  assert.equal(applyMethodFromUrl('https://job-boards.greenhouse.io/acme/jobs/1'), 'ats-greenhouse');
  assert.equal(applyMethodFromUrl('https://acme.wd5.myworkdayjobs.com/x'), 'ats-workday');
  assert.equal(applyMethodFromUrl('https://cleverbridge.com/careers'), 'external');
  assert.equal(targetFromUrl('https://hh.kz/vacancy/1'), 'hh');
});

test('зарплата из текста', () => {
  assert.deepEqual(parseSalaryText('от 60 000 до 90 000 ₽'), { min: 60000, max: 90000, currency: 'RUB', period: 'month' });
  assert.deepEqual(parseSalaryText('до 250 000 ₽'), { min: null, max: 250000, currency: 'RUB', period: 'month' });
  assert.deepEqual(parseSalaryText('от 3 000 $'), { min: 3000, max: null, currency: 'USD', period: 'month' });
  assert.deepEqual(parseSalaryText('300 000–420 000 ₽ на руки (net)'), { min: 300000, max: 420000, currency: 'RUB', period: 'month' });
  assert.deepEqual(parseSalaryText('300 000-380 000 на руки'), { min: 300000, max: 380000, currency: 'RUB', period: 'month' });
  assert.deepEqual(parseSalaryText('Зарплата от 2000$'), { min: 2000, max: null, currency: 'USD', period: 'month' });
  assert.deepEqual(parseSalaryText('$3000 - $5000'), { min: 3000, max: 5000, currency: 'USD', period: 'month' });
  assert.equal(parseSalaryText('Москва'), null);
});

test('Хабр: город и зарплата из заголовка разделяются', async () => {
  const cfg = (sourceConfig<any[]>('feeds') ?? []).find((f) => f.id === 'habr');
  const p = feedProvider({ ...cfg, full_page: false });
  const item = (t: string) => `<item><title>${t}</title><link>https://career.habr.com/vacancies/${t.length}</link><author>Acme</author><description>x</description><pubDate>Mon, 16 Nov 2026 10:00:00 +0000</pubDate></item>`;
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel>${[
    'Требуется «Frontend-разработчик» (Москва, от 170 000 ₽)',
    'Требуется «Vue-разработчик» (от 60 000 до 90 000 ₽)',
    'Требуется «Fullstack» (Ульяновск)',
    'Требуется «Node.js-разработчик»',
  ].map(item).join('')}</channel></rss>`;
  const raws = p.parse(rss);
  const built = await Promise.all(raws.map((j) => j.build()));
  const got = raws.map((r, i) => [r.title, built[i]!.data.location, built[i]!.data.salary?.min ?? null, built[i]!.data.salary?.max ?? null]);
  assert.deepEqual(got, [
    ['Frontend-разработчик', 'Москва', 170000, null],
    ['Vue-разработчик', null, 60000, 90000],
    ['Fullstack', 'Ульяновск', null, null],
    ['Node.js-разработчик', null, null, null],
  ]);
});

test('Telegram: разбор постов каналов, service_message, теги, зарплата и ссылки', async () => {
  assert.equal(normalizeChannel('https://t.me/WebWorkerr/'), 'WebWorkerr');
  assert.equal(normalizeChannel('@hr_itwork'), 'hr_itwork');

  const html = `
    <link rel="prev" href="/s/test_ch?before=100">
    <div class="tgme_widget_message_wrap"><div class="tgme_widget_message service_message" data-post="test_ch/100">
      <div class="tgme_widget_message_text">pinned message</div>
    </div></div>
    <div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="test_ch/101">
      <div class="tgme_widget_message_text">
        <a href="?q=%23frontend">#frontend</a> <a href="?q=%23vue">#vue</a><br/>
        Acme Corp | Senior Vue Developer<br/>
        от 3 000 $ · Удалённо<br/>
        Отклик: <a href="https://jobs.lever.co/acme/123">Форма</a> или <a href="https://t.me/hr_acme">@hr_acme</a>
      </div>
      <time datetime="2026-11-17T10:00:00+00:00"></time>
    </div></div>
    <div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="test_ch/102">
      <div class="tgme_widget_message_text">
        <i class="emoji"><b>📑</b></i> Вакансия Frontend Developer (React)<br/>
        Удалённо<br/>
        <i class="emoji"><b>💎</b></i> BetaTech ищет разработчика.<br/>
        <a href="https://t.me/betatech_hr">@betatech_hr</a>
      </div>
      <time datetime="2026-11-17T11:00:00+00:00"></time>
    </div></div>
    <div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="test_ch/103">
      <div class="tgme_widget_message_text">
        Курс по Python #реклама erid: 12345
      </div>
      <time datetime="2026-11-17T12:00:00+00:00"></time>
    </div></div>
  `;

  const { jobs, prevUrl } = parseTelegramPage(html, 'test_ch');
  assert.equal(prevUrl, '/s/test_ch?before=100');
  assert.equal(jobs.length, 3);

  assert.equal(jobs[0]!.extId, 'test_ch_101');
  assert.equal(jobs[0]!.company, 'Acme Corp');
  assert.equal(jobs[0]!.title, 'Senior Vue Developer');
  assert.deepEqual(jobs[0]!.tags, ['frontend', 'vue']);
  const b0 = await jobs[0]!.build();
  assert.equal(b0.data.real_url, 'https://jobs.lever.co/acme/123');
  assert.deepEqual(b0.data.salary, { min: 3000, max: null, currency: 'USD', period: 'month' });
  assert.equal(b0.data.location, 'Удалённо');
  assert.ok(!b0.body.includes('?q=%23'), 'хэштеги не должны оставаться битыми ссылками ?q=%23');

  assert.equal(jobs[1]!.extId, 'test_ch_102');
  assert.equal(jobs[1]!.company, 'BetaTech');
  assert.equal(jobs[1]!.title, 'Frontend Developer (React)');
  const b1 = await jobs[1]!.build();
  assert.equal(b1.data.real_url, null);
  assert.equal(b1.data.source_url, 'https://t.me/test_ch/102');

  assert.equal(jobs[2]!.skip, 'реклама / промо / резюме');
});
