# AGENTS.md — точка входа для любого агента

Система полуавтоматического поиска работы. Дизайн: `dev_docs/design.md`.
Все скрипты — TypeScript, запускаются через `npm run …` (Node ≥ 23.6 исполняет `.ts` нативно).
В отдельном проекте данных документация, плейбуки и код движка (`dev_docs/`, `docs/`, `playbooks/`, `scripts/`, `app/`) лежат в `node_modules/looking-for-a-job/`.
Файлы `config/*`: если файла нет в локальной папке `config/`, читай дефолт из `node_modules/looking-for-a-job/config/`; словари (`skills.yaml`, `responsibilities.yaml`, `domains.yaml`, `product-types.yaml`, `soft-requirements.yaml`) и `tech-dates.yaml` дополняют базу ядра поверх.

## Маршрутизация команд

| Фраза пользователя | Что делать |
|---|---|
| «собери», «собери вакансии» | `playbooks/collect.md` |
| «запусти скоринг», «скоринг» | `playbooks/scoring.md` §«Скоринг следующего батча» |
| «открой UI», «покажи вакансии» | `npm run dev` → http://localhost:3000 (этап 2, `app/`) |
| «проанализируй журнал», «что улучшить в поиске» | `playbooks/analyze.md` (система: предфильтр, источники, скоринг; по резюме — только сводка) |
| «проверь проблемные», «разбери ⚑» | `playbooks/flagged.md` (вакансии с `flagged: true`: разбор → отчёт с предложениями → применение одобренного) |
| «калибровка скоринга», «дай выборку на проверку» | `npm run calibrate` → список пользователю (`playbooks/flagged.md` §0) |
| «что отсеял предфильтр», «проверь предфильтр» | `npm run prefilter-review` → предложения правок `config/prefilter.yaml` (не применять без согласия) |
| «проверь, живы ли вакансии» | `npm run check-alive` (по real_url, пишет `possibly_closed`) |
| «найди прямые ссылки» | `npm run resolve-urls` (real_url и контакты со страниц агрегаторов) |
| «найди каналы отклика», «куда откликаться» | `npm run channels` (без сети: `apply_channels` из ссылок и текста, `--force` — переизвлечь) |
| «сделай резюме <трек> [на <язык>]», «переведи резюме», «адаптируй резюме под <id>» | `playbooks/tailor.md` (`npm run render-resume`) |
| «обнови заготовки резюме», «что улучшить в резюме» | `playbooks/resume-update.md` (факты + рынок + конверсия откликов → `profile/resumes/*.md`) |
| «проверь резюме» | `npm run resume-check -- --tracks` или `--file <md>` |
| «подготовь отклики», «откликнись» (выбранным по умолчанию), «откликнись на всё», «откликнись по скорингу», «повтори отклики», «продолжи отклики» | `playbooks/apply.md` (агент заполняет форму, Submit нажимает пользователь) |
| «отправил», «пропусти», «закрыта», «не подходит», «готово» (во время откликов) | `playbooks/apply.md`, шаги 5–6 и «Проблемы» |
| «запусти браузер» | `npm run browser:start` (Chromium с профилем отклика, CDP :9222) |
| «где откликаться», «какие нужны аккаунты» | `npm run apply-targets` |

## Общие правила

- **Язык проекта — русский**: документация, комментарии, коммиты, отчёты агента.
- Генерируемые данные тоже на русском: `summary`, `score_reasoning`, `attention_details`, заметки, `data/insights.md`, логи.
  Исключение — то, что уходит работодателю (резюме, письмо, ответы в формах): на языке вакансии.
- Файлы — источник истины. Вакансии: `data/vacancies/**/*.md` (YAML front matter + текст).
- Не выдумывай. Не уверен — оставь `null` и опиши сомнение в `score_reasoning` / `attention_details`.
  Исключение — резюме и ответы в формах: там своя граница (`playbooks/tailor.md` §«Граница»: близкое к фактам додумывать, новое — спрашивать в `profile/questions.md`).
- `scores.overall` считает только `npm run score`, не агент.
- После любых правок вакансий — `npm run validate`.
- Код скриптов — только TypeScript; после изменений — `npm run typecheck` и `npm test`.
- `data/` и `profile/` — личное, в git не коммитить.
- Заявки агент не отправляет: Submit нажимает пользователь (`dev_docs/apply-plan.md`).
- `status` — решение: `null` (нет решения), `selected` (на отклик), `applied` (агент или сам пользователь — `applied_via: agent|manual`), `needs_attention`/`apply_failed` (агент). У `applied` — `outcome` (`no_reply|rejected|screen|interview|offer`, ставит пользователь в UI): по нему `insights` считает, работает ли резюме. Неотскоренная = `scores: null`.
- Новизна — `collected_run` == `data/state/last-collect.json`. ★ — личная пометка, в скоринге и анализе не учитывается.
- Чистка (`cleanup`; автоматически после `collect` при `CLEANUP_ON_COLLECT`): удаляет только неотмеченные — `status: null`, без ★/⚑ и без заметки пользователя (строки `[агент …]` не в счёт) — старше `CLEANUP_DEFAULT_DAYS`. Всё отмеченное хранится бессрочно. Закрытые (`possibly_closed`) только помечаются и удаляются по тому же правилу.
- Жизненный цикл вакансии — `dev_docs/design.md`.
- UI (`app/`) пишет в front matter только `status` (`null`/`selected`, ручной отклик `applied` + `applied_at`/`applied_via: manual`), `starred`, `flagged`, `notes`, `outcome`/`outcome_at` (только у `applied`); статусы агента UI не меняет (`scripts/lib/uipatch.ts`); остальные поля — агент и скрипты. Устройство UI — `docs/running.md`.
