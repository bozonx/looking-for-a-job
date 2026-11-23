# Источники

Только открытые API, стандартные ленты и HTML без защиты от ботов (без браузера, ключей и логина).

Три файла — три разные вещи:
- `config/sources.md` (этот) — что за площадки, почему подключены или отклонены, их особенности; для человека и агента.
- `config/sources.yaml` — настройки сбора для скриптов: ленты, компании ATS, запросы, фильтры, `freshness_days`.
- `config/apply-priority.yaml` — порядок мест **отклика** (сайт компании, ATS, email/Telegram, площадки); к сбору не относится.

Согласованность id между ними, `BOARDS` (`scripts/lib/target.ts`) и `freshness_days` проверяет `npm test` (`scripts/lib/sources.test.ts`).

| id | Площадка | Тип | Что это даёт | Статус |
|---|---|---|---|---|
| ats | Greenhouse / Lever / Ashby — сайты найма компаний (сбор; распознавание ссылок для отклика шире — workable, workday…) | api (JSON, по компании) | первоисточник: прямой `real_url`, закрытые вакансии → `possibly_closed` | ✅ |
| strider | Strider — https://www.onstrider.com/jobs | html + JobPosting (snapshot) | найм для LATAM, полные описания без входа; конечный работодатель скрыт | ✅ |
| getonbrd | Get on Board — https://www.getonbrd.com | api (JSON) | ЛатАм; удалёнка + офис/гибрид в Аргентине | ✅ |
| hn | Hacker News «Who is hiring» — через https://hn.algolia.com/api | api (JSON) | посты самих компаний, много стартапов | ✅ |
| remoteok | Remote OK — https://remoteok.com | api (JSON) | удалёнка; отключён по статистике (дубли, 100% `overall < 40`) | ⏸ отключён |
| himalayas | Himalayas — https://himalayas.app | api (JSON, поиск) | удалёнка, ограничения по стране/часовому поясу | ✅ |
| weworkremotely | We Work Remotely — https://weworkremotely.com | rss | удалёнка, платные размещения | ✅ |
| jobicy | Jobicy — https://jobicy.com | api (JSON) | удалёнка | ✅ |
| remotive | Remotive — https://remotive.com | api (JSON) | удалёнка; отключён по статистике (задержка ~24 ч, 1 категория, дубли) | ⏸ отключён |
| habr | Хабр Карьера — https://career.habr.com | rss + страница вакансии | русскоязычные компании, «можно удалённо» | ✅ |
| vuejobs | VueJobs — https://vuejobs.com | rss + страница вакансии | Vue/Nuxt, ~900 активных | ✅ |
| nodesk | NoDesk — https://nodesk.co | rss | удалёнка, только ~10 последних — собирать часто | ✅ |
| workingnomads | Working Nomads — https://www.workingnomads.com | api (JSON) | удалёнка; отключён по статистике (0 отскоренных, HTTP 429, реклама вместо ссылок) | ⏸ отключён |
| landingjobs | Landing.jobs — https://landing.jobs | api (JSON, snapshot) | Европа; отключён по статистике (0 сохранённых вакансий за 9 прогонов) | ⏸ отключён |
| yc | Y Combinator Jobs — https://www.ycombinator.com/jobs | html (JSON в `data-page`, snapshot) | стартапы YC, удалёнка | ✅ |
| bumeran | Bumeran — https://www.bumeran.com.ar | api (JSON, POST, `x-site-id: BMAR`) | Аргентина: офис/гибрид/удалёнка, IT-рубрика | ✅ |
| zonajobs | ZonaJobs — https://www.zonajobs.com.ar | api (JSON, та же платформа, `x-site-id: ZJAR`) | Аргентина, свой пул вакансий (не копия Bumeran) | ✅ |
| computrabajo | Computrabajo — https://ar.computrabajo.com | html + JobPosting на странице вакансии | Аргентина, рубрика «Informática y Telecom» | ✅ |
| djinni | Djinni — https://djinni.co | rss + страница вакансии | Украина/международные, удалёнка; компания — из JobPosting | ✅ |
| hh | HeadHunter СНГ — hh.kz, hh.uz, rabota.by, hh.kg, hh.az | html (JSON в `HH-Lux-InitialState`) + страница вакансии | Казахстан, Узбекистан, Беларусь, Кыргызстан, Азербайджан, Грузия; только «удалённо» | ✅ |
| getmatch | getmatch — https://getmatch.ru | api (JSON) | русскоязычные IT-компании, с зарплатами; только удалённые | ✅ |
| geekjob | GeekJob — https://geekjob.ru | api (JSON) + страница вакансии | русскоязычные IT-компании; только удалённые | ✅ |
| telegram | Telegram-каналы — `https://t.me/s/<channel>` | html (веб-предпросмотр) | публичные IT-каналы с прямыми контактами и ссылками | ✅ |
| hirehi | HireHi — https://hirehi.ru | api + JobPosting | 99.5% перелив с hh/сайтов/TG; ссылки на оригинал и контакты закрыты за логином и платной подпиской (лимит 30/мес) | ✗ не подключаем |
| naukri | Naukri — https://www.naukri.com | — | внутренний рынок Индии (офисы в Индии, резидентство PAN, вилки в INR) | ✗ не подключаем |
| facebook | Facebook Groups / Jobs | — | раздел Jobs закрыт; в группах — линейный персонал или мелкий бытовой фриланс, жёсткий антибот | ✗ не подключаем |
| indeed, jooble, talent, empleosit | — | — | вторичные агрегаторы: 403/капча Cloudflare или нет машиночитаемых данных | ✗ |
| euremotejobs, dailyremote, remoterocketship, wellfound, startup.jobs, 4dayweek, getmanfred, devby | — | — | Cloudflare/403 или лента без вакансий | ✗ |
| hh (api) | api.hh.ru | api | анонимный доступ закрыт (403) — поэтому `hh` разбирает HTML страницы поиска | ✗ |
| turing, toptal (платформа), lemon.io, arc.dev | — | — | вакансии только после регистрации/входа (Toptal как работодатель — в `ats`) | ✗ |
| relocate.me | — | html | только вакансии с переездом — противоречит `preferences.md` | ✗ не подключаем |
| linkedin | LinkedIn | html (браузер Orca) | — | после стабилизации |

