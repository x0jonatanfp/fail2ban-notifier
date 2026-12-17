# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [3.3.0](https://github.com/x0jonatanfp/fail2ban-notifier/compare/v3.2.0...v3.3.0) (2026-12-17)

### Features

* **discord:** publica todos los avisos como tarjetas con color ([c6facc8](https://github.com/x0jonatanfp/fail2ban-notifier/commit/c6facc871375ea8e117116d2ce91539a480fcf21))

## [3.2.0](https://github.com/x0jonatanfp/fail2ban-notifier/compare/v3.1.1...v3.2.0) (2026-12-17)

### Features

* **discord:** publica el menú de /f2b como tarjeta ([6548265](https://github.com/x0jonatanfp/fail2ban-notifier/commit/65482653e11ec8dbbff810992ad89abf2e4e1551))

## [3.1.1](https://github.com/x0jonatanfp/fail2ban-notifier/compare/v3.1.0...v3.1.1) (2026-12-17)

### Bug Fixes

* **discord:** compacta el contador en una línea por dato ([50c1605](https://github.com/x0jonatanfp/fail2ban-notifier/commit/50c1605e9b9b199cb75667cf9f11bbb876533e6d))

## [3.1.0](https://github.com/x0jonatanfp/fail2ban-notifier/compare/v3.0.0...v3.1.0) (2026-12-16)

### Features

* **discord:** publica el contador y el resumen por lotes como tarjetas ([f48b55e](https://github.com/x0jonatanfp/fail2ban-notifier/commit/f48b55e450661fbfde80062621c7ed6a18f91eab))

## [3.0.0](https://github.com/x0jonatanfp/fail2ban-notifier/compare/v2.1.0...v3.0.0) (2026-12-04)

### ⚠ BREAKING CHANGES

* el paquete y el repositorio se llaman fail2ban-notifier; quien lo clone o lo instale por el nombre viejo tiene que usar el nuevo (GitHub redirige el repo antiguo), y la unidad de ejemplo y su fichero de entorno pasan a /opt/fail2ban-notifier y /etc/fail2ban-notifier.env

### Features

* pasa a llamarse fail2ban-notifier ([ae0ebbe](https://github.com/x0jonatanfp/fail2ban-notifier/commit/ae0ebbe57bdbffc5d6ca1fb9f63883b41a1e66c9))

## [2.1.0](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/compare/v2.0.0...v2.1.0) (2026-12-04)

### Features

* Discord como plataforma, junto a Telegram ([09f804b](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/09f804b5e1a65d493864dde5e9758ca7d1b159ae))

## [2.0.0](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/compare/v1.2.1...v2.0.0) (2026-11-21)

### ⚠ BREAKING CHANGES

* **counter:** el contador de reincidentes guardado en fichero (clave permanent) no se migra y empieza de cero; con Postgres no cambia nada.
* **config:** F2B_PERMANENT_JAILS ya no se lee; usa F2B_REPEAT_OFFENDER_JAILS.

* **counter:** renombra el contador permanent a repeatOffenders ([089e2bf](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/089e2bfa2200e8dc36dc1c89e87dbb2a8ef63f8b))

### Features

* **config:** elimina F2B_PERMANENT_JAILS ([a4c23f2](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/a4c23f21118f904d6e3292186f72c80c8b5f9ade))

## [1.2.1](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/compare/v1.2.0...v1.2.1) (2026-11-21)

### Bug Fixes

* **config:** añade F2B_REPEAT_OFFENDER_JAILS con F2B_PERMANENT_JAILS como alias ([7273028](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/727302867948bc8479b6e4aff2a64e01e3abe5b8))
* **notifier:** aviso de reincidente en lugar de "bloqueada permanentemente" ([952aa4f](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/952aa4fecae446557683442d2a8e4a6bc5a1c128))

## 1.2.0 (2026-11-14)

### Features

* **batch:** añade el modo batch con resumen periódico en una línea ([c6c91b2](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/c6c91b22883f5e395720ae69a4685b3408a2153e))
* **commands:** autoborra también la respuesta de /chat_id ([02da5ab](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/02da5ab31e4b37b60a55305cc1250b58b5277dcf))
* importa el notificador de fail2ban migrado a TypeScript ([e514899](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/e5148999ec47cd9526f49b135e5e8e97f16bd037))

### Bug Fixes

* **batch:** cabecera Última hora y rango siempre veraz ([44f6dde](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/44f6dde9b4609e2b25197fead4add5a938cf3cc1))
* **batch:** evita perder eventos y ordena el resumen con el reinicio diario ([c6e4081](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/c6e4081dd61b15bb100ab790f42b70df56a24199))
* **batch:** la cabecera es siempre Última hora, sin horas ([c68ef0b](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/c68ef0bedca076c0e6730472298b8f0e40a553c7))
* **batch:** la cabecera nunca muestra horas ([7aca3da](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/7aca3dae3859af496bc571f3d55c204e245f0f5b))
* **gateway:** no registra /start ni /help en el gateway ([00c5495](https://github.com/x0jonatanfp/fail2ban-telegram-notifier/commit/00c5495952c8370873c29d0cabe798eed3975baa))

## [1.0.0] - 2026-10-10

### Added

- First public release: a fail2ban → Telegram notifier with real-time log
  tailing (rotation detected by size **and** by inode).
- Ban, permanent-ban and unban alerts. Jails listed in `F2B_PERMANENT_JAILS`
  (default `recidive`) get a distinct message and feed the reoffender counter.
- Suppression of the fake `Unban` flood fail2ban emits on shutdown/restart
  (`F2B_SUPPRESS_SHUTDOWN_FLUSH`, on by default).
- Ban counter (daily / reoffenders / total / last action) with an automatic
  reset at local midnight and a manual reset button.
- Commands: `/f2b` (settings), `/chat_id` (find your ids), `/start`, `/help`.
- Two selectable transports via `TRANSPORT`:
  - `direct` — Telegram Bot API (`getUpdates` long-polling).
  - `gateway` — a local `tg-gateway` over loopback (registers commands, receives
    forwarded updates on a local HTTP server).
- Counter storage: JSON file by default (no database), optional PostgreSQL
  (`COUNTER_BACKEND=postgres`, requires the optional `pg` package).
- Message i18n: Spanish (default) and English (`MESSAGE_LANG`).
- Dependency-free structured logging to stdout/stderr (systemd/journald
  friendly), with an optional `LOG_FILE` append.
- Fail-fast environment validation with an aggregated, readable error list.
- Graceful shutdown on `SIGTERM`/`SIGINT`.
- Hexagonal architecture (`domain` / `application` / `infrastructure` + a
  composition root), with a test suite covering unit, adapter integration and an
  end-to-end path — never contacting Telegram.
- A generic systemd unit template (`deploy/f2b.service.example`).

[Unreleased]: https://github.com/x0jonatanfp/fail2ban-telegram-notifier/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/x0jonatanfp/fail2ban-telegram-notifier/releases/tag/v1.0.0
