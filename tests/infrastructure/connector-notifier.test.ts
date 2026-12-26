import { afterEach, describe, expect, it } from "vitest";
import type { ServerResponse } from "node:http";
import { ConnectorNotifier } from "../../src/infrastructure/telegram/connector/connector-notifier.ts";
import { jsonResponse, startFakeServer, type FakeServer } from "../test/helpers.ts";

const servers: FakeServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function withServer(
  respond: (url: string | undefined, response: ServerResponse) => void,
): Promise<FakeServer> {
  const server = await startFakeServer((request, _body, response) => {
    respond(request.url, response);
  });
  servers.push(server);
  return server;
}

describe("ConnectorNotifier (contrato verificado del telegram-connector)", () => {
  it("/api/send devuelve el messageId y NO envía message_thread_id", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 200, { ok: true, result: { chatId: 1, messageId: 42 } }),
    );
    const notifier = new ConnectorNotifier({
      connectorUrl: server.url,
      chatId: "CHAT",
      parseMode: "HTML",
    });

    const result = await notifier.sendMessage("hola", {
      keyboard: { rows: [[{ label: "📊 ¡Mostrar valores!", id: "show_counter" }]] },
    });

    expect(result).toEqual({ messageId: "42" });
    const request = server.requests[0];
    expect(request?.url).toBe("/api/send");
    expect(request?.body).toEqual({
      chat_id: "CHAT",
      text: "hola",
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "📊 ¡Mostrar valores!", callback_data: "show_counter" }]],
      },
    });
    expect(request?.body).not.toHaveProperty("message_thread_id");
  });

  it("lanza con 502 {ok:false} (Telegram rechazó el envío)", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 502, { ok: false, error: "Telegram rechazó el envío" }),
    );
    const notifier = new ConnectorNotifier({
      connectorUrl: server.url,
      chatId: "CHAT",
      parseMode: "HTML",
    });
    await expect(notifier.sendMessage("hola")).rejects.toThrowError(/502|rechazó/);
  });

  it("lanza con 500 {ok:false}", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 500, { ok: false, error: "boom" }),
    );
    const notifier = new ConnectorNotifier({
      connectorUrl: server.url,
      chatId: "CHAT",
      parseMode: "HTML",
    });
    await expect(notifier.sendMessage("hola")).rejects.toThrowError(/boom/);
  });

  it("deleteMessage, answerCallback y editKeyboard usan las rutas y claves correctas", async () => {
    const server = await withServer((_url, response) => jsonResponse(response, 200, { ok: true }));
    const notifier = new ConnectorNotifier({
      connectorUrl: server.url,
      chatId: "CHAT",
      parseMode: "HTML",
    });

    await notifier.deleteMessage("10");
    await notifier.answerCallback("cb", "");
    await notifier.editKeyboard("10", { rows: [] });

    expect(server.requests.map((r) => r.url)).toEqual([
      "/api/delete-message",
      "/api/answer-callback",
      "/api/edit-reply-markup",
    ]);
    expect(server.requests[0]?.body).toEqual({ chat_id: "CHAT", message_id: 10 });
    expect(server.requests[1]?.body).toEqual({ callback_id: "cb", text: "" });
    expect(server.requests[2]?.body).toEqual({
      chat_id: "CHAT",
      message_id: 10,
      reply_markup: { inline_keyboard: [] },
    });
  });
});
