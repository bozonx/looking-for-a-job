/**
 * Telegram-каналы с вакансиями: публичный веб-предпросмотр https://t.me/s/<channel> (без ключа и логина).
 * Список каналов — секция `telegram.channels` в config/sources.yaml.
 * Пагинация назад по истории через `<link rel="prev" href="/s/<channel>?before=<id>">`.
 */
import { eachTolerant, fetchText, sleep } from '../lib/http.ts';
import { freshnessDays } from '../lib/freshness.ts';
import { env } from '../lib/env.ts';
import { decodeEntities, makeJob, normEmployment, sourceConfig, toMs } from '../lib/job.ts';
import { applyMethodFromUrl, boardFromUrl } from '../lib/target.ts';
import { lastAttempt, lastRun } from '../lib/lastrun.ts';
import { SeenStore } from '../lib/seen.ts';
import { parseSalaryText } from './feed.ts';
import type { Provider, RawJob } from '../lib/collect.ts';

interface TelegramConfig {
  channels?: string[];
}

const CHANNEL_FOOTER_RE = /\/(vakansii_it_bot|vacansy_resume_bot|rabota_jobs_chnls|sendme_ads|freeit_job)(?![\p{L}\p{N}_])/iu;
const SKIP_POST_RE =
  /(?:^|\s)(?:#реклама|#промо|#резюме|#ищуработу|#аутстафф?|#outstaff|#cv|#дайджест|#digest)(?![\p{L}\p{N}_-])|(?<![\p{L}\p{N}])erid\s*[:=]|(?:^|\n)\s*(?:available\s+for\s+outstaff|rates\s+and\s+cvs\s+in\s+pm|ищу\s+работу|ищу\s+проект)(?![\p{L}\p{N}])|вакансии\s+для\s+программистов\s*[—–-]\s*дёшево|размещайте\s+в\s+@[a-z0-9_]+[\s\S]{0,160}в\s+топе|(?<![\p{L}\p{N}])прайс\s+на\s+размещение(?![\p{L}\p{N}])/iu;
const LEADING_DECOR_RE = /^(?:[\s\u200B-\u200D\u2060\uFEFF\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F•▪▫▸►—–-]+)+/u;
const ROLE_WORD_RE =
  /(?:developer|engineer|architect|programmer|lead|fullstack|full-stack|frontend|front-end|backend|back-end|devops|qa|sdet|разработчик|программист|инженер|архитектор|тимлид|техлид|фронтенд|бэкенд|вайбкодер|верстальщик|автор|специалист)/iu;
const GREETING_ONLY_RE =
  /^(?:(?:всем|коллеги)\s+)?(?:привет\w*|здравствуйте|добрый\s+(?:день|вечер)|hi(?:\s+everyone|\s+all|\s+there)?|hello(?:\s+everyone)?|hey(?:\s+all)?|(?:ищут|ищем|требуется)\s+(?:разработчика|программиста|специалиста|инженера)|подробнее|описание(?:\s+вакансии)?)[!.,:\s]*$/iu;

/** Нормализует имя канала из `@name`, `https://t.me/name` или `name`. */
export function normalizeChannel(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:s\/)?/i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
}

/** Очищает Telegram-HTML от обёрток эмодзи, ссылок-пустышек, хэштег-ссылок и рекламных подвалов канала. */
function cleanTelegramHtml(html: string): string {
  return html
    .replace(/<a\b[^>]*>[\s\u200B-\u200D\u2060\uFEFF]*<\/a>/gi, '')
    .replace(/<i\s+class="emoji"[^>]*><b>([\s\S]*?)<\/b><\/i>/gi, '$1')
    .replace(/<i\s+class="emoji"[^>]*>([\s\S]*?)<\/i>/gi, '$1')
    .replace(/<tg-emoji[^>]*>([\s\S]*?)<\/tg-emoji>/gi, '$1')
    .replace(/<a\b[^>]*href="\?q=%23[^"]*"[^>]*>([\s\S]*?)<\/a>/gi, '$1')
    .replace(/<blockquote\b[^>]*>[\s\S]*?(?:freeIT_job|пишите\s+в\s+поддержку|это\s+мошенники)[\s\S]*?<\/blockquote>/gi, '')
    .replace(/(?:<br\s*\/?>|\n)*[^\n<]*<a\b[^>]*href="[^"]*(?:vakansii_it_bot|rabota_jobs_chnls|sendme_ads)[^"]*"[^>]*>[\s\S]*?<\/a>[^\n<]*(?=$|<br\s*\/?>|\n)/gi, '')
    .replace(/[\u200B\u2060\uFEFF]/g, '');
}

