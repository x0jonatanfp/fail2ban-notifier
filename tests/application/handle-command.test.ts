import { beforeEach, describe, expect, it, vi } from "vitest";
import { HandleCommandUseCase } from "../../src/application/handle-command.ts";
import { ShowCounterUseCase } from "../../src/application/show-counter.ts";
import { ResetCounterUseCase } from "../../src/application/reset-counter.ts";
import { getTelegramMessages } from "../../src/infrastructure/telegram/message-format.ts";
import { getDiscordMessages } from "../../src/infrastructure/discord/message-format.ts";
import type { MessageTemplates } from "../../src/domain/services/message-templates.ts";
import type { IncomingUpdate } from "../../src/domain/entities/incoming-update.ts";
import { createTestLogger, FakeNotifier, InMemoryCounterStore } from "../test/helpers.ts";

const NOW = new Date(2026, 9, 10, 12, 0, 0);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function build(messages: MessageTemplates = getTelegramMessages("es")) {
  const notifier = new FakeNotifier();
  const counterStore = new InMemoryCounterStore({
    daily: 4,
    repeatOffenders: 2,
    total: 10,
    last: "11:00:00",
  });
  const logger = createTestLogger();
  const delays: number[] = [];
  const delay = async (ms: number): Promise<void> => {
    delays.push(ms);
  };
  const showCounter = new ShowCounterUseCase({
    notifier,
    counterStore,
    messages,
    logger,
    delay,
  });
  const resetCounter = new ResetCounterUseCase({
    notifier,
    counterStore,
    messages,
    logger,
    now: () => NOW,
  });
  const useCase = new HandleCommandUseCase({
    notifier,
    messages,
    logger,
    showCounter,
    resetCounter,
    delay,
  });
  return { notifier, counterStore, logger, useCase, delays };
}

const messageUpdate = (text: string, extra: Partial<IncomingUpdate> = {}): IncomingUpdate => ({
  kind: "message",
  chatId: "CHAT",
  text,
  ...extra,
});

const callbackUpdate = (data: string): IncomingUpdate => ({
  kind: "callback",
  chatId: "CHAT",
  callbackId: "cb-1",
  callbackData: data,
});

describe("HandleCommandUseCase", () => {
  let ctx: ReturnType<typeof build>;
  beforeEach(() => {
    ctx = build();
  });

  it("/f2b envía el mensaje de configuración y programa el doble borrado", async () => {
    await ctx.useCase.handle(messageUpdate("/f2b", { messageId: "55" }));
    await flush();
    const sent = ctx.notifier.sent[0];
    expect(sent?.text).toBe("🛠️ <b>Configuración F2B</b>");
    expect(sent?.options?.keyboard).toEqual({
      rows: [
        [
          { label: "📊 ¡Mostrar valores!", id: "show_counter" },
          { label: "⚠️ ¡No tocar!", id: "not_touch" },
        ],
      ],
    });
    expect(ctx.delays).toEqual([6000, 12000]);
    expect(ctx.notifier.deleted).toEqual([
      { messageId: "55" },
      { messageId: "1000" },
    ]);
  });

  it("/f2b también dispara con sufijo tipo /f2b@bot", async () => {
    await ctx.useCase.handle(messageUpdate("/f2b@bot"));
    expect(ctx.notifier.sent[0]?.text).toContain("Configuración F2B");
  });

  it("/chat_id envía los ids y programa el mismo autoborrado que /f2b", async () => {
    await ctx.useCase.handle(
      messageUpdate("/chat_id", {
        messageId: "77",
        userId: "42",
        chatId: "CHAT",
        threadId: "7",
      }),
    );
    await flush();
    expect(ctx.notifier.sent[0]?.text).toBe(
      "👤 <b>Tu User ID:</b> <span class='tg-spoiler'>42</span>\n" +
        "💬 <b>Chat/Grupo ID:</b> <span class='tg-spoiler'>CHAT</span>" +
        "\n📂 <b>ID del Tema:</b> <span class='tg-spoiler'>7</span>\n" +
        "🔍 <b>¡Guárdalo de forma segura!</b> 🔒",
    );
    expect(ctx.delays).toEqual([6000, 12000]);
    expect(ctx.notifier.deleted).toEqual([
      { messageId: "77" },
      { messageId: "1000" },
    ]);
  });

  it("/start y /help responden (mejora: el original no los enviaba)", async () => {
    await ctx.useCase.handle(messageUpdate("/start"));
    await ctx.useCase.handle(messageUpdate("/help"));
    expect(ctx.notifier.sent[0]?.text).toBe("Hola. Usa /chat_id o /f2b.");
    expect(ctx.notifier.sent[1]?.text).toContain("Comandos:");
  });

  it("texto desconocido no envía nada", async () => {
    await ctx.useCase.handle(messageUpdate("hola"));
    expect(ctx.notifier.sent).toHaveLength(0);
  });

  it("callback show_counter responde y muestra el contador", async () => {
    await ctx.useCase.handle(callbackUpdate("show_counter"));
    await flush();
    expect(ctx.notifier.answered).toEqual([{ callbackId: "cb-1" }]);
    expect(ctx.notifier.sent[0]?.text).toBe("<b>📊 CONTADOR DE BLOQUEOS</b>");
    expect(ctx.notifier.sent[0]?.options?.keyboard?.rows[0]?.[0]?.label).toBe(
      "📈 Diarios: 4",
    );
  });

  it("callback not_touch responde y reinicia", async () => {
    await ctx.useCase.handle(callbackUpdate("not_touch"));
    expect(ctx.notifier.answered).toEqual([{ callbackId: "cb-1" }]);
    expect(ctx.counterStore.state).toEqual({
      daily: 0,
      repeatOffenders: 2,
      total: 14,
      last: "12:00:00",
    });
  });

  it("muestra el contador aunque falle la confirmación del botón", async () => {
    vi.spyOn(ctx.notifier, "answerCallback").mockRejectedValueOnce(new Error("callback expired"));

    await ctx.useCase.handle(callbackUpdate("show_counter"));

    expect(ctx.notifier.sent[0]?.options?.keyboard?.rows[0]?.[0]?.label).toBe("📈 Diarios: 4");
    expect(ctx.logger.entries).toContainEqual(expect.objectContaining({
      level: "warn",
      meta: { error: "callback expired" },
    }));
    expect(ctx.logger.messagesOf("error")).toEqual([]);
  });

  it("reinicia el contador aunque falle la confirmación del botón", async () => {
    vi.spyOn(ctx.notifier, "answerCallback").mockRejectedValueOnce(new Error("callback expired"));

    await ctx.useCase.handle(callbackUpdate("not_touch"));

    expect(ctx.counterStore.state).toMatchObject({ daily: 0, total: 14 });
  });

  it("callback desconocido solo responde", async () => {
    await ctx.useCase.handle(callbackUpdate("noop"));
    expect(ctx.notifier.answered).toHaveLength(1);
    expect(ctx.notifier.sent).toHaveLength(0);
  });
});

