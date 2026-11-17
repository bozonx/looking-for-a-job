/**
 * Telegram-каналы с вакансиями: публичный веб-предпросмотр https://t.me/s/<channel> (без ключа и логина).
 * Список каналов — секция `telegram.channels` в config/sources.yaml.
 * Пагинация назад по истории через `<link rel="prev" href="/s/<channel>?before=<id>">`.
 */
import { eachTolerant, fetchText, sleep } from '../lib/http.ts';
import { freshnessDays } from '../lib/freshness.ts';
import { env } from '../lib/env.ts';
import { decodeEntities, makeJob, normEmployment, sourceConfig, toMs } from '../lib/job.ts';
import { parseSalaryText } from './feed.ts';
import type { Provider, RawJob } from '../lib/collect.ts';

interface TelegramConfig {
  channels?: string[];
}

const CHANNEL_FOOTER_RE = /\/(vakansii_it_bot|rabota_jobs_chnls|sendme_ads)\b/i;
const SKIP_POST_RE = /(?:^|\s)(?:#реклама|#промо|#резюме|#ищуработу)\b|\berid\s*[:=]/i;
const LEADING_DECOR_RE = /^(?:[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D]+\s*)+/u;

/** Нормализует имя канала из `@name`, `https://t.me/name` или `name`. */
export function normalizeChannel(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:s\/)?/i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
}

/** Очищает Telegram-HTML от обёрток эмодзи перед передачей в htmlToMarkdown. */
function cleanTelegramHtml(html: string): string {
  return html
    .replace(/<i\s+class="emoji"[^>]*><b>([\s\S]*?)<\/b><\/i>/gi, '$1')
    .replace(/<i\s+class="emoji"[^>]*>([\s\S]*?)<\/i>/gi, '$1')
    .replace(/<tg-emoji[^>]*>([\s\S]*?)<\/tg-emoji>/gi, '$1');
}

/** Переводит HTML поста в массив очищенных строк без тегов. */
function htmlToLines(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map((line) => decodeEntities(line))
    .filter(Boolean);
}

