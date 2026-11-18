/**
 * Реестр провайдеров сбора. Новый источник: scripts/providers/<id>.ts + строка здесь + config/sources.md
 * и config/apply-priority.yaml. Стандартные ленты (RSS/Atom/JSON Feed) добавляются без кода —
 * секция `feeds` в config/sources.yaml.
 */
import type { Provider } from '../lib/collect.ts';
import { ats } from './ats.ts';
import { getonbrd } from './getonbrd.ts';
import { hn } from './hn.ts';
import { himalayas, jobicy } from './remote-boards.ts';
import { yc } from './more-boards.ts';
import { bumeran, computrabajo, zonajobs } from './argentina.ts';
import { geekjob, getmatch, hh } from './cis.ts';
import { feedProviders } from './feed.ts';
import { strider } from './strider.ts';
import { telegram } from './telegram.ts';

// Отключены по статистике (см. config/sources.md §«Наблюдения по источникам»):
// remoteok, remotive, workingnomads, landingjobs (провайдеры сохранены в своих файлах).
export const providers: Record<string, Provider> = { ats, getonbrd, hn, himalayas, jobicy, yc, bumeran, zonajobs, computrabajo, hh, getmatch, geekjob, telegram, strider, ...feedProviders() };
