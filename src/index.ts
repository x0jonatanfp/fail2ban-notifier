import { fileURLToPath } from "node:url";
import { existsSync, realpathSync } from "node:fs";
import type { AppConfig } from "./infrastructure/config/env.ts";
import { ConfigError, loadConfig } from "./infrastructure/config/env.ts";
import { createLogger } from "./infrastructure/logging/logger.ts";
import { TailLogSource } from "./infrastructure/fail2ban/tail-log-source.ts";
import { DirectNotifier } from "./infrastructure/telegram/direct/direct-notifier.ts";
import { PollerUpdateSource } from "./infrastructure/telegram/direct/poller-update-source.ts";
import { ConnectorNotifier } from "./infrastructure/telegram/connector/connector-notifier.ts";
import { WebhookUpdateSource } from "./infrastructure/telegram/connector/webhook-update-source.ts";
import { getTelegramMessages } from "./infrastructure/telegram/message-format.ts";
import { DiscordNotifier } from "./infrastructure/discord/discord-notifier.ts";
import { DiscordWebhookUpdateSource } from "./infrastructure/discord/webhook-update-source.ts";
import { getDiscordMessages } from "./infrastructure/discord/message-format.ts";
import { FileCounterStore } from "./infrastructure/persistence/file-counter-store.ts";
import { PostgresCounterStore } from "./infrastructure/persistence/postgres-counter-store.ts";
import type { MessageTemplates } from "./domain/services/message-templates.ts";
import type { CounterStorePort } from "./domain/ports/counter-store.ts";
import type { NotifierPort } from "./domain/ports/notifier.ts";
import type { UpdateSourcePort } from "./domain/ports/update-source.ts";
import { NotifyFail2banEventsUseCase } from "./application/notify-fail2ban-events.ts";
import { ShowCounterUseCase } from "./application/show-counter.ts";
import { ResetCounterUseCase } from "./application/reset-counter.ts";
import { HandleCommandUseCase } from "./application/handle-command.ts";
import { DailyResetScheduler } from "./application/daily-reset.ts";
import { errText } from "./application/error-text.ts";

export const CONNECTOR_COMMANDS = [
  "/f2b",
  "/chat_id",
  "show_counter",
  "not_touch",
] as const;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export interface Runtime {
  start(): Promise<void>;
  stop(): Promise<void>;
}

function createMessages(config: AppConfig): MessageTemplates {
  return config.platform === "discord"
    ? getDiscordMessages(config.messageLang)
    : getTelegramMessages(config.messageLang);
}

function createNotifier(config: AppConfig): NotifierPort {
  if (config.platform === "discord") {
    return new DiscordNotifier({
      connectorUrl: config.discord.connectorUrl,
      channel: config.discord.channel,
      buttons: config.discord.receive,
    });
  }

  const telegram = config.telegram;
  if (telegram.transport === "connector") {
    return new ConnectorNotifier({
      connectorUrl: telegram.connectorUrl,
      chatId: telegram.chatId,
      parseMode: telegram.parseMode,
    });
  }
  return new DirectNotifier({
    token: telegram.botToken ?? "",
    apiBaseUrl: telegram.apiBaseUrl,
    chatId: telegram.chatId,
    parseMode: telegram.parseMode,
    ...(telegram.threadId !== undefined ? { threadId: telegram.threadId } : {}),
  });
}

function createCounterStore(
  config: AppConfig,
  logger: ReturnType<typeof createLogger>,
): { store: CounterStorePort; close: () => Promise<void> } {
  if (config.counterBackend === "postgres") {
    const store = new PostgresCounterStore(config.database, logger);
    return { store, close: () => store.close() };
  }
  const store = new FileCounterStore(config.counterFile, logger);
  return { store, close: async () => undefined };
}

