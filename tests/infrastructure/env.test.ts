import { describe, expect, it } from "vitest";
import type { AppConfig } from "../../src/infrastructure/config/env.ts";
import { ConfigError, loadConfig } from "../../src/infrastructure/config/env.ts";

type Env = Record<string, string | undefined>;

function telegram(env: Env): Extract<AppConfig, { platform: "telegram" }> {
  const config = loadConfig(env);
  if (config.platform !== "telegram") throw new Error("se esperaba PLATFORM=telegram");
  return config;
}

function discord(env: Env): Extract<AppConfig, { platform: "discord" }> {
  const config = loadConfig(env);
  if (config.platform !== "discord") throw new Error("se esperaba PLATFORM=discord");
  return config;
}

describe("loadConfig", () => {
  it("aplica los valores por defecto en modo direct", () => {
    const config = telegram({
      TRANSPORT: "direct",
      TELEGRAM_CHAT_ID: "-100123",
      TELEGRAM_BOT_TOKEN: "token",
    });
    expect(config.platform).toBe("telegram");
    expect(config.telegram.transport).toBe("direct");
    expect(config.telegram.chatId).toBe("-100123");
    expect(config.messageLang).toBe("es");
    expect(config.telegram.parseMode).toBe("HTML");
    expect(config.telegram.apiBaseUrl).toBe("https://api.telegram.org");
    expect(config.telegram.pollTimeoutSec).toBe(30);
    expect(config.telegram.connectorUrl).toBe("http://127.0.0.1:4000");
    expect(config.webhookPort).toBe(14120);
    expect(config.telegram.connectorReregisterMs).toBe(60000);
    expect(config.fail2banLogPath).toBe("/var/log/fail2ban.log");
    expect(config.repeatOffenderJails).toEqual(["recidive"]);
    expect(config.ignoreJails).toEqual([]);
    expect(config.suppressShutdownFlush).toBe(true);
    expect(config.pollIntervalMs).toBe(1000);
    expect(config.counterBackend).toBe("file");
    expect(config.counterFile).toBe("./data/f2b-counter.json");
    expect(config.logLevel).toBe("info");
    expect(config.telegram.threadId).toBeUndefined();
    expect(config.logFile).toBeUndefined();
  });

  it("sin PLATFORM usa telegram", () => {
    expect(telegram({ TRANSPORT: "connector", TELEGRAM_CHAT_ID: "1" }).platform).toBe(
      "telegram",
    );
  });

  it("PLATFORM inválido falla y lista la variable", () => {
    try {
      loadConfig({ PLATFORM: "signal", TELEGRAM_CHAT_ID: "1" });
      throw new Error("no debería llegar aquí");
    } catch (error) {
      expect((error as Error).message).toContain("PLATFORM debe ser uno de");
    }
  });

  it("direct sin token falla con error claro", () => {
    expect(() => loadConfig({ TRANSPORT: "direct", TELEGRAM_CHAT_ID: "1" })).toThrowError(
      ConfigError,
    );
    try {
      loadConfig({ TRANSPORT: "direct", TELEGRAM_CHAT_ID: "1" });
    } catch (error) {
      expect((error as Error).message).toContain("TELEGRAM_BOT_TOKEN es obligatorio");
    }
  });

  it("connector NO exige token", () => {
    const config = telegram({ TRANSPORT: "connector", TELEGRAM_CHAT_ID: "1" });
    expect(config.telegram.transport).toBe("connector");
    expect(config.telegram.botToken).toBeUndefined();
  });

  it("sin CHAT_ID falla", () => {
    expect(() => loadConfig({ TRANSPORT: "connector" })).toThrowError(/TELEGRAM_CHAT_ID/);
  });

  it("agrega varios errores en un único mensaje", () => {
    try {
      loadConfig({
        TRANSPORT: "manzana",
        MESSAGE_LANG: "fr",
        WEBHOOK_PORT: "99999",
        LOG_LEVEL: "verbose",
      });
      throw new Error("no debería llegar aquí");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain("TRANSPORT debe ser uno de");
      expect(message).toContain("MESSAGE_LANG debe ser uno de");
      expect(message).toContain("WEBHOOK_PORT debe ser <=");
      expect(message).toContain("LOG_LEVEL debe ser uno de");
    }
  });

  describe("jails de reincidentes", () => {
    const base = { TRANSPORT: "connector", TELEGRAM_CHAT_ID: "1" };

    it("ausente ⇒ default recidive", () => {
      expect(telegram(base).repeatOffenderJails).toEqual(["recidive"]);
    });

    it("presente ⇒ esa lista", () => {
      expect(
        telegram({ ...base, F2B_REPEAT_OFFENDER_JAILS: "recidive, sshd" })
          .repeatOffenderJails,
      ).toEqual(["recidive", "sshd"]);
    });

    it("vacía ⇒ lista vacía", () => {
      expect(
        telegram({ ...base, F2B_REPEAT_OFFENDER_JAILS: "" }).repeatOffenderJails,
      ).toEqual([]);
    });

    it("el nombre antiguo F2B_PERMANENT_JAILS se ignora ⇒ default recidive", () => {
      expect(
        telegram({ ...base, F2B_PERMANENT_JAILS: "sshd" }).repeatOffenderJails,
      ).toEqual(["recidive"]);
    });
  });

  it("parsea thread id, booleanos y listas de filtros", () => {
    const config = telegram({
      TRANSPORT: "connector",
      TELEGRAM_CHAT_ID: "1",
      TELEGRAM_TOPIC_ID: "42",
      F2B_SUPPRESS_SHUTDOWN_FLUSH: "false",
      F2B_IGNORE_JAILS: "sshd,apache",
      F2B_IGNORE_IPS: "1.2.3.4",
    });
    expect(config.telegram.threadId).toBe(42);
    expect(config.suppressShutdownFlush).toBe(false);
    expect(config.ignoreJails).toEqual(["sshd", "apache"]);
    expect(config.ignoreIps).toEqual(["1.2.3.4"]);
  });

  it("rechaza thread id no entero", () => {
    expect(() =>
      loadConfig({ TRANSPORT: "connector", TELEGRAM_CHAT_ID: "1", TELEGRAM_TOPIC_ID: "abc" }),
    ).toThrowError(/TELEGRAM_TOPIC_ID/);
  });

  it("normaliza la barra final de las URLs", () => {
    const config = telegram({
      TRANSPORT: "connector",
      TELEGRAM_CHAT_ID: "1",
      TELEGRAM_CONNECTOR_URL: "http://127.0.0.1:4000/",
    });
    expect(config.telegram.connectorUrl).toBe("http://127.0.0.1:4000");
  });

  describe("PLATFORM=discord", () => {
    it("no exige ninguna variable de Telegram", () => {
      const config = discord({ PLATFORM: "discord" });
      expect(config.platform).toBe("discord");
      expect(config.discord.connectorUrl).toBe("http://127.0.0.1:4006");
      expect(config.discord.channel).toBe("general");
      expect(config.discord.receive).toBe(true);
      expect(config).not.toHaveProperty("telegram");
    });

    it("ignora la validación de los transportes de Telegram", () => {
      const config = discord({ PLATFORM: "discord", TRANSPORT: "manzana" });
      expect(config.discord.channel).toBe("general");
    });

    it("acepta canal propio y normaliza la URL del conector", () => {
      const config = discord({
        PLATFORM: "discord",
        DISCORD_CONNECTOR_URL: "http://127.0.0.1:4006/",
        DISCORD_CHANNEL: "alerts",
      });
      expect(config.discord.connectorUrl).toBe("http://127.0.0.1:4006");
      expect(config.discord.channel).toBe("alerts");
    });

    it("DISCORD_RECEIVE=false desactiva la recepción", () => {
      expect(discord({ PLATFORM: "discord", DISCORD_RECEIVE: "false" }).discord.receive).toBe(
        false,
      );
    });

    it("DISCORD_RECEIVE inválido falla", () => {
      expect(() => loadConfig({ PLATFORM: "discord", DISCORD_RECEIVE: "quizá" })).toThrowError(
        /DISCORD_RECEIVE/,
      );
    });

    it("comparte el webhook y las opciones de fail2ban con Telegram", () => {
      const config = discord({
        PLATFORM: "discord",
        WEBHOOK_HOST: "0.0.0.0",
        WEBHOOK_PORT: "15000",
        NOTIFY_MODE: "batch",
        BATCH_SHOW_IPS: "true",
      });
      expect(config.webhookHost).toBe("0.0.0.0");
      expect(config.webhookPort).toBe(15000);
      expect(config.notifyMode).toBe("batch");
      expect(config.batchShowIps).toBe(true);
    });
  });
});
