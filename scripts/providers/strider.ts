/** Strider: публичный каталог и полные HTML-страницы без регистрации. */
import type { Provider, RawJob } from '../lib/collect.ts';
import { fetchText } from '../lib/http.ts';
import { decodeEntities, makeJob } from '../lib/job.ts';
import { jobPosting } from '../lib/jsonld.ts';
import { htmlToMarkdown } from '../lib/html.ts';

const ORIGIN = 'https://www.onstrider.com';
const text = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export async function striderDetail(html: string, sourceUrl: string, extId: string) {
  const jp = jobPosting(html);
  if (!jp?.description) throw new Error(`Strider: нет полного описания на ${sourceUrl}`);
  // В HTML дополнительно есть английский, отрасль и критерии отбора, отсутствующие в JSON-LD.
  const start = html.search(/<h1\b/i);
  const end = html.indexOf('Interested in this job?', start);
  if (start < 0 || end < 0) throw new Error(`Strider: изменилась вёрстка ${sourceUrl}`);
  const content = html.slice(start, end).replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
  const apply = [...html.matchAll(/href="([^"]+)"/g)].map((m) => decodeEntities(m[1]!)).find((s) => {
    try { const u = new URL(s); return u.hostname === 'app.onstrider.com' && !!u.searchParams.get('job_listing'); } catch { return false; }
  });
  const location = text(content).match(/(?:Argentina|Brazil|Colombia|Mexico)[^()<>]*\(100% remote\)/i)?.[0] ?? jp.location ?? 'Remote';
  const job = makeJob({
    extId, title: jp.title ?? '', company: 'Unknown', postedAt: null,
    sourceName: 'Strider', sourceUrl, location, employment: jp.employment,
    markdown: htmlToMarkdown(content),
  });
  const built = await job.build();
  // Ссылка на площадку — канал отклика, а не прямой сайт скрытого работодателя.
  if (apply) built.body += `\nОтклик: ${apply}\n`;
  built.data.posted_at = jp.datePosted?.slice(0, 10) ?? null;
  return built;
}

export function parseStrider(input: unknown): RawJob[] {
  if (typeof input !== 'string') throw new Error('Strider: ожидался HTML');
  const jobs = new Map<string, RawJob>();
  for (const m of input.matchAll(/<li\b[^>]*class="[^"]*group\/job-listing-item[^"]*"[\s\S]*?<a\b[^>]*href="(\/jobs\/[^"?#]+)"[^>]*><\/a>\s*<\/li>/g)) {
    const title = text(m[0].match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? '');
    const extId = m[1]!.match(/-([a-f0-9]{8})$/)?.[1];
    if (!title || !extId) continue;
    const tags = [...m[0].matchAll(/<span class="!leading-none pt-px">([\s\S]*?)<\/span>/g)].map((x) => text(x[1]!));
    const sourceUrl = `${ORIGIN}${m[1]}`;
    const job = makeJob({ extId, title, company: 'Unknown', postedAt: null, tags, sourceName: 'Strider', sourceUrl });
    job.build = async () => striderDetail(await fetchText(sourceUrl), sourceUrl, extId);
    jobs.set(extId, job);
  }
  return [...jobs.values()];
}

export const strider: Provider = {
  source: 'strider', paginated: false, snapshot: true,
  parse: parseStrider,
  async fetchPage() { return parseStrider(await fetchText(`${ORIGIN}/jobs`)); },
};