Собрать все: `npm run collect`; один: `npm run collect -- <id>`; проверить без записи: `--dry-run`.

## Наблюдения по источникам и причины отключения / отказа

Раздел фиксирует практические выводы по качеству источников (на основе `npm run insights` и проверки площадок), чтобы не подключать заново шумовые или дублирующие сайты.

### Отключены после проверки на реальных прогонах (`⏸ отключён`)

Код провайдеров сохранён в `scripts/providers/`, домены оставлены в `BOARDS` (`scripts/lib/target.ts`) и `config/apply-priority.yaml`, но из активного реестра `scripts/providers/index.ts` они убраны:

1. **`landingjobs` (Landing.jobs):** за 9 прогонов (54 активные вакансии в снимке) дал **0 сохранённых вакансий** — почти все вакансии либо требуют офис/гибрид в Португалии/ЕС, либо не проходят по стеку.
2. **`remoteok` (Remote OK):** даёт сильную задержку и перелив старых/US-only вакансий; за 9 прогонов — всего 4 отскоренные вакансии, **100% с `overall < 40`** (средний `overall: 26`).
3. **`workingnomads` (Working Nomads):** очень короткая лента (~30–50 вакансий на все категории), 0 отскоренных релевантных вакансий, агрессивно отдаёт `HTTP 429` при сборе, а ссылки отклика ведут через редирект/рекламу.
4. **`remotive` (Remotive):** искусственная задержка публикации ~24 ч, жёсткое ограничение API (1 категория, не чаще раза в 6 ч), за всё время дал 1 отскоренную вакансию (`overall: 35`); весь поток дублируется в `himalayas`, `jobicy` и `ats`.

### Почему отклонены другие площадки (`✗ не подключаем`)

