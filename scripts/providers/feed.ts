/**
 * Стандартные ленты: RSS 2.0, Atom 1.0 и JSON Feed (https://jsonfeed.org).
 * Каждая лента из секции `feeds` в config/sources.yaml становится отдельным источником.
 * У одной ленты может быть несколько URL (категории площадки) — элементы сливаются, свежие первыми.
 */
import { XMLParser } from 'fast-xml-parser';
import { eachTolerant, fetchText, warn } from '../lib/http.ts';
import { jobPosting } from '../lib/jsonld.ts';
import { htmlToMarkdown } from '../lib/html.ts';
import { decodeEntities, makeJob, normEmployment, sourceConfig, stripTags, toMs } from '../lib/job.ts';
import type { Provider, RawJob } from '../lib/collect.ts';

export interface FeedConfig {
  id: string;
  name?: string;
  urls: string[];
  title_format?: 'company: title' | 'title at company' | 'title';
  location_field?: string;
  company_field?: string;
  tags_field?: string;
  employment_field?: string;
  /**
   * регулярка по заголовку с именованными группами title / company / location / salary (вместо title_format);
   * salary — текст вида «от 100 000 до 150 000 ₽» (месячная), разбирается parseSalaryText
   */
  title_regex?: string;
  /** регулярка по тексту описания (без HTML, абзац = строка) с группами company / location — когда площадка пишет их в описание */
  description_regex?: string;
  /**
   * в ленте обрезанное описание: для прошедших предфильтр грузить страницу вакансии и брать полный текст
   * из schema.org JobPosting (ld+json); не нашлось — остаётся описание из ленты
   */
  full_page?: boolean;
}

/** Элемент ленты в общем виде, независимо от формата. */
export interface FeedItem {
  id: string;
  title: string;
  link: string;
  date: number | null;
  html: string;
  author: string | null;
  categories: string[];
  /** все простые поля элемента (для location_field и т.п.) */
  fields: Record<string, string>;
}

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  cdataPropName: false,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => ['item', 'entry', 'category', 'link'].includes(name),
});

const arr = <T>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Текст узла XML: строка, число или объект с #text. */
function txt(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return txt(v[0]);
  if (typeof v === 'object') return txt((v as Record<string, unknown>)['#text']);
  return '';
}

function simpleFields(o: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    const t = txt(v);
    if (t && !k.startsWith('@_')) out[k] = t;
  }
  return out;
}

/** Разбор текста ленты любого поддерживаемого формата. */
export function parseFeed(input: unknown): FeedItem[] {
  // JSON Feed
  const json = typeof input === 'string' && input.trimStart().startsWith('{') ? JSON.parse(input) : input;
  if (json && typeof json === 'object' && Array.isArray((json as any).items) && String((json as any).version ?? '').includes('jsonfeed')) {
    return ((json as any).items as any[]).map((it) => ({
      id: String(it.id ?? it.url),
      title: String(it.title ?? ''),
      link: String(it.url ?? it.external_url ?? ''),
      date: toMs(it.date_published ?? it.date_modified),
      html: String(it.content_html ?? it.content_text ?? it.summary ?? ''),
      author: it.authors?.[0]?.name ?? it.author?.name ?? null,
      categories: arr(it.tags).map(String),
      fields: simpleFields(it),
    }));
  }
  if (typeof input !== 'string') throw new Error('лента: ожидается XML или JSON Feed');
  const doc = xml.parse(input);

  // RSS 2.0
  const channel = doc?.rss?.channel ?? doc?.['rdf:RDF'];
  if (channel) {
    const items = arr(channel.item ?? doc?.['rdf:RDF']?.item) as Record<string, unknown>[];
    return items.map((it) => {
      const link = txt(it.link) || txt(it.guid);
      return {
        id: txt(it.guid) || link,
        title: txt(it.title),
        link,
        date: toMs(txt(it.pubDate) || txt(it['dc:date'])),
        html: txt(it['content:encoded']) || txt(it.description),
        author: txt(it['dc:creator']) || txt(it.author) || null,
        categories: arr(it.category as unknown[]).map(txt).filter(Boolean),
        fields: simpleFields(it),
      };
    });
  }

  // Atom 1.0
  const feed = doc?.feed;
  if (feed) {
    return (arr(feed.entry) as Record<string, any>[]).map((e) => {
      const links = arr(e.link) as Record<string, string>[];
      const alt = links.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') ?? links[0];
      return {
        id: txt(e.id) || alt?.['@_href'] || '',
        title: txt(e.title),
        link: alt?.['@_href'] ?? '',
        date: toMs(txt(e.published) || txt(e.updated)),
        html: txt(e.content) || txt(e.summary),
        author: txt(e.author?.name) || null,
        categories: arr(e.category as Record<string, string>[]).map((c) => c['@_term'] ?? txt(c)).filter(Boolean),
        fields: simpleFields(e),
      };
    });
  }
  throw new Error('лента: не RSS, Atom или JSON Feed');
}

