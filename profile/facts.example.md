# Банк фактов

<!-- Источник всех резюме (playbooks/tailor.md, playbooks/resume-update.md).
     Структура: верхний уровень — компании (от последней к первой, чтобы сохранять правдоподобие и хронологию),
     внутри последних двух мест — тематические блоки (Фронтенд / Бэкенд / Команда / AI / Автоматизация).
     Самые актуальные для рынка требования держи в последних двух местах работы.
     Пункт: «- ✔|~ [ключи из config/responsibilities.yaml] текст».
     Плейсхолдеры стека {FE} {STATE} {META} {BE} — подставляются по config/resume-tracks.yaml.
     ✔ — факт пользователя, ~ — черновик агента. Цифры — абсолютные и канонические. -->

## Навыки
- Основные (коммерческие): Vue.js, Nuxt, Pinia, React, Next.js, TypeScript, Node.js, NestJS, PostgreSQL, Docker, AWS
- Учил, второстепенный опыт: Python, Kubernetes
- Само собой разумеющееся: Git, REST, unit testing, Agile

## Acme Inc — Jan 2024 — Present
Enterprise / B2B SaaS. Реальный стек: Vue, Pinia, NestJS, TypeScript, PostgreSQL, LangGraph

Фронтенд / продукт:
- ✔ [migrate legacy systems; improve web performance] Мигрировал админ-панель на {FE} + {STATE} + Vite, сократив сборку с 90 s до 25 s и загрузку с 4.1 s до 1.3 s.
- ~ [build reusable ui components; build design system] Собрал библиотеку из 50+ {FE}-компонентов со Storybook и design tokens для 3 приложений.
- ~ [write automated tests] Покрыл критические сценарии 600+ unit и 120 Playwright E2E тестами.

Бэкенд / платформа:
- ~ [build backend apis; design data models] Спроектировал 30+ REST-эндпоинтов на {BE} + PostgreSQL с OpenAPI и Zod-валидацией.
- ~ [optimize database queries] Оптимизировал отчётные SQL-запросы (индексы, EXPLAIN ANALYZE), сократив p95 с 2.4 s до 320 ms.

Команда и лидерство:
- ~ [review code; mentor engineers] Проводил код-ревью (10–15 PR в неделю) и менторил 2 разработчиков в продуктовой команде.

AI:
- ✔ [build ai agents; build rag pipelines] Собрал AI-агента с RAG (pgvector) и tool calling на LangGraph и Vercel AI SDK.
- ~ [implement llm evaluation] Настроил eval-набор из 150 пар Q&A и guardrails перед релизами.

Автоматизация:
- ✔ [automate business processes; integrate third-party apis] Автоматизировал внутренние процессы в n8n (30+ воркфлоу), сэкономив ~80 часов в месяц.

## Beta Labs — May 2021 — Jan 2024
Media SaaS. Реальный стек: Vue, Nuxt, Node.js, NestJS, PostgreSQL, Redis

Фронтенд / продукт:
- ~ [improve web performance] Перевёл публичные страницы на SSR с {META}: LCP снизился с 3.5 s до 1.4 s.
- ✔ [build ui features] Сделал аналитический дашборд для 20k+ аккаунтов.

Бэкенд / архитектура / интеграции:
- ✔ [scale distributed systems; build backend services] Разбил монолит на микросервисы ({BE}), повысив надёжность на 40%.
- ~ [integrate third-party apis; build background jobs and queues] Интегрировал внешние API с очередью BullMQ на 15k+ задач в день.

Команда / процессы:
- ~ [review code; mentor engineers] Проводил код-ревью и онбордил новых инженеров команды.

## Образование
- en: 2010–2014 — Example University, Computer Science
- ru: 2010–2014 — Пример университет, информатика
- es: 2010–2014 — Universidad Ejemplo, Informática
