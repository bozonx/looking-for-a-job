import path from 'node:path';

const engineRoot = path.resolve(import.meta.dirname, '..');
const userRoot = process.env.JOB_ROOT || process.cwd();

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  srcDir: '.',
  ssr: false,
  devtools: { enabled: false },
  css: ['~/assets/main.css'],
  app: { head: { title: 'Вакансии', htmlAttrs: { lang: 'ru' } } },
  nitro: {
    replace: {
      'process.env.JOB_ROOT': JSON.stringify(userRoot),
      'process.env.JOB_ENGINE_ROOT': JSON.stringify(engineRoot),
    },
  },
  vite: { server: { fs: { allow: [engineRoot, userRoot] } } },
});
