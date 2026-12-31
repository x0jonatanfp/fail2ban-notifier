# AGENTS.md · f2b

Guide for coding agents. What it is, how it is installed and how it is configured is in `README.md` (and `README.es.md`); the contribution guide is in `CONTRIBUTING.md`.

## What it is

TypeScript service on Node.js that follows the fail2ban log and sends bans, repeat-offender bans and unbans to Telegram or Discord. It keeps a counter (daily, repeat offenders and total) that resets at local midnight. The platform is chosen with `PLATFORM=telegram|discord`; Telegram has two transports, direct Bot API (`TRANSPORT=direct`) and a local telegram-connector (`TRANSPORT=connector`), and Discord goes through a local Discord connector. **It has no runtime dependencies**: only Node and, for building, esbuild in development.

## Architecture

Hexagonal. `src/index.ts` is the only composition root: it knows `domain`, `application` and `infrastructure` at the same time. It exports `createRuntime` to mount it in tests and only starts when run as the main program.

- `src/domain/`: entities (`fail2ban-event`, `counter-state`, `incoming-update`, `message` — neutral keyboard and send options), ports (`event-source`, `notifier`, `update-source`, `counter-store`, `logger`) and pure services (`parse-fail2ban-line.ts`, `batch-buffer.ts`, `batch-window.ts`, `batch-summary.ts`, `counter-rules.ts`, `message-templates.ts`, `shutdown-suppressor.ts`, `format-time.ts`).
- `src/application/`: use cases. `notify-fail2ban-events.ts` (instant or batched), `handle-command.ts`, `show-counter.ts`, `reset-counter.ts`, `daily-reset.ts`, `error-text.ts`.
- `src/infrastructure/`:
  - `fail2ban/tail-log-source.ts`: follows the log; detects rotation by size and inode.
  - `telegram/direct/`: `direct-notifier.ts` and `poller-update-source.ts` (long-polling).
  - `telegram/connector/`: `connector-notifier.ts` and `webhook-update-source.ts` (receives what the connector forwards).
  - `telegram/normalize-update.ts`: normalizes updates from both transports.
  - `telegram/message-format.ts` and `telegram/inline-keyboard.ts`: Telegram templates (HTML, `es`/`en`) and translation of the neutral keyboard to `inline_keyboard`/`callback_data`.
  - `discord/`: `discord-notifier.ts` (connector `/api/send`, `/api/delete`, `/api/edit`, `/api/interaction-reply`), `webhook-update-source.ts` (`POST /discord-update`), `normalize-update.ts` and `message-format.ts` (Markdown, `||spoiler||`, `f2b:*` button ids).
  - `persistence/`: `file-counter-store.ts` (default) and `postgres-counter-store.ts` (optional, requires `pg`).
  - `config/env.ts`: `loadConfig()` validates everything at startup and throws `ConfigError` with the list of errors.
  - `logging/logger.ts`.

Flow: `TailLogSource` → `NotifyFail2banEventsUseCase` → `NotifierPort` (chosen platform/transport). Commands come in through `UpdateSourcePort` → `HandleCommandUseCase` → `NotifierPort`. The port carries no destination and no format: each adapter holds its own (chat and topic on Telegram, channel on Discord) and translates the neutral keyboard.

`HandleCommandUseCase` logs a warning when a button acknowledgement fails and still runs the counter action.

## Commands

| Command | Runs |
| --- | --- |
| `pnpm install` | Installs development dependencies. |
| `pnpm dev` | `node --watch` on `src/index.ts` (direct TypeScript, Node 22.18+). |
| `pnpm start` | Runs `src/index.ts` once, without building. |
| `pnpm build` | Self-contained bundle with esbuild in `dist/index.js`. |
| `pnpm serve` | `node dist/index.js`. |
| `pnpm typecheck` | `tsc --noEmit` (TypeScript 7.0.2; `typescript` provides the 6.0 API for `typescript-eslint`). |
| `pnpm lint` | `eslint .`. |
| `pnpm test` / `test:watch` / `test:coverage` | Vitest. |

Before accepting a change, according to `CONTRIBUTING.md`: `pnpm typecheck && pnpm lint && pnpm test`.

## How to test a change

- Tests in `tests/`, with Vitest. Config: `vitest.config.ts`, includes `tests/**/*.test.ts`; coverage is measured over `src/**/*.ts`.
- Organised by layer: `tests/domain/`, `tests/application/`, `tests/infrastructure/`, `tests/e2e/`. Helpers in `tests/test/helpers.ts` (`createTestLogger`, `jsonResponse`, `makeTempDir`).
- HTTP integration tests start a local fake server instead of touching the Bot API or the Discord connector. Keep that pattern.
- A single file: `pnpm vitest run tests/domain/parse-fail2ban-line.test.ts`. Filter: `pnpm vitest run -t "<text>"`.
- Every new behaviour or fixed bug comes with its test in the same change. Batch bugs have regression tests in `tests/application/notify-instant-regression.test.ts` and `batch-notify.test.ts`: read them before touching `batch-*`.

