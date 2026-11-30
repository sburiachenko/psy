# Справжність — сайт трансформаційної гри

Односторінковий лендинг на [Astro](https://astro.build): статичний HTML, один canvas-скрипт для «космосу» (мапа → переліт у розділ → зірки-заголовки).

## Команди

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # перевірка типів + збірка в dist/
npm run preview   # перегляд зібраної версії
```

## Структура

```
src/
  data/
    sections.ts     # перелік розділів: id, підпис, колір фону, кількість променів зірки
    content.ts      # афіша, історії, автори, ціни, FAQ, кодекс, галерея  ← редагувати тут
    tools.ts        # плитки «Інструменти»
  components/
    Section.astro   # обгортка розділу (заголовок-зірка + колонка нотаток)
    NoteBox.astro, SampleNote.astro
    Hero.astro      # інтро з мапою
    Chrome.astro    # фонові шари, бічна навігація
    sections/*.astro  # 12 розділів, по одному файлу
  scripts/
    cosmos.js       # уся анімація (перенесено з прототипу без змін логіки)
    lead-form.ts    # валідація і відправка форми заявки
  styles/global.css
  pages/index.astro # збирає сторінку
prototype/          # вихідний прототип — еталон для порівняння
```

## Типові зміни

- **Оновити афішу / ціни / історії** — `src/data/content.ts`. Коли дані стануть реальними, поставте `isSample: false`, і позначка «Приклад» зникне.
- **Додати фото в галерею** — покладіть файл у `public/photos/` і вкажіть `src: '/photos/назва.jpg'` у `gallery`.
- **Додати розділ** — запис у `SECTIONS` (`sections.ts`), новий компонент у `sections/`, підключення в `index.astro` у тому ж порядку. Якщо розділів стане більше 12, додайте точку в `LAYOUT` у `cosmos.js`.

## Форма заявки

Скопіюйте `.env.example` → `.env` і вкажіть `PUBLIC_LEAD_ENDPOINT` — URL, що приймає POST JSON
`{ name, contact, format, request }` (Formspree, вебхук Make/Zapier або власна функція з Telegram-ботом).
Без нього форма лише пише заявку в консоль браузера.

## Деплой

`npm run build` → тека `dist/` — це звичайна статика: Cloudflare Pages, Netlify, Vercel, GitHub Pages.
Перед публікацією вкажіть домен у `site` в `astro.config.mjs`.
