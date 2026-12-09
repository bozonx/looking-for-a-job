/**
 * Проверки пакета отклика (cover-letter.<lang>.md и application.md)
 * по правилам config/cover-letter.md и config/form-answers.md.
 */
import { splitFrontMatter } from './resume.ts';

export interface CheckReport {
  errors: string[];
  warns: string[];
}

export interface VacancyHints {
  requirements_special?: { type: string; standard?: boolean; details: string }[];
  in_resume_negative?: string[];
}

/** Запрещённые клише и AI-штампы из config/cover-letter.md и config/form-answers.md. */
const BANNED_PHRASES: { label: string; re: RegExp }[] = [
  { label: 'passionate', re: /\bpassionate\b/i },
  { label: 'rockstar', re: /\brockstar\b/i },
  { label: 'ninja', re: /\bninja\b/i },
  { label: 'guru', re: /\bguru\b/i },
  { label: "I believe I'd be a great fit", re: /\bi believe i['’]d be a great fit\b/i },
  { label: 'perfect fit', re: /\bperfect fit\b/i },
  { label: 'dynamic team', re: /\bdynamic team\b/i },
  { label: 'hit the ground running', re: /\bhit the ground running\b/i },
  { label: 'think outside the box', re: /\bthink outside the box\b/i },
  { label: 'synergy', re: /\bsynergy\b/i },
  { label: 'I am confident that', re: /\bi am confident that\b/i },
  { label: 'I am writing to apply', re: /\bi am writing to apply\b/i },
  { label: 'I am thrilled/excited to apply', re: /\bi am (?:thrilled|excited) to apply\b/i },
  { label: 'As a seasoned', re: /\bas a seasoned\b/i },
  { label: 'In my previous role', re: /\bin my previous role\b/i },
  { label: 'Throughout my career', re: /\bthroughout my career\b/i },
  { label: 'I look forward to hearing from you at your earliest convenience', re: /\bi look forward to hearing from you at your earliest convenience\b/i },
];

const PASSIVE_CLICHES: { label: string; re: RegExp }[] = [
  { label: 'I was responsible for', re: /\bi was responsible for\b/i },
];

/** Утечка гражданства РФ / локации в РФ (запрещено profile/about.md и profile/cover-letter.md). */
const RUSSIA_LEAK_RE = /\b(russian citizen|citizenship:\s*russia|from russia|based in russia)\b|гражданств[оа]\s+рф|росси(йск|я)[а-яё]*\s+граждан/iu;

const SUPPORT_MARKER_RE = /опора:\s*(прямой факт|смежный факт|инженерный подход)/i;

function findLeaksAndCliches(text: string, r: CheckReport, scope: string): void {
  for (const { label, re } of BANNED_PHRASES) {
    if (re.test(text)) r.errors.push(`${scope}: запрещённое клише/AI-штамп «${label}»`);
  }
  for (const { label, re } of PASSIVE_CLICHES) {
    if (re.test(text)) r.warns.push(`${scope}: пассивный штамп «${label}» — замени на активный залог`);
  }
  if (RUSSIA_LEAK_RE.test(text)) {
    r.errors.push(`${scope}: упоминание гражданства/локации РФ (запрещено profile/about.md)`);
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Проверка текста сопроводительного письма (cover-letter.<lang>.md). */
export function checkCoverLetter(raw: string, opts: { short?: boolean; vacancy?: VacancyHints } = {}): CheckReport {
  const r: CheckReport = { errors: [], warns: [] };
  const trimmed = raw.trim();
  if (!trimmed) {
    r.errors.push('письмо пустое');
    return r;
  }
  if (/^#{1,6}\s/m.test(trimmed)) r.warns.push('в cover-letter есть markdown-заголовок (по config/cover-letter.md — только текст письма)');
  if (/<!--/.test(trimmed)) r.warns.push('в cover-letter есть HTML-комментарии');
  if (/^---\r?\n/.test(trimmed)) r.warns.push('в cover-letter есть front matter (по config/cover-letter.md — только текст письма)');

  findLeaksAndCliches(trimmed, r, 'письмо');

  const words = trimmed.split(/\s+/).filter(Boolean).length;
  if (opts.short) {
    if (trimmed.length >= 500) r.warns.push(`короткое письмо: ${trimmed.length} симв. (лимит < 500)`);
  } else if (words > 180) {
    r.warns.push(`письмо длиннее цели (~150 слов): ${words} слов`);
  }

  for (const neg of opts.vacancy?.in_resume_negative ?? []) {
    const term = String(neg).trim();
    if (!term) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'iu');
    if (re.test(trimmed)) r.warns.push(`в письме упомянуто «${term}» из in_resume_negative вакансии`);
  }

  for (const spec of opts.vacancy?.requirements_special ?? []) {
    if (!['keyword', 'cover_letter', 'note'].includes(spec.type)) continue;
    const quoted = /["“'«`]([^"”'»`\n]{2,80})["”'»`]/.exec(spec.details)?.[1]?.trim();
    if (spec.type === 'keyword' && quoted) {
      if (!trimmed.toLowerCase().includes(quoted.toLowerCase())) {
        r.errors.push(`не найдено кодовое слово «${quoted}» из requirements_special`);
      }
    } else {
      r.warns.push(`проверь requirements_special (${spec.type}): ${spec.details}`);
    }
  }

  return r;
}

/** Извлечь секцию `## Name` из markdown. */
function extractSection(body: string, heading: string): string | null {
  for (const part of body.split(/^##\s+/m).slice(1)) {
    const nl = part.search(/\r?\n/);
    const title = (nl < 0 ? part : part.slice(0, nl)).trim();
    if (title === heading || title.startsWith(`${heading} (`)) {
      return (nl < 0 ? '' : part.slice(nl + 1)).trim();
    }
  }
  return null;
}

/** Проверка пакета application.md. */
export function checkApplication(raw: string): CheckReport {
  const r: CheckReport = { errors: [], warns: [] };
  if (!/^---\r?\n[\s\S]*?\r?\n---/.test(raw)) {
    r.errors.push('application.md: отсутствует YAML front matter');
    return r;
  }
  const { data, body } = splitFrontMatter(raw);
  if (!data.vacancy) r.errors.push('application.md: нет поля vacancy во front matter');
  if (!data.state) r.errors.push('application.md: нет поля state во front matter');

  const answersSection = extractSection(body, 'Развёрнутые ответы');
  if (answersSection) {
    findLeaksAndCliches(answersSection, r, 'Развёрнутые ответы');
    const blocks = answersSection.split(/^###\s+/m).slice(1);
    for (const block of blocks) {
      const qTitle = block.split(/\r?\n/, 1)[0]?.trim() || '?';
      if (!SUPPORT_MARKER_RE.test(block)) {
        r.warns.push(`ответ «${qTitle}»: нет метки опоры («опора: прямой факт / смежный факт + мостик / инженерный подход»)`);
      }
    }
  }

  const emailSection = extractSection(body, 'Email');
  if (data.apply_method === 'email') {
    if (!emailSection) {
      r.errors.push('application.md: для apply_method: email обязательна секция ## Email');
    } else {
      if (!/\bTo:\s*\S+@\S+/i.test(emailSection)) r.errors.push('## Email: не указан корректный адрес в To:');
      if (!/\bSubject:\s*\S+/i.test(emailSection)) r.errors.push('## Email: не указана тема в Subject:');
      if (!/(Вложение|Attachment):\s*\S+/i.test(emailSection)) r.warns.push('## Email: не указано вложение PDF');
      findLeaksAndCliches(emailSection, r, '## Email');
    }
  } else if (emailSection) {
    findLeaksAndCliches(emailSection, r, '## Email');
  }

  return r;
}