- **`hirehi.ru` (HireHi):** проверен API (`/api/search/jobs`) и карточки вакансий (`application/ld+json`). Из ~17 100 вакансий в базе собственных (`hirehi`) — всего **74 шт.** (~0.4%), остальное — агрегация с `hh.ru` (~3900), сайтов компаний (~11 100), Telegram (~1385) и LinkedIn (~240). При этом на самом сайте ссылки на первоисточник и прямые контакты рекрутеров **скрыты за авторизацией и пейволлом** (бесплатно до 30 контактов в месяц, далее PRO-тариф). Без логина карточка не даёт ни одного `apply_channel` или `real_url`, вынуждая агента искать каждую вакансию вручную через веб-поиск, хотя мы уже забираем те же источники напрямую.
- **`naukri.com` (Naukri):** локальный джоб-борд Индии (и частично стран Персидского залива). Вакансии рассчитаны на резидентов Индии (требуется местный налоговый статус и работа из офисов в Бангалоре/Хайдарабаде/Пуне) с зарплатами в рупиях (INR).
- **`indeed.com` / `ar.indeed.com` (Indeed) и `jooble`:** вторичные мета-агрегаторы за Cloudflare Turnstile (`HTTP 403`). В Аргентине индексируют те же `bumeran`, `zonajobs` и `computrabajo`, а в США — те же `ats` (Greenhouse/Lever/Workday), причём американский Indeed блокирует аккаунты и отклики без US IP/телефона.
- **Facebook (группы / Jobs):** раздел Facebook Jobs закрыт; в региональных и экспатских группах (Аргентина, Кипр, Таиланд) IT-вакансии уровня Senior/Lead не публикуются (только линейный персонал или мелкий бытовой фриланс), а запросы на автоматизацию/ботов от малого бизнеса в разы полнее представлены в публичных Telegram-каналах.
- **Американские агрегаторы с высокой долей `USA only` (`himalayas`, `jobicy`, `weworkremotely`, `vuejobs`):** оставлены включёнными, но для них ужесточён предфильтр в `config/prefilter.yaml` (`exclude_location_exact`, `exclude_title`, `exclude_text`), чтобы отсекать `US/CA/UK/EU only` на этапе загрузки без траты токенов LLM на скоринг.

## Особенности

### Компании из подборки LinkedIn: проверка 18.11.2026

Добавлены только источники с работающим API и признаками международной удалёнки.
Это основание для сбора, а не гарантия доступности каждой роли из Аргентины с гражданством РФ:
ограничения конкретной вакансии проверяются при скоринге.