function createUpdateSource(
  config: AppConfig,
  logger: ReturnType<typeof createLogger>,
): UpdateSourcePort {
  if (config.platform === "discord") {
    return new DiscordWebhookUpdateSource({
      host: config.webhookHost,
      port: config.webhookPort,
      receive: config.discord.receive,
      logger,
    });
  }

  const telegram = config.telegram;
  if (telegram.transport === "connector") {
    return new WebhookUpdateSource({
      host: config.webhookHost,
      port: config.webhookPort,
      connectorUrl: telegram.connectorUrl,
      commands: [...CONNECTOR_COMMANDS],
      reregisterMs: telegram.connectorReregisterMs,
      logger,
    });
  }
  return new PollerUpdateSource({
    token: telegram.botToken ?? "",
    apiBaseUrl: telegram.apiBaseUrl,
    pollTimeoutSec: telegram.pollTimeoutSec,
    logger,
  });
}

export function createRuntime(config: AppConfig): Runtime {
  const logger = createLogger({
    level: config.logLevel,
    ...(config.logFile !== undefined ? { file: config.logFile } : {}),
  });
  const messages = createMessages(config);
  const notifier = createNotifier(config);
  const { store, close } = createCounterStore(config, logger);
  const eventSource = new TailLogSource({
    filePath: config.fail2banLogPath,
    pollIntervalMs: config.pollIntervalMs,
    logger,
  });
  const updateSource = createUpdateSource(config, logger);

  const notifyEvents = new NotifyFail2banEventsUseCase({
    notifier,
    counterStore: store,
    messages,
    logger,
    repeatOffenderJails: new Set(config.repeatOffenderJails),
    ignoreJails: new Set(config.ignoreJails),
    ignoreIps: new Set(config.ignoreIps),
    suppressShutdownFlush: config.suppressShutdownFlush,
    now: () => new Date(),
    notifyMode: config.notifyMode,
    batchWindowSec: config.batchWindowSec,
    batchShowIps: config.batchShowIps,
    batchMaxEvents: config.batchMaxEvents,
    instantJails: new Set(config.instantJails),
    notifyUnbans: config.notifyUnbans,
  });
  const showCounter = new ShowCounterUseCase({
    notifier,
    counterStore: store,
    messages,
    logger,
    delay,
  });
  const resetCounter = new ResetCounterUseCase({
    notifier,
    counterStore: store,
    messages,
    logger,
    now: () => new Date(),
  });
  const handleCommand = new HandleCommandUseCase({
    notifier,
    messages,
    logger,
    showCounter,
    resetCounter,
    delay,
  });
  const dailyReset = new DailyResetScheduler({
    resetCounter,
    logger,
    now: () => new Date(),
    beforeReset: () => notifyEvents.flush(),
  });

  let started = false;

  return {
    async start(): Promise<void> {
      if (started) return;
      started = true;
      logger.info("Arrancando fail2ban-notifier.", {
        platform: config.platform,
        counterBackend: config.counterBackend,
        messageLang: config.messageLang,
        fail2banLogPath: config.fail2banLogPath,
        notifyMode: config.notifyMode,
      });
      notifyEvents.start();
      await eventSource.start((event) => notifyEvents.handle(event));
      await updateSource.start((update) => handleCommand.handle(update));
      dailyReset.start();
    },
    async stop(): Promise<void> {
      if (!started) return;
      started = false;
      logger.info("Parando…");
      dailyReset.stop();
      await updateSource.stop();
      await eventSource.stop();
      await notifyEvents.flush();
      notifyEvents.stop();
      await close();
      logger.info("Detenido correctamente.");
    },
  };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  if (existsSync(".env")) {
    process.loadEnvFile();
  }

  let config: AppConfig;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }

  const runtime = createRuntime(config);

  let stopping = false;
  const shutdown = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    process.stdout.write(`Recibida señal ${signal}; parando.\n`);
    void runtime
      .stop()
      .catch(() => undefined)
      .finally(() => process.exit(0));
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    process.stderr.write(`unhandledRejection: ${String(reason)}\n`);
  });

  await runtime.start();
}

if (isMainModule()) {
  void main().catch((error: unknown) => {
    process.stderr.write(`Fallo al arrancar: ${errText(error)}\n`);
    process.exit(1);
  });
}