/** Переводит HTML поста в массив очищенных строк без тегов. */
function htmlToLines(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map((line) => decodeEntities(line).replace(/[\u200B\u2060\uFEFF]/g, '').trim())
    .filter(Boolean);
}

/** Извлекает первую релевантную внешнюю ссылку для отклика (ATS, джоб-борд, форма или ссылка в контексте отклика). */
function extractApplyUrl(html: string, channel: string): string | null {
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = decodeEntities(m[1]);
    const label = decodeEntities(m[2]?.replace(/<[^>]+>/g, '')).trim();
    const labelLow = label.toLowerCase();
    if (!/^https?:\/\//i.test(url)) continue;
    if (/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\//i.test(url)) continue;
    if (CHANNEL_FOOTER_RE.test(url) || /\berid\s*=/i.test(url)) continue;
    if (/\.(?:jpe?g|png|gif|webp|svg|mp4|webm|pdf)(?:[?#]|$)/i.test(url) || /\/media\/\d{4}\//i.test(url)) continue;
    if (url.toLowerCase().includes(`/${channel.toLowerCase()}`)) continue;
    if (/(?:реклам|подпис|все каналы|предложить|постим|поддержк)/i.test(labelLow)) continue;

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    const isKnownTarget = applyMethodFromUrl(url).startsWith('ats-') || !!boardFromUrl(url);
    const isJobPath = /(?:job|vacanc|vakansi|career|opening|position|apply|anket|form|vseti\.app|tally\.so|forms\.gle|docs\.google\.com\/forms|notion\.(?:so|site)|airtable\.com|typeform\.com)/i.test(url);
    const before = stripHtml(html.slice(Math.max(0, (m.index ?? 0) - 100), m.index ?? 0));
    const hasApplyCtx = /(?:отклик|ваканси|форм|анкет|резюме|подать|отправ|apply|application|job|career|link|ссылк|подробн|описани|тут|здесь)/i.test(`${before} ${labelLow}`);
    // Голая ссылка на корень домена компании посреди описания («Chefmarket (chefmarket.kg) — маркетплейс») — не форма отклика.
    const isBareRoot = (parsed.pathname === '/' || parsed.pathname === '') && !parsed.search;
    if (isKnownTarget || isJobPath || (hasApplyCtx && !isBareRoot)) return url;
  }
  return null;
}

function stripHtml(s: string): string {
  return decodeEntities(s.replace(/<[^>]+>/g, ' '));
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
  const withoutTags = line.replace(/#[A-Za-zА-Яа-яЁё0-9_+#.-]+/g, '').replace(/[,\s|/•·-]+/g, '').trim();
  return withoutTags.length === 0;
}

/** Разделяет склеенные плашки («Полностью удалённоПолная занятость») и убирает зарплату/занятость из строки локации. */
function cleanLocationText(raw: string): string | null {
  const splitCamel = raw.replace(/([а-яёa-z])([А-ЯЁA-Z])/gu, '$1 · $2');
  const parts = splitCamel
    .split(/[·•|]/)
    .map((p) => p.replace(LEADING_DECOR_RE, '').trim())
    .filter(Boolean)
    .filter((p) => !parseSalaryText(p) && normEmployment(p) === 'unknown');
  const joined = parts
    .join(' · ')
    .replace(/(?<![\p{L}\p{N}])(?:полная|частичная|проектная)\s+занятость(?![\p{L}\p{N}])/giu, '')
    .replace(/\b(?:full-?time|part-?time)\b/gi, '')
    .replace(/^[,\s·•|–—-]+|[,\s·•|–—-]+$/g, '')
    .trim();
  return joined || null;
}

/** Разбирает строку вида «Company | Role» или «Role — Company». */
function splitHeaderTitleCompany(line: string): { title: string; company: string | null } {
  const pipe = line.split(/\s+\|\s+/).map((s) => s.trim()).filter(Boolean);
  if (pipe.length >= 2 && pipe[0]!.length <= 60) {
    if (ROLE_WORD_RE.test(pipe[0]!) && !ROLE_WORD_RE.test(pipe[1]!)) {
      return { title: pipe[0]!, company: pipe[1]! };
    }
    return { company: pipe[0]!, title: pipe.slice(1).join(' | ') };
  }
  const dash = /^(.{4,90}?)\s+[—–]\s+([A-ZА-ЯЁ][A-Za-zА-Яа-яЁё0-9 .&_-]{1,40})$/u.exec(line);
  if (dash && ROLE_WORD_RE.test(dash[1]!) && !ROLE_WORD_RE.test(dash[2]!) && !/(?:удален|удалён|remote|офис|гибрид|руб|доллар)/iu.test(dash[2]!)) {
    return { title: dash[1]!.trim(), company: dash[2]!.trim() };
  }
  const inTeam = /^(.{4,80}?)\s+в\s+(?:команду|компанию|продукт)\s+[«"']?([A-ZА-ЯЁ][A-Za-zА-Яа-яЁё0-9 .&_-]{1,35}?)[»"']?(?:\s*\([^)]*\))?$/u.exec(line);
  if (inTeam && ROLE_WORD_RE.test(inTeam[1]!)) {
    return { title: line, company: inTeam[2]!.trim() };
  }
  return { title: line.replace(/^вакансия\s*[:\-–—]?\s*/i, '').trim(), company: null };
}

/** Разбирает заголовок, компанию, локацию, зарплату и занятость из строк поста. */
function parsePostMeta(lines: string[]) {
  const contentLines = lines.filter((l) => !isHashtagOnlyLine(l));
  let title = '';
  let company = '';
  let location: string | null = null;
  let salary: ReturnType<typeof parseSalaryText> = null;
  let employment: string = 'unknown';
  const metaLineIdx = new Set<number>();

  for (const [idx, line] of contentLines.slice(0, 14).entries()) {
    const clean = line.replace(LEADING_DECOR_RE, '').trim();
    const mTitle = /^(?:должность|позиция|вакансия|роль|position|role|job\s*title|vacancy)\s*[:\-–—]\s*(.+)$/i.exec(clean);
    if (mTitle && !title) {
      title = mTitle[1]!.trim();
      metaLineIdx.add(idx);
    }

    const mComp = /^(?:компания|команда|работодатель|заказчик|company|employer|client)\s*[:\-–—]\s*(.+)$/i.exec(clean);
    if (mComp && !company) {
      company = mComp[1]!.trim();
      metaLineIdx.add(idx);
    }

    const mLoc = /^(?:формат(?:\s+работы)?|локация|город|место\s+работы|location|work\s*format|workplace)\s*[:\-–—]\s*(.+)$/i.exec(clean);
    if (mLoc && !location) {
      location = mLoc[1]!.trim();
      metaLineIdx.add(idx);
    }

    const mSal = /^(?:зарплатная\s+вилка|зарплата|вилка|оплата|доход|з\/п|зп|salary|compensation)\s*[:\-–—]?\s*(.+)$/i.exec(clean);
    if (mSal) {
      const parsed = parseSalaryText(mSal[1]!) ?? parseSalaryText(clean);
      if (parsed && !salary) salary = parsed;
      metaLineIdx.add(idx);
    } else if (clean.length <= 60) {
      const standaloneSal = parseSalaryText(clean);
      if (standaloneSal) {
        if (!salary) salary = standaloneSal;
        metaLineIdx.add(idx);
      }
    }

    const mEmp = /^(?:занятость|тип\s+занятости|график|оформление|employment)\s*[:\-–—]\s*(.+)$/i.exec(clean);
    if (mEmp) {
      if (employment === 'unknown') employment = normEmployment(mEmp[1]!);
      metaLineIdx.add(idx);
    }
  }

  // Выбор строки заголовка, если нет явного «Должность: ...»
  if (!title) {
    const candidates: { idx: number; text: string }[] = [];
    for (const [idx, raw] of contentLines.slice(0, 6).entries()) {
      if (metaLineIdx.has(idx)) continue;
      const clean = raw.replace(LEADING_DECOR_RE, '').trim();
      if (!clean || GREETING_ONLY_RE.test(clean)) continue;
      if (parseSalaryText(clean)) continue;
      // Чистая строка формата/локации («Удалённо · Полная занятость») — не заголовок роли
      if (clean.length <= 60 && !ROLE_WORD_RE.test(clean) && /(?:^|[^\p{L}\p{N}])(?:удалённ\p{L}*|удаленн\p{L}*|remote|гибрид\p{L}*|офис|full-?time|полная\s+занятость)(?![\p{L}\p{N}])/iu.test(clean)) {
        continue;
      }
      candidates.push({ idx, text: clean });
    }
    let chosen = candidates[0]?.text ?? (contentLines[0] ?? '').replace(LEADING_DECOR_RE, '').trim();
    // Если первая строка — длинный вводный абзац («Компания X находится в поисках...»), а рядом есть короткая строка с названием роли
    if (chosen.length > 90 || /^(?:всем\s+привет|привет[!,.]|здравствуйте|добрый\s+день|компания\s+\S+\s+находится\s+в\s+поисках)/iu.test(chosen)) {
      const shortRole = candidates.slice(1, 4).find((c) => c.text.length <= 90 && ROLE_WORD_RE.test(c.text) && !/^(?:опыт|требования|условия|задачи|стек|ищут|ищем|мы)(?![\p{L}\p{N}])/iu.test(c.text));
      if (shortRole) chosen = shortRole.text;
    }
    if (chosen) {
      const split = splitHeaderTitleCompany(chosen);
      title = split.title;
      if (!company && split.company) company = split.company;
    }
  }

  // Извлечение компании из текста («💎 Lamoda ищет ...», «Компания Centicore находится в поисках ...», «About Elinext»)
  if (!company) {
    for (const line of contentLines.slice(0, 8)) {
      const clean = line.replace(LEADING_DECOR_RE, '').trim();
      const mSeek =
        /(?:^|(?<![\p{L}\p{N}])компания\s+|(?<![\p{L}\p{N}])в\s+компанию\s+|💎\s*)([A-ZА-ЯЁ][A-Za-zА-Яа-яЁё0-9 .&_-]{1,40}?)\s+(?:🩵\s+|—\s+)?(?:ищет|в\s+поисках|находится\s+в\s+поисках|приглашает)(?![\p{L}\p{N}])/iu.exec(
          clean,
        );
      if (mSeek) {
        company = mSeek[1]!.replace(/^компания\s+/i, '').trim();
        break;
      }
      const mAbout = /^(?:about|о\s+компании)\s+([A-ZА-ЯЁ][A-Za-zА-Яа-яЁё0-9 .&_-]{1,40})$/iu.exec(clean);
      if (mAbout && !/^(?:и\s+проекте|проекте|нас)$/iu.test(mAbout[1]!.trim())) {
        company = mAbout[1]!.trim();
        break;
      }
      const mDef = /^([A-ZА-ЯЁ][A-Za-zА-Яа-яЁё0-9 .&_-]{1,35}?)\s*(?:\([^)]{1,40}\)\s*)?[—–-]\s*(?:технологическая\s+компания|продуктовая\s+[a-zа-яё -]*компания|независимая\s+[a-zа-яё -]+|b2b-маркетплейс|международная\s+[a-zа-яё -]*компания|it-компания)/iu.exec(clean);
      if (mDef && !ROLE_WORD_RE.test(mDef[1]!)) {
        company = mDef[1]!.trim();
        break;
      }
    }
  }

  // Короткие строки метаданных в шапке (например, «от 4000$ · Удалённо · Полная занятость»)
  for (const line of contentLines.slice(1, 7)) {
    if (line.length > 100) continue;
    const splitCamel = line.replace(/([а-яёa-z])([А-ЯЁA-Z])/gu, '$1 · $2');
    if (!salary) {
      for (const part of splitCamel.split(/[·•|]/)) {
        salary = parseSalaryText(part.trim());
        if (salary) break;
      }
    }
    if (employment === 'unknown') employment = normEmployment(splitCamel);
    if (!location && /(?:^|[^\p{L}\p{N}])(?:удалённ\p{L}*|удаленн\p{L}*|remote|гибрид\p{L}*|офис|onsite|on-site|hybrid)(?![\p{L}\p{N}])/iu.test(splitCamel)) {
      location = cleanLocationText(splitCamel);
    }
  }

  if (location) location = cleanLocationText(location) ?? location;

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

    const rawTextHtml = textMatch[1]!;
    const cleanedHtml = cleanTelegramHtml(rawTextHtml);
    const lines = htmlToLines(cleanedHtml);
    if (!lines.length) continue;

    const fullText = lines.join('\n');
    const tags = extractHashtags(lines);
    const meta = parsePostMeta(lines);
    const applyUrl = extractApplyUrl(cleanedHtml, channel);
    const skip = SKIP_POST_RE.test(fullText) || /\berid\s*[:=]/i.test(rawTextHtml) ? 'реклама / промо / резюме' : null;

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
    const prev = lastRun('telegram');
    const attempt = lastAttempt('telegram');
    const resume = !!attempt && (!prev || attempt > prev);
    const capMs = Date.now() - (maxAgeDays + 2) * 86400e3;
    const cutoffMs = prev && !resume ? Math.max(capMs, prev - 2 * 86400e3) : capMs;
    const maxPages = Math.max(1, env.COLLECT_MAX_PAGES);
    const seen = new SeenStore('telegram');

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
        // На странице t.me/s/<channel> посты идут сверху вниз от старых к новым: если хвост старых постов уже известен, глубже не листаем.
        const headKnown = !resume && jobs.length > 0 && jobs.slice(0, Math.min(env.COLLECT_STOP_ON_SEEN, jobs.length)).every((j) => seen.has(`telegram-${j.extId}`));
        if (!prevUrl || headKnown || (oldest != null && oldest < cutoffMs)) break;
        url = prevUrl.startsWith('http') ? prevUrl : `https://t.me${prevUrl}`;
      }
    });

    return out.sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0));
  },
};