function splitTitle(raw: string, fmt: FeedConfig['title_format']): { title: string; company: string | null } {
  const t = decodeEntities(raw);
  if (fmt === 'company: title') {
    const i = t.indexOf(': ');
    if (i > 0) return { company: t.slice(0, i), title: t.slice(i + 2) };
  }
  if (fmt === 'title at company') {
    const m = t.match(/^(.*)\s+at\s+(.+)$/i);
    if (m) return { title: m[1]!, company: m[2]! };
  }
  return { title: t, company: null };
}

/** Короткий стабильный id элемента: хвост ссылки/guid. */
function itemExtId(it: FeedItem): string {
  const s = (it.id || it.link).replace(/[?#].*$/, '').replace(/\/+$/, '');
  return s.split('/').pop()!.slice(-80) || String(Math.abs(hash(s)));
}

/** Текст описания построчно: абзацы и <br> — переводы строк, внутри строки — как stripTags. */
function textLines(html: string): string {
  return html
    .split(/<\/p>|<br\s*\/?>|<\/li>|<\/h\d>|\n/i)
    .map((l) => stripTags(l))
    .filter(Boolean)
    .join('\n');
}

/** Ссылка без utm-меток (иначе одна вакансия из разных лент даёт разные URL). */
function cleanLink(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (k.startsWith('utm_')) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return url;
  }
}

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

const CURRENCY: Record<string, string> = { '₽': 'RUB', 'руб': 'RUB', 'руб.': 'RUB', 'р.': 'RUB', '$': 'USD', 'usdt': 'USD', '€': 'EUR', '₸': 'KZT', '₴': 'UAH', '£': 'GBP' };

/** «от 100 000 до 150 000 ₽» / «до 250 000 ₽» / «от 3 000 $» / «300 000–420 000 ₽ на руки» / «$3000 - $5000» → месячная вилка; не разобралось — null. */
export function parseSalaryText(text: string): { min: number | null; max: number | null; currency: string; period: 'month' } | null {
  const num = (s?: string) => {
    if (!s) return null;
    const k = /[kк]$/i.test(s.trim()) ? 1000 : 1;
    const v = Number(s.replace(/[kк\s\u00a0]/gi, '').replace(',', '.'));
    return Number.isFinite(v) && v > 0 ? Math.round(v * k) : null;
  };
  const clean = text
    .trim()
    .replace(/^(?:(?:зарплатная\s+вилка|зарплата|вилка|оплата|доход|з\/п|зп|salary|compensation)\s*[:\-–—]?\s*)/iu, '')
    .replace(/(?:\s*(?:в\s+месяц|\/\s*мес\.?|per\s+month|\/?\s*mo\b|до\s+вычета(?:\s+налогов)?|\bnet\b|\bgross\b|\(\s*(?:net|gross)\s*\)|на\s+руки))+$/giu, (m) =>
      /на\s+руки/iu.test(m) ? ' __NA_RUKI__' : '',
    )
    .trim();
  const hasNaRuki = clean.endsWith('__NA_RUKI__');
  const body = clean.replace(/\s*__NA_RUKI__$/, '').trim();
  const curPat = '([₽$€₸₴£]|USDT|USD|EUR|RUB|KZT|UAH|GBP|руб\\.?|р\\.)';
  const numPat = '(\\d[\\d\\s\\u00a0]*(?:[.,]\\d+)?\\s*[kк]?)';
  const toCur = (raw?: string) => (raw ? CURRENCY[raw.toLowerCase()] ?? raw.toUpperCase() : null);

  // 1. «от X до Y <cur>» / «от <cur> X до <cur> Y» / «до Y <cur>»
  const m1 = new RegExp(`^(?:от\\s+|from\\s+)?${curPat}?\\s*${numPat}?\\s*(?:(?:до|to)\\s+${curPat}?\\s*${numPat})?\\s*${curPat}?$`, 'iu').exec(body);
  if (m1) {
    const cur = toCur(m1[1] || m1[3] || m1[5]) ?? (hasNaRuki ? 'RUB' : null);
    const hasDoOnly = /^(?:до|to)\s+/i.test(body);
    const min = hasDoOnly ? null : num(m1[2]);
    const max = hasDoOnly ? num(m1[4] ?? m1[2]) : num(m1[4]);
    if (cur && (min != null || max != null) && (!hasNaRuki || cur !== 'RUB' || (min ?? max ?? 0) >= 30_000)) {
      return { min, max, currency: cur, period: 'month' };
    }
  }

  // 2. Диапазон через тире/дефис: «300 000–420 000 ₽», «$3000 - $5000», «300 000 - 380 000» (с «на руки»)
  const m2 = new RegExp(`^${curPat}?\\s*${numPat}\\s*[\\-–—]\\s*${curPat}?\\s*${numPat}\\s*${curPat}?$`, 'iu').exec(body);
  if (m2) {
    const cur = toCur(m2[1] || m2[3] || m2[5]) ?? (hasNaRuki ? 'RUB' : null);
    const min = num(m2[2]);
    const max = num(m2[4]);
    if (cur && min != null && max != null && min <= max && (!hasNaRuki || cur !== 'RUB' || min >= 30_000)) {
      return { min, max, currency: cur, period: 'month' };
    }
  }

  return null;
}

/** Метаданные со страницы Djinni вне JobPosting: допустимые страны кандидатов и обязательные языки. */
export function extractDjinniMeta(html: string): { countries: string | null; languages: string[] } {
  const locMatch = /<span[^>]*class="[^"]*\blocation-text\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(html);
  const countries = locMatch ? stripTags(decodeEntities(locMatch[1]!)).trim() || null : null;

  const languages: string[] = [];
  const langBlock = /<h\d[^>]*>\s*Required languages\s*<\/h\d>([\s\S]*?)(?:<h\d\b|<\/section\b|<footer\b|$)/i.exec(html)?.[1];
  if (langBlock) {
    const rowRe = /<div[^>]*class="[^"]*\bdetail-rows__line\b[^"]*"[^>]*>[\s\S]*?<span[^>]*class="[^"]*\bdetail-rows__name\b[^"]*"[^>]*>([\s\S]*?)<\/span>[\s\S]*?<span[^>]*class="[^"]*\bdetail-rows__value\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
    for (const m of langBlock.matchAll(rowRe)) {
      const name = stripTags(decodeEntities(m[1]!)).trim();
      const value = stripTags(decodeEntities(m[2]!)).trim();
      if (name && value) languages.push(`${name}: ${value}`);
    }
  }
  return { countries, languages };
}

