# MacGram

<div align="center">
  <a href="https://github.com/JunDevX/MacGram">
    <img src="./assets/cs2-repo-card.svg" alt="MacGram CS2 Telemetry Card" width="720" />
  </a>
</div>

Telegram-клиент для рабочего стола в эстетике macOS. Ядро на Rust (MTProto через grammers), интерфейс на React внутри Tauri.

![build](https://img.shields.io/badge/build-NIGHTLY_0.0.6-0a84ff)
![rust](https://img.shields.io/badge/rust-1.85%2B-b7410e)
![tauri](https://img.shields.io/badge/tauri-2.x-24c8db)
![license](https://img.shields.io/badge/license-MIT-28c840)

![CI](https://github.com/JunDevX/MacGram/actions/workflows/build.yml/badge.svg)

---

## О проекте

MacGram — десктопный клиент Telegram, который повторяет ощущение macOS-клиентов: узкая панель чатов, стеклянные поверхности, компактная типографика, пружинные анимации и круглые кнопки.

Вся работа с Telegram идёт в Rust: авторизация по номеру и 2FA, список диалогов, история, отправка сообщений, медиа, премиум-статусы, прокси. Webview отвечает только за отрисовку.

Текущая версия: **build: NIGHTLY 0.0.7**. Подпись видна в шапке окна, на экране входа и в настройках.

## Возможности

- **Плавные анимации** — появление сообщений, выдвижение настроек, плашка обновлений, hover-состояния. Учитывается `prefers-reduced-motion`.
- **Маленький шрифт** — база 13 px, системный SF Pro / Segoe UI, плотные заголовки.
- **Много закруглений** — пузыри 18 px, карточки 16–26 px, капсульные кнопки и круглые иконки.
- **Авторизация** — номер телефона, код подтверждения, облачный пароль (2FA). Сессия SQLite сохраняется между запусками.
- **Чаты** — диалоги с аватарами, закреплениями, непрочитанными и поиском; отметка прочтения при открытии.
- **Сообщения** — отправка по Enter, Shift+Enter для переноса строки, автоувеличение поля ввода.
- **Медиа** — фотографии и WebP-стикеры в ленте, документы и видео открываются системным приложением. Файлы кэшируются в папке данных приложения.
- **Telegram Premium** — статус показывается в списке чатов, шапке диалога и настройках; премиум-аккаунты получают отдельный бейдж.
- **Прокси SOCKS5 и MTProxy** — SOCKS5-сервер или локальный MTProxy-мост (host, port, ключ); настраивается до входа в аккаунт.
- **Темы** — светлая, тёмная, системная; импорт тем Telegram (`.attheme`, текстовые палитры `.tdesktop-theme`, `tg://theme/…`, base64).
- **Обновления** — проверка релизов GitHub, плашка над списком чатов, скачивание установщика с прогрессом и откат на страницу релиза.
- **GitHub в настройках** — кнопка открывает [репозиторий проекта](https://github.com/JunDevX/MacGram).

## Установка

Готовые сборки публикуются в [Releases](https://github.com/JunDevX/MacGram/releases):

- **Windows** — установщик NSIS `MacGram_<version>_x64-setup.exe`;
- **macOS** — `MacGram_<version>_<arch>.dmg`;
- **Linux** — `MacGram_<version>_amd64.AppImage`.

Сборки не подписаны:

- Windows: SmartScreen → «Подробнее» → «Выполнить в любом случае».
- macOS: перетащите приложение в «Программы» и разрешите запуск в «Системных настройках → Конфиденциальность и безопасность», либо выполните `xattr -dr com.apple.quarantine /Applications/MacGram.app`.

## Разработка

Нужны Node.js 20+, Rust 1.85+ и системные зависимости Tauri 2. Минимальная версия macOS для сборки — 13.0.

```bash
npm install
npm run tauri:dev     # запуск приложения с горячей перезагрузкой интерфейса
npm run typecheck     # проверка TypeScript
npm run build         # сборка фронтенда в dist/
npm run tauri:build   # локальная сборка приложения и бандлов
```

Системные зависимости:

- **Windows** — WebView2 (обычно уже установлен) и Build Tools для MSVC;
- **macOS** — Xcode Command Line Tools;
- **Linux** — `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`.

## Сборка без локального ПК

Workflow `.github/workflows/build.yml` собирает всё на GitHub Actions: `windows-latest`, `macos-latest`, `ubuntu-22.04`.

Шаги:

1. Node.js 20 и Rust stable;
2. кэш Cargo (`Swatinem/rust-cache`);
3. `npm install` и `npm run typecheck`;
4. `npx tauri build --bundles … --ci` (NSIS / dmg / AppImage);
5. артефакты в раздел Actions;
6. на тег `v*` файлы прикрепляются к GitHub Release.

Релиз:

```bash
git tag v0.0.7
git push origin v0.0.7
```

## Механизм обновлений

Клиент запрашивает `releases` GitHub API, сравнивает последний тег с `CARGO_PKG_VERSION` и показывает плашку над чатами:

> **Обновление клиент!**
> Проект был обновлён до новой версии **v0.0.3**

Кнопка «Обновить»:

1. выбирает ассет под платформу (`.exe`, `.dmg`, `.AppImage`);
2. скачивает его во временную папку, отправляя прогресс в интерфейс;
3. открывает установщик через системный обработчик;
4. если ассет не найден или запуск не удался — открывает страницу релиза.

## Архитектура

```
src/                     React + TypeScript
  components/            TitleBar, Sidebar, ChatPane, Login, Settings, UpdateBanner
  api.ts                 invoke-обёртки Tauri и работа с событиями
  theme.ts               темы Telegram, системный режим, CSS-токены
  styles.css             дизайн-система и анимации
src-tauri/               Rust
  src/main.rs            запуск Tauri, окно, настройки, команды
  src/telegram.rs        grammers: авторизация, диалоги, сообщения, медиа, прокси
  src/updater.rs         GitHub Releases, загрузка установщика, прогресс
  src/settings.rs        settings.json и папки данных
  src/models.rs          сериализуемые модели
  tauri.conf.json        окно без рамки, asset-протокол, бандлы
.github/workflows/       сборка под Windows, macOS и Linux
```

Стек: Rust, Tauri 2, grammers 0.12 (чистый Rust MTProto), tokio, reqwest, React 18, Vite 6, TypeScript 5.

## Безопасность

- Фронтенд общается с Rust только через типизированные `invoke`-команды; Node.js и произвольный доступ к файловой системе из webview отсутствуют.
- Сессия хранится в SQLite в папке данных приложения.
- Ссылки открываются только по схемам `https://` и `tg://`.
- Медиа отдаётся через asset-протокол Tauri с ограниченной областью `$APPDATA/**`; имена файлов санитизируются.
- Загруженные вложения открываются системным приложением и не исполняются внутри клиента.

## Ограничения NIGHTLY 0.0.7

- MTProxy работает через локальный мост и зависит от стабильности самого прокси;
- нет воспроизведения видео и голосовых в ленте — они открываются во внешнем плеере;
- анимированные TGS-стикеры и премиум-эмодзи не рендерятся;
- нет ответов, пересылки, реакций и редактирования;
- история — последние 40 сообщений без бесконечной прокрутки;
- нет уведомлений и иконки в трее;
- сборки macOS/Windows не подписаны.

## Roadmap

- [x] бесконечная прокрутка истории и поиск;
- [ ] отправка файлов и drag & drop;
- [x] ответы, пересылка, реакции;
- [ ] встроенный плеер для видео и голосовых;
- [ ] Lottie-рендер TGS;
- [x] уведомления и трей;
- [ ] подпись сборок.

## API ID

В сборку уже встроены `api_id`/`api_hash` приложения MacGram (создано на [my.telegram.org](https://my.telegram.org)), поэтому вход работает сразу. Свои значения можно указать в «Дополнительных параметрах» на экране входа — они сохраняются в `settings.json`.

## Лицензия

GPL 3.0 — см. [LICENSE](LICENSE).

# Проект не связан с Telegram Messenger LLP. «Telegram» — товарный знак своего правообладателя.
