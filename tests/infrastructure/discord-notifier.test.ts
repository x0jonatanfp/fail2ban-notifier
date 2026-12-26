import { afterEach, describe, expect, it } from "vitest";
import type { ServerResponse } from "node:http";
import { DiscordNotifier } from "../../src/infrastructure/discord/discord-notifier.ts";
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

const keyboard = {
  rows: [
    [
      { label: "📊 ¡Mostrar valores!", id: "f2b:show_counter" },
      { label: "⚠️ ¡No tocar!", id: "f2b:not_touch" },
    ],
  ],
};

describe("DiscordNotifier", () => {
  it("/api/send envía una tarjeta con los botones de acción y su customId", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 200, { ok: true, result: { messageId: "123456789012345678" } }),
    );
    const notifier = new DiscordNotifier({
      connectorUrl: server.url,
      channel: "alerts",
      buttons: true,
    });

    const result = await notifier.sendMessage("hola", { keyboard });

    expect(result).toEqual({ messageId: "123456789012345678" });
    expect(server.requests[0]?.url).toBe("/api/send");
    expect(server.requests[0]?.body).toEqual({
      channel: "alerts",
      embeds: [{ title: "hola", color: 5793266 }],
      buttons: [
        { label: "📊 ¡Mostrar valores!", customId: "f2b:show_counter" },
        { label: "⚠️ ¡No tocar!", customId: "f2b:not_touch" },
      ],
    });
  });

  it("con DISCORD_RECEIVE=false no manda botones", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 200, { ok: true, result: { messageId: "1" } }),
    );
    const notifier = new DiscordNotifier({
      connectorUrl: server.url,
      channel: "general",
      buttons: false,
    });

    await notifier.sendMessage("hola", { keyboard });

    expect(server.requests[0]?.body).toEqual({
      channel: "general",
      embeds: [{ title: "hola", color: 5793266 }],
    });
  });

  it("pinta el contador como tarjeta de una línea por dato y sin botones muertos", async () => {
    const server = await withServer((_url, response) => jsonResponse(response, 200, { ok: true }));
    const notifier = new DiscordNotifier({ connectorUrl: server.url, channel: "general", buttons: true });

    await notifier.sendMessage("**📊 CONTADOR DE BLOQUEOS**", {
      keyboard: { rows: [[{ label: "📈 Diarios: 3", id: "f2b:noop:1" }]] },
    });

    expect(server.requests[0]?.body).toEqual({
      channel: "general",
      embeds: [
        {
          title: "📊 CONTADOR DE BLOQUEOS",
          color: 5793266,
          description: "📈 Diarios: **3**",
        },
      ],
    });
  });

  it("pinta el resumen del lote como tarjeta con una línea por dato", async () => {
    const server = await withServer((_url, response) => jsonResponse(response, 200, { ok: true }));
    const notifier = new DiscordNotifier({ connectorUrl: server.url, channel: "general", buttons: true });

    await notifier.sendMessage("📊 Última hora · 🔒 2 bloqueos (sshd 2) · 🌐 9 desbloqueos");

    expect(server.requests[0]?.body).toEqual({
      channel: "general",
      embeds: [
        {
          title: "📊 Última hora",
          description: "🔒 2 bloqueos (sshd 2)\n🌐 9 desbloqueos",
          color: 5793266,
        },
      ],
    });
  });

  it.each([
    ["🔒 IP ||1.2.3.4|| ha sido **bloqueada**", 15548997],
    ["🌐 IP ||1.2.3.4|| ha sido **desbloqueada**", 5763719],
    ["**🔄 Rotación de log detectada**", 16705372],
    ["Hola. Usa /chat_id o /f2b.", 5793266],
  ])("manda %s como tarjeta de su color", async (text, color) => {
    const server = await withServer((_url, response) => jsonResponse(response, 200, { ok: true }));
    const notifier = new DiscordNotifier({ connectorUrl: server.url, channel: "general", buttons: true });

    await notifier.sendMessage(text);

    expect(server.requests[0]?.body).toEqual({ channel: "general", embeds: [{ description: text, color }] });
  });

  it("sin messageId en la respuesta devuelve un resultado vacío", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 200, { ok: true }),
    );
    const notifier = new DiscordNotifier({
      connectorUrl: server.url,
      channel: "general",
      buttons: true,
    });
    expect(await notifier.sendMessage("hola")).toEqual({});
  });

  it("lanza con 400 del conector", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 400, { ok: false, error: "channel desconocido" }),
    );
    const notifier = new DiscordNotifier({
      connectorUrl: server.url,
      channel: "nope",
      buttons: true,
    });
    await expect(notifier.sendMessage("hola")).rejects.toThrowError(/channel desconocido/);
  });

  it("lanza con 502 del conector aunque no haya cuerpo JSON", async () => {
    const server = await withServer((_url, response) => {
      response.writeHead(502, { "Content-Type": "text/plain" });
      response.end("bad gateway");
    });
    const notifier = new DiscordNotifier({
      connectorUrl: server.url,
      channel: "general",
      buttons: true,
    });
    await expect(notifier.sendMessage("hola")).rejects.toThrowError(/HTTP 502/);
  });

  it("deleteMessage y editKeyboard usan sus rutas", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 200, { ok: true }),
    );
    const notifier = new DiscordNotifier({
      connectorUrl: server.url,
      channel: "general",
      buttons: true,
    });

    await notifier.deleteMessage("55");
    await notifier.editKeyboard("55", { rows: [] });

    expect(server.requests.map((r) => r.url)).toEqual(["/api/delete", "/api/edit"]);
    expect(server.requests[0]?.body).toEqual({ channel: "general", messageId: "55" });
    expect(server.requests[1]?.body).toEqual({
      channel: "general",
      messageId: "55",
      buttons: [],
    });
  });

  it("answerCallback no envía nada si el texto está vacío", async () => {
    const server = await withServer((_url, response) =>
      jsonResponse(response, 200, { ok: true }),
    );
    const notifier = new DiscordNotifier({
      connectorUrl: server.url,
      channel: "general",
      buttons: true,
    });

    await notifier.answerCallback("token");
    expect(server.requests).toHaveLength(0);

    await notifier.answerCallback("token", "ok");
    expect(server.requests[0]?.url).toBe("/api/interaction-reply");
    expect(server.requests[0]?.body).toEqual({
      interactionToken: "token",
      content: "ok",
    });
  });
});