export function feedProvider(cfg: FeedConfig): Provider {
  const name = cfg.name ?? cfg.id;
  const titleRe = cfg.title_regex ? new RegExp(cfg.title_regex, 'u') : null;
  const descRe = cfg.description_regex ? new RegExp(cfg.description_regex, 'u') : null;
  const toRaw = (it: FeedItem): RawJob | null => {
    if (!it.title || !/^https?:/.test(it.link)) return null;
    const tg = titleRe ? decodeEntities(it.title).match(titleRe)?.groups : undefined;
    const dg = descRe ? textLines(it.html).match(descRe)?.groups : undefined;
    const split = splitTitle(it.title, cfg.title_format);
    const title = tg?.title?.trim() || split.title;
    const company = tg?.company?.trim() || dg?.company?.trim() || split.company;
    const location = tg?.location?.trim() || dg?.location?.trim() || null;
    const salary = tg?.salary ? parseSalaryText(tg.salary) : null;
    const f = (k?: string) => (k ? decodeEntities(it.fields[k]) || null : null);
    const tags = cfg.tags_field ? (f(cfg.tags_field) ?? '').split(/,\s*|\s+and\s+/).filter(Boolean) : it.categories;
    const job = makeJob({
      extId: itemExtId(it),
      postedAt: it.date,
      title,
      company: f(cfg.company_field) ?? company ?? it.author ?? 'Unknown',
      tags,
      sourceName: name,
      sourceUrl: cleanLink(it.link),
      location: f(cfg.location_field) ?? location,
      employment: normEmployment(f(cfg.employment_field)),
      salary,
      extra: cfg.tags_field ? { Skills: f(cfg.tags_field) } : undefined,
      html: it.html,
    });
    if (!cfg.full_page) return job;
    const short = job.build;
    job.build = async () => {
      const base = await short();
      try {
        const html = await fetchText(base.data.source_url!);
        const jp = jobPosting(html);
        if (!jp?.description) {
          warn(`${cfg.id}: на странице ${base.data.source_url} нет JobPosting с описанием — оставлено описание из ленты`);
          return base;
        }
        // шапка (заголовок, Source, доп. поля) — из ленты, описание — полное со страницы;
        // компании нет в ленте (Djinni) — берём из JobPosting
        const fixCompany = job.company === 'Unknown' && !!jp.company;
        let head = base.body.split('\n\n').slice(0, 2).join('\n\n');
        if (fixCompany) head = head.replace(/^(# .*) — Unknown$/m, `$1 — ${jp.company}`);

        const djinniMeta = cfg.id === 'djinni' ? extractDjinniMeta(html) : null;
        let location = base.data.location ?? jp.location;
        if (djinniMeta?.countries) {
          // Для Djinni «Countries where we consider candidates» точнее, чем addressRegion из JSON-LD
          location = jp.remote ? `Remote; ${djinniMeta.countries}` : djinniMeta.countries;
        }
        const metaLines: string[] = [];
        if (location) metaLines.push(`- **Location:** ${location}`);
        if (djinniMeta?.languages.length) metaLines.push(`- **Required languages:** ${djinniMeta.languages.join(', ')}`);
        const metaBlock = metaLines.length ? `${metaLines.join('\n')}\n\n` : '';

        return {
          data: { ...base.data, ...(fixCompany ? { company: jp.company! } : {}), location, employment: base.data.employment !== 'unknown' ? base.data.employment : jp.employment },
          body: `${head}\n\n${metaBlock}${htmlToMarkdown(jp.description)}\n`,
        };
      } catch (e) {
        warn(`${cfg.id}: полная страница не загрузилась (${(e as Error).message}) — оставлено описание из ленты`);
        return base;
      }
    };
    return job;
  };
  const parse = (input: unknown): RawJob[] =>
    parseFeed(input)
      .map(toRaw)
      .filter((x): x is RawJob => !!x);
  return {
    source: cfg.id,
    paginated: false,
    parse,
    async fetchPage(page) {
      if (page > 0) return [];
      const all = new Map<string, RawJob>();
      await eachTolerant(`${cfg.id}: лента`, cfg.urls, async (url) => {
        for (const j of parse(await fetchText(url, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/xml, */*' } })))
          all.set(j.extId, j);
      });
      return [...all.values()].sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0));
    },
  };
}

/** Провайдеры для всех лент из config/sources.yaml. */
export function feedProviders(): Record<string, Provider> {
  const out: Record<string, Provider> = {};
  for (const cfg of sourceConfig<FeedConfig[]>('feeds') ?? []) {
    if (!/^[a-z0-9-]+$/.test(cfg.id)) throw new Error(`config/sources.yaml: id ленты "${cfg.id}" — только a-z, 0-9, дефис`);
    if (!cfg.urls?.length) throw new Error(`config/sources.yaml: у ленты ${cfg.id} нет urls`);
    out[cfg.id] = feedProvider(cfg);
  }
  return out;
}
