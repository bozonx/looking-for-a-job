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
mkdir my-job-search && cd my-job-search
node ../looking-for-a-job/scripts/cli.ts init
npm install
```

Команда `init` создаст `package.json`, `.gitignore`, `.env`, стартовые `config/`, `profile/` и скопирует `AGENTS.md` и `playbooks/` для работы AI-агента. Все команды (`npm run collect`, `npm run score`, `npm run dev`, `npm run validate` и т.д.) запускаются прямо из папки `my-job-search`. При обновлении движка синхронизируйте инструкции агента командой `npm run sync`.
