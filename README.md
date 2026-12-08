# looking-for-a-job

Система полуавтоматического поиска работы. Скрипты собирают вакансии с площадок, AI-агент (Claude Code или любой
агент, читающий `AGENTS.md`) оценивает их по личным предпочтениям, а локальный UI позволяет просматривать и отбирать.
Всё хранится локально в markdown-файлах, без базы данных. Агент адаптирует резюме и заполняет формы отклика; Submit нажимает пользователь.

- Документация: [docs/README.md](docs/README.md) — начните с [docs/getting-started.md](docs/getting-started.md),
  команды и запуск — [docs/running.md](docs/running.md).
- Дизайн, статус и план: [dev_docs/design.md](dev_docs/design.md).
- Инструкции агенту: [AGENTS.md](AGENTS.md), `playbooks/`.

## Отдельный приватный проект для данных (режим движка)

Движок можно подключить к отдельному приватному репозиторию, чтобы код оставался здесь, а все вакансии, резюме, конфиги и запуски хранились отдельно:

```bash
# 1. Установите зависимости в папке движка
cd looking-for-a-job && npm install && cd ..

# 2. Инициализируйте отдельный приватный проект для данных
mkdir my-job-search && cd my-job-search
node ../looking-for-a-job/scripts/cli.ts init
npm install
```

Команда `init` создаст `package.json`, `.gitignore`, `.env`, пустую папку `config/` для локальных переопределений (дефолты и справочники берутся из `node_modules/looking-for-a-job/config/`), шаблоны `profile/` и скопирует `AGENTS.md` для работы AI-агента (плейбуки и документация движка берутся из `node_modules/looking-for-a-job/`). Все команды (`npm run collect`, `npm run score`, `npm run dev`, `npm run validate` и т.д.) запускаются прямо из папки `my-job-search`. При обновлении движка синхронизируйте `AGENTS.md` командой `npm run sync`.

## Адаптация под себя

По умолчанию проект настроен под исходный профиль автора (Senior Frontend / Fullstack / AI / Automation, удалёнка или офис в Аргентине).
- Основные предпочтения, веса, источники, предфильтр и треки резюме правятся в `config/` (см. [docs/getting-started.md](docs/getting-started.md)).
- Часть ограничений пока зашита в TypeScript-коде: список треков (`TRACKS`) и стоп-флагов (`STOP_FLAGS`, включая `office_outside_ar`) — в `scripts/lib/enums.ts`, гео-скрининг под Аргентину (`hire_from_ar`) — в `scripts/lib/geoscreen.ts` и `scripts/lib/location.ts`. При адаптации под другую страну или другой набор направлений поправьте эти файлы вместе с `config/`.