| Компания | ATS / слаг | Основание |
|---|---|---|
| Automattic | Greenhouse / `automatticcareers` | [Международная удалёнка](https://automattic.com/work-with-us/); API содержит Experienced Software Engineer. Старый `automatticjobs` отвечает пустым списком. |
| Customer.io | Greenhouse / `customerio` | [Вакансии](https://job-boards.greenhouse.io/customerio): Product/AI, Backend и Developer Experience с локацией Americas Remote. |
| Cloudbeds | Greenhouse / `cloudbeds` | [Вакансии](https://job-boards.greenhouse.io/cloudbeds): Senior Software Engineer — Latin America; North America, в описании Remote First. |
| Canonical | Greenhouse / `canonical` | [Вакансии](https://job-boards.greenhouse.io/canonical): Home based — Worldwide, включая разработку; региональные роли проверять отдельно. |
| Brave Software | Greenhouse / `brave` | [Вакансии](https://job-boards.greenhouse.io/brave): Senior Build Systems Engineer — Anywhere; другие роли имеют ограничения. |
| Kit | Ashby / `kit` | [Вакансии](https://jobs.ashbyhq.com/kit): инженерные роли Remote, команда по всему миру, преимущественно время восточного побережья США. |
| Buffer | Ashby / `buffer` | [Вакансии](https://jobs.ashbyhq.com/buffer): Lead Security Engineer допускает UTC−3…UTC+3, есть Engineering Manager, Growth. |
| Circle | Ashby / `circle` | [Вакансии](https://jobs.ashbyhq.com/circle): Lead Engineer, Member Growth — Anywhere, команда из 30+ стран. Это Circle.so, не криптовалютная Circle. |

Уже подключены: GitLab, Grafana Labs, Linear, Supabase, PostHog, Zapier, DuckDuckGo, Toptal.
Сам Ashby ранее не был подключён (исправление первоначальной оценки списка); текущие инженерные роли
в проверенном API ограничены отдельными странами/ЕС, поэтому он не добавлен.

Close сейчас публикует инженерные роли USA Only. В проверенных API Docker, 1Password, Bitwarden,
Abnormal AI, Affirm, DigitalOcean и Coinbase не найдено достаточного основания для добавления
как источников разработки из Аргентины. Help Scout, GitBook, RevenueCat и Xapo Bank
в проверенных ответах не имеют открытых инженерных ролей; не добавлены на этом этапе.
Deel на старом Ashby и Automattic на старом Greenhouse возвращают пустые списки.
SafetyWing использует Pinpoint, Constructor — требует отдельной проверки актуального ATS;
поддерживаемый источник для них не подключён. Для остальных компаний подборки совместимость
с нашим ATS и доступность из Аргентины пока не подтверждены; отсутствие в конфигурации не означает запрет найма.

- **ats** — не лента «новые сверху», а снимок всех открытых вакансий компании (`snapshot`): нет отсечки по
  `COLLECT_MAX_AGE_DAYS` (давно открытая вакансия всё ещё реальна) и нет остановки на известных. Вакансия пропала
  из списка → `possibly_closed: true`, вернулась → `false`. Компания, чей API не ответил, не трогается (предупреждение в логе).
  Первый сбор по новой компании может дать много вакансий — очередь скоринга всё равно ограничена `SCORE_MAX_PER_RUN`.
  Компании — секция `ats` в `config/sources.yaml`; слаг берётся из адреса страницы вакансий.
- **getonbrd** — не-удалённые вакансии вне `office_countries` отсеиваются до предфильтра (в логе — «формат …»).
- **hn** — два последних треда; заголовок — роль из первой строки поста «Компания | Роль | Локация | …».
  Посты без такой строки («SEEKING …») отсеиваются.
- **habr, vuejobs, djinni** — в ленте описание обрезано (`full_page: true`): для прошедших предфильтр скрипт открывает
  страницу вакансии и берёт полный текст из schema.org JobPosting. Локация из ленты важнее локации из JobPosting.
  Хабр: компания — `author`; из скобок заголовка `(Город, от N до M ₽)` город идёт в `location`, вилка — в `salary`
  (месячная; любая часть может отсутствовать). VueJobs: компания и локация — из начала описания (`description_regex`).
  Djinni: компании в ленте нет — берётся из JobPosting.
- **yc** — список с `ycombinator.com/jobs/role/...` (страницы — `yc.pages`), описание — со страницы вакансии.
  Даты нет, только «N months ago» → примерный `posted_at`. Отклик — через аккаунт Work at a Startup.
- **bumeran, zonajobs** — фильтры `filters` в `config/sources.yaml`; описание — простой текст из выдачи. Компания часто
  скрыта («Confidencial» / «Importante compañía…») → `company_country: null`. Много объявлений кадровых агентств.
- **computrabajo** — дата в списке только «Hace N horas»; точная — из JobPosting на странице вакансии (грузится после предфильтра).
- **hh** — hh.kz/hh.uz/rabota.by/hh.kg/hh.az — одна база: один источник, страна задаётся `areas`. Пагинация
  по 50, `COLLECT_MAX_PAGES` действует на каждый запрос. Описание — JobPosting страницы вакансии (после предфильтра).
- **djinni** — неизвестный `primary_keyword` молча отдаёт всю ленту (продажи, финансы…) — проверяй значение на сайте
  (после правки — `npm run collect -- djinni --dry-run` и глазами по заголовкам).
- **getmatch, geekjob** — поиска нет, берётся весь поток; не удалённые отсеиваются до предфильтра (`remote_only`).
  GeekJob: дата в списке без года («16 ноября»), точная — в JobPosting.
- **telegram** — публичные каналы из `telegram.channels` в `config/sources.yaml` через веб-предпросмотр `t.me/s/<channel>`
  (без логина и API-ключей); пагинация назад через `rel="prev"` (`?before=`) в пределах `COLLECT_MAX_PAGES` и окна свежести.
- **landingjobs** — офисные вакансии отсеиваются до предфильтра (кроме `office_countries`).
- **Склейка внутри источника:** одна роль в нескольких локациях (vuejobs, ats, himalayas) — одна запись, локации через `;`.
- **Окно сбора и свежесть** — `docs/env.md`: окно у каждого источника от прошлого сбора, но не глубже
  `min(COLLECT_MAX_AGE_DAYS, freshness_days)` — старее не загружается вовсе; в скоринг идут только вакансии моложе
  `freshness_days`. Snapshot-источники (`ats`, `yc`, `landingjobs`) окна не имеют.
- **Короткие ленты** — NoDesk (~10), Working Nomads (~30–50), Djinni (100 на категорию): при редком сборе вакансии
  теряются, окно этого не компенсирует.
- **Условия площадок:** Remote OK, Remotive, Jobicy требуют ссылку на площадку как источник — она есть в `source_url` и в теле.
  Remotive просит не чаще 4 запросов в день — скрипт пропускает его, если с прошлого сбора < 6 ч; поэтому категория
  ровно одна (каждая — отдельный запрос), больше — ошибка конфигурации.

## Как добавить источник

- **RSS / Atom / JSON Feed** — без кода: блок в секции `feeds` в `config/sources.yaml` (`id`, `name`, `urls`, `title_format`,
  при необходимости `location_field` / `company_field` / `tags_field` / `employment_field`, `title_regex` /
  `description_regex`, `full_page`). Затем — шаги «Везде» ниже.
- **HTML-площадка** — сначала поищи машиночитаемое: RSS (`/feed`, `/rss`, `index.xml`), JSON в странице (`__NEXT_DATA__`,
  `data-page`), schema.org JobPosting (`scripts/lib/jsonld.ts`). Проверка доступности: `curl` без cookies → 200 и нет
  `challenge-platform`/«Just a moment». Площадки за Cloudflare/логином не подключаем.
- **Компания с Greenhouse / Lever / Ashby** — слаг в секцию `ats`.
- **Своё API** — `scripts/providers/<id>.ts` (интерфейс `Provider` из `scripts/lib/collect.ts`, построитель `makeJob` из
  `scripts/lib/job.ts`), строка в `scripts/providers/index.ts`, затем — шаги «Везде».
- **Везде** (для любого нового id): строка в таблице выше, место в `config/apply-priority.yaml`, домен(ы) в `BOARDS`
  (`scripts/lib/target.ts`), срок в `freshness_days`. Проверка — `npm test` (`scripts/lib/sources.test.ts`).

## Каналы отклика по источникам

Каналы извлекаются из source_url, real_url и текста; несколько каналов сохраняются одновременно.
Наличие email или контакта рекрутера не гарантируется: сохраняем только опубликованные данные.

| Источники | Основной канал | Дополнительные контакты и вход |
|---|---|---|
| ats | Форма Greenhouse / Lever / Ashby | Контакты из описания; требования входа зависят от ATS |
| getonbrd | Форма площадки или внешняя ссылка | Может требоваться аккаунт |
| hn | Ссылки и email из текста поста | Возможны несколько каналов, обычно без входа |
| remoteok, himalayas, remotive, jobicy | Внешняя ссылка отклика, если отдана источником | Email и мессенджеры из описания |
| weworkremotely, nodesk, workingnomads, landingjobs | Ссылка площадки или работодателя | Внешняя форма может требовать вход |
| habr, hh, djinni | Отклик на площадке | Обычно нужен аккаунт; опубликованные email/Telegram сохраняются дополнительно |
| vuejobs | Площадка или ссылка работодателя | Контакты из полного описания |
| yc | Work at a Startup | Нужен аккаунт |
| bumeran, zonajobs, computrabajo | Отклик на площадке | Обычно нужен аккаунт; дополнительные контакты только из текста |
| getmatch, geekjob | Площадка или внешний канал из описания | Условия входа проверять при подготовке отклика |

После сбора проверять долю записей без apply_channels по источникам в статистике;
для топовых вакансий без канала отдельно проверять исходную страницу и сайт компании.

### Strider

`npm run collect -- strider`: снимок публичного каталога, полные описания загружаются после предфильтра. JobPosting даёт дату и тип занятости; HTML добавляет уровень английского и критерии отбора. Компания — `Unknown`: Strider является посредником. Ссылка отклика с UUID сохраняется в тексте и извлекается в каналы; для отклика нужен аккаунт Strider. Дата публикации не ограничивает сбор открытого снимка.