/** Извлекает первую внешнюю ссылку для отклика (не t.me и не поиск хэштегов). */
function extractApplyUrl(html: string, channel: string): string | null {
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = decodeEntities(m[1]);
    const label = decodeEntities(m[2]?.replace(/<[^>]+>/g, '')).toLowerCase();
    if (!/^https?:\/\//i.test(url)) continue;
    if (/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\//i.test(url)) continue;
    if (CHANNEL_FOOTER_RE.test(url)) continue;
    if (url.toLowerCase().includes(`/${channel.toLowerCase()}`)) continue;
    if (/(?:реклам|подпис|все каналы|предложить)/i.test(label)) continue;
    return url;
  }
  return null;
}

/** Извлекает хэштеги из текста поста. */
function extractHashtags(lines: string[]): string[] {
  const tags = new Set<string>();
  for (const line of lines) {
    for (const m of line.matchAll(/#([A-Za-zА-Яа-яЁё0-9_+#.-]{2,40})/g)) {
      tags.add(m[1]!.toLowerCase());
    }
  }
  return [...tags];
}

function isHashtagOnlyLine(line: string): boolean {
  const withoutTags = line.replace(/#[A-Za-zА-Яа-яЁё0-9_+#.-]+/g, '').trim();
  return withoutTags.length === 0;
}

/** Разбирает заголовок, компанию, локацию, зарплату и занятость из строк поста. */
function parsePostMeta(lines: string[]) {
  const contentLines = lines.filter((l) => !isHashtagOnlyLine(l));
  let title = '';
  let company = '';
  let location: string | null = null;
  let salary: ReturnType<typeof parseSalaryText> = null;
  let employment: string = 'unknown';

  for (const line of contentLines.slice(0, 12)) {
    const clean = line.replace(LEADING_DECOR_RE, '').trim();
    const mTitle = /^(?:должность|позиция|вакансия)\s*[:\-–]\s*(.+)$/i.exec(clean);
    if (mTitle && !title) title = mTitle[1]!.trim();

    const mComp = /^(?:компания|команда|работодатель)\s*[:\-–]\s*(.+)$/i.exec(clean);
    if (mComp && !company) company = mComp[1]!.trim();

    const mLoc = /^(?:формат работы|формат|локация|город)\s*[:\-–]\s*(.+)$/i.exec(clean);
    if (mLoc && !location) location = mLoc[1]!.trim();

    const mSal = /^(?:зарплатная вилка|зарплата|вилка|оплата|доход)\s*[:\-–]\s*(.+)$/i.exec(clean);
    if (mSal && !salary) salary = parseSalaryText(mSal[1]!);

    const mEmp = /^(?:занятость|тип занятости|график)\s*[:\-–]\s*(.+)$/i.exec(clean);
    if (mEmp && employment === 'unknown') employment = normEmployment(mEmp[1]!);
  }

  // Первая содержательная строка: «Company | Role» или «Вакансия <Role>» или просто заголовок
  const first = (contentLines[0] ?? '').replace(LEADING_DECOR_RE, '').trim();
  if (!title && first) {
    const pipe = first.split(/\s+\|\s+/).map((s) => s.trim()).filter(Boolean);
    if (pipe.length >= 2 && pipe[0]!.length <= 60) {
      if (!company) company = pipe[0]!;
      title = pipe.slice(1).join(' | ');
    } else {
      title = first.replace(/^вакансия\s+/i, '').trim();
    }
  }

  // «💎 Lamoda ищет ...»
  if (!company) {
    for (const line of contentLines.slice(0, 6)) {
      const m = /(?:^|💎\s*)([A-ZА-ЯЁ0-9][A-Za-zА-Яа-яЁё0-9 .&_-]{1,50}?)\s+ищет(?![\p{L}\p{N}])/u.exec(line);
      if (m) {
        company = m[1]!.trim();
        break;
      }
    }
  }

  // Короткие строки метаданных в шапке (например, «от 4000$ · Удалённо · Полная занятость»)
  for (const line of contentLines.slice(1, 6)) {
    if (line.length > 100) continue;
    if (!salary) {
      for (const part of line.split(/[·•|]/)) {
        salary = parseSalaryText(part.trim());
        if (salary) break;
      }
    }
    if (employment === 'unknown') employment = normEmployment(line);
    if (!location && /(?:^|[^\p{L}\p{N}])(?:удалённ\p{L}*|удаленн\p{L}*|remote|гибрид\p{L}*|офис)(?![\p{L}\p{N}])/iu.test(line)) {
      location = line.replace(LEADING_DECOR_RE, '').trim();
    }
  }

  return {
    title: (title || 'Без названия').slice(0, 160),
    company: (company || 'Unknown').slice(0, 80),
    location,
    salary,
    employment,
  };
}

/** Разбирает HTML-страницу `https://t.me/s/<channel>` в список вакансий и ссылку на предыдущую страницу. */
export function parseTelegramPage(html: string, fallbackChannel = 'telegram'): { jobs: RawJob[]; prevUrl: string | null } {
  const prevMatch = /<link\s+rel="prev"\s+href="([^"]+)"/i.exec(html);
  const prevUrl = prevMatch ? decodeEntities(prevMatch[1]) : null;
  const wraps = html.split(/<div class="tgme_widget_message_wrap/).slice(1);
  const jobs: RawJob[] = [];

  for (const wrap of wraps) {
    if (wrap.includes('service_message')) continue;
    const textMatch = /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(wrap);
    if (!textMatch) continue;

    const postMatch = /data-post="([^"]+)"/.exec(wrap);
    const post = postMatch?.[1] ?? '';
    const [chFromPost, msgId] = post.split('/');
    const channel = chFromPost || fallbackChannel;
    if (!msgId) continue;

    const dtMatch = /datetime="([^"]+)"/.exec(wrap);
    const postedAt = toMs(dtMatch?.[1] ?? null);

    const cleanedHtml = cleanTelegramHtml(textMatch[1]!);
    const lines = htmlToLines(cleanedHtml);
    if (!lines.length) continue;

    const fullText = lines.join('\n');
    const tags = extractHashtags(lines);
    const meta = parsePostMeta(lines);
    const applyUrl = extractApplyUrl(cleanedHtml, channel);
    const skip = SKIP_POST_RE.test(fullText) ? 'реклама / промо / резюме' : null;

    jobs.push(
      makeJob({
        extId: `${channel}_${msgId}`,
        postedAt,
        title: meta.title,
        company: meta.company,
        tags,
        sourceName: `Telegram @${channel}`,
        sourceUrl: `https://t.me/${channel}/${msgId}`,
        applyUrl,
        location: meta.location,
        salary: meta.salary,
        employment: meta.employment,
        extra: { Канал: `@${channel}` },
        html: cleanedHtml,
        skip,
      }),
    );
  }

  return { jobs, prevUrl };
}

export const telegram: Provider = {
  source: 'telegram',
  paginated: false,
  parse(input) {
    return parseTelegramPage(String(input ?? '')).jobs;
  },
  async fetchPage(page) {
    if (page > 0) return [];
    const cfg = sourceConfig<TelegramConfig>('telegram');
    const channels = (cfg?.channels ?? []).map(normalizeChannel).filter(Boolean);
    if (!channels.length) return [];

    const fresh = freshnessDays('telegram');
    const maxAgeDays = fresh == null ? env.COLLECT_MAX_AGE_DAYS : Math.min(env.COLLECT_MAX_AGE_DAYS, fresh);
    const cutoffMs = Date.now() - (maxAgeDays + 2) * 86400e3;
    const maxPages = Math.max(1, env.COLLECT_MAX_PAGES);

    const out: RawJob[] = [];
    await eachTolerant('telegram', channels, async (channel) => {
      let url: string | null = `https://t.me/s/${channel}`;
      for (let p = 0; p < maxPages && url; p++) {
        if (p > 0) await sleep(500);
        const html = await fetchText(url);
        const { jobs, prevUrl } = parseTelegramPage(html, channel);
        if (p === 0 && !jobs.length && !html.includes('tgme_page_widget')) {
          throw new Error(`канал @${channel} недоступен или без веб-предпросмотра`);
        }
        out.push(...jobs);
        const oldest = jobs.reduce<number | null>((min, j) => (j.postedAt != null && (min == null || j.postedAt < min) ? j.postedAt : min), null);
        if (!prevUrl || (oldest != null && oldest < cutoffMs)) break;
        url = prevUrl.startsWith('http') ? prevUrl : `https://t.me${prevUrl}`;
      }
    });

    return out.sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0));
  },
};