## Conventions

- Package manager: **pnpm** (`pnpm-lock.yaml`, `pnpm-workspace.yaml`).
- Imports with the `.ts` extension (`allowImportingTsExtensions`). Code in English and **no comments** (a decision or a gotcha goes in this file, in the README or in a test); the strings the user sees are in `telegram/message-format.ts` and `discord/message-format.ts`, each with `es` and `en` translations.
- Style: `eslint.config.js`.
- Commits with Conventional Commits (`feat`, `fix`, `docs`, `chore`...), in the style of the history.
- **Version:** every commit is a version and carries its own number in `package.json`. Something new, or a piece removed, raises the second number; anything else raises the third. The commit message does not mention the version. The first number only changes on request. `.versioning.json` declares the package and the maintainer's tool writes the number before each commit: never edit it by hand.
- Configuration: `.env` (not versioned) based on `.env.example`. No `dotenv`: the process loads `.env` with Node's native loader if it exists.

## Decisions and pitfalls

- **Platform selection.** `PLATFORM` defaults to `telegram`. `loadConfig()` returns a union discriminated by `platform`, so only the chosen platform's variables are validated (`PLATFORM=discord` ignores `TRANSPORT`, `TELEGRAM_BOT_TOKEN`...). `src/index.ts` picks templates, notifier and update source from it.
- **Neutral messages.** `MessageTemplates` (wired per platform) produce a `MessageKeyboard` of `{label, id}` buttons; `maxMessageLength` is 4096 on Telegram and 2000 on Discord, and the batch summary uses it to split. Ids are always strings (`messageId`, `userId`, `threadId`).
- **Discord routing.** Button ids are prefixed with `f2b:` (`f2b:show_counter`, `f2b:not_touch`, `f2b:noop:<n>`) so the connector can route `button:f2b` without colliding with other bots; `normalize-update.ts` strips the prefix and folds `noop:<n>` into `noop`, so `handle-command` compares only `show_counter`/`not_touch`. Routes to configure: `command:/f2b`, `command:/chat_id` and `button:f2b` to `http://WEBHOOK_HOST:WEBHOOK_PORT/discord-update`.
- **`DISCORD_RECEIVE=false`** starts no webhook and the Discord notifier omits `buttons`; there are no commands or buttons then. `DiscordNotifier.answerCallback` sends nothing for an empty text, because the connector already acknowledges the interaction.
- **Command registration in the connector.** `CONNECTOR_COMMANDS` in `src/index.ts` is a fixed list: `/f2b`, `/chat_id`, `show_counter` and `not_touch`. **Do not add `/start` or `/help`.** The connector registers by exact match and could take those commands away from another service. In `direct` they are handled, because the poller manages them.
- **False unbans when fail2ban stops.** fail2ban emits a flood of `Unban` events on shutdown. `F2B_SUPPRESS_SHUTDOWN_FLUSH` (true by default) suppresses them with `shutdown-suppressor.ts`.
- **Batch mode.** Windows are aligned to the local clock, and `BATCH_WINDOW_SEC` must divide 86400. `NOTIFY_INSTANT_JAILS` skips the batch and is **not** counted in the summary. `NOTIFY_UNBANS=list` only adds IPs with `BATCH_SHOW_IPS=true`.
- **Counter.** By default it is a JSON file in `./data/` (`COUNTER_FILE`), with no database. `COUNTER_BACKEND=postgres` requires the optional `pg` package; if the package is missing, there is no verification that startup detects it (I have not checked this).
- **Daily reset.** `daily-reset.ts` resets the counter at local midnight. The order of the summary with the daily reset has its own commits (`c6e4081`, `44f6dde`); read the history before touching it.
- **Log rotation.** `tail-log-source` detects rotation by size and by inode. If you change the reading, test both cases.
- **Configuration error = exit.** An invalid value exits with the list of errors; it does not start halfway.
- **Unit example.** `deploy/fail2ban-notifier.service.example` is a template (example user and paths). Adapt it in the deployment environment; do not copy it with the example values.

## Maintenance

- This file and the `README.md` are updated in the same change that makes them outdated.
- Only publishable content goes here: no local paths, machine ports, IPs, secret profiles or personal data.