describe("HandleCommandUseCase con las plantillas de Discord", () => {
  let ctx: ReturnType<typeof build>;
  beforeEach(() => {
    ctx = build(getDiscordMessages("es"));
  });

  it("/f2b responde en Markdown con los botones f2b:*", async () => {
    await ctx.useCase.handle(messageUpdate("/f2b", { messageId: "55" }));
    await flush();

    expect(ctx.notifier.sent[0]?.text).toBe("🛠️ **Configuración F2B**");
    expect(ctx.notifier.sent[0]?.options?.keyboard).toEqual({
      rows: [
        [
          { label: "📊 ¡Mostrar valores!", id: "f2b:show_counter" },
          { label: "⚠️ ¡No tocar!", id: "f2b:not_touch" },
        ],
      ],
    });
    expect(ctx.notifier.deleted).toEqual([
      { messageId: "55" },
      { messageId: "1000" },
    ]);
  });

  it("/chat_id responde con el id del canal y del usuario", async () => {
    await ctx.useCase.handle(
      messageUpdate("/chat_id", { userId: "42", chatId: "123456789012345678" }),
    );
    expect(ctx.notifier.sent[0]?.text).toBe(
      "👤 **Tu User ID:** ||42||\n" +
        "💬 **ID del canal:** ||123456789012345678||\n" +
        "🔍 **¡Guárdalo de forma segura!** 🔒",
    );
  });

  it("show_counter abre el contador con la IP y los valores en Markdown", async () => {
    await ctx.useCase.handle(callbackUpdate("show_counter"));
    await flush();
    expect(ctx.notifier.sent[0]?.text).toBe("**📊 CONTADOR DE BLOQUEOS**");
    expect(ctx.notifier.sent[0]?.options?.keyboard).toEqual({
      rows: [
        [{ label: "📈 Diarios: 4", id: "f2b:noop:1" }],
        [{ label: "🚫 Reincidentes: 2", id: "f2b:noop:2" }],
        [{ label: "🔒 Totales: 10", id: "f2b:noop:3" }],
        [{ label: "⏲️ Última acción: 11:00:00", id: "f2b:noop:4" }],
      ],
    });
  });

  it("not_touch reinicia y responde con los valores previos", async () => {
    await ctx.useCase.handle(callbackUpdate("not_touch"));
    expect(ctx.counterStore.state).toEqual({
      daily: 0,
      repeatOffenders: 2,
      total: 14,
      last: "12:00:00",
    });
    expect(ctx.notifier.sent[0]?.text).toBe("**🔄 ¡CONTADOR REINICIADO!**");
  });

  it("una pulsación de noop no envía nada", async () => {
    await ctx.useCase.handle(callbackUpdate("noop"));
    expect(ctx.notifier.sent).toHaveLength(0);
  });
});
