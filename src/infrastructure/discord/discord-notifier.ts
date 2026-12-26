import type {
  MessageKeyboard,
  SendMessageOptions,
  SendMessageResult,
} from "../../domain/entities/message.ts";
import { BUTTON_PREFIX } from "./message-format.ts";
import type { NotifierPort } from "../../domain/ports/notifier.ts";

export interface DiscordNotifierOptions {
  connectorUrl: string;
  channel: string;
  buttons: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 10000;

interface DiscordButton {
  label: string;
  customId: string;
}

const CARD_COLOR = 5793266;
const RED = 15548997;
const GREEN = 5763719;
const AMBER = 16705372;

function colorFor(text: string): number {
  if (/^(🔒|🚫)/u.test(text)) return RED;
  if (text.startsWith("🌐")) return GREEN;
  if (/^\*\*(🔄|📂)/u.test(text)) return AMBER;
  return CARD_COLOR;
}
const SUMMARY_PREFIX = "📊 ";
const SEPARATOR = " · ";

function isDisplayOnly(keyboard: MessageKeyboard): boolean {
  return keyboard.rows.flat().every((button) => button.id.startsWith(`${BUTTON_PREFIX}noop:`));
}

function toCard(text: string, keyboard: MessageKeyboard | undefined): object {
  const buttons = keyboard?.rows.flat() ?? [];
  if (keyboard !== undefined && buttons.length > 0) {
    const card = { title: text.replaceAll("**", ""), color: CARD_COLOR };
    if (!isDisplayOnly(keyboard)) return card;
    return {
      ...card,
      description: buttons.map((button) => button.label.replace(/: ([^:]*)$/, ": **$1**")).join("\n"),
    };
  }
  if (!text.startsWith(SUMMARY_PREFIX) || !text.includes(SEPARATOR)) {
    return { description: text, color: colorFor(text) };
  }
  const [title, ...lines] = text.split(SEPARATOR);
  return { title, description: lines.join("\n"), color: CARD_COLOR };
}

interface DiscordResponse {
  ok?: boolean;
  error?: string;
  result?: { messageId?: string };
}

function toButtons(keyboard: MessageKeyboard): DiscordButton[] {
  return keyboard.rows.flatMap((row) =>
    row.map((button) => ({ label: button.label, customId: button.id })),
  );
}

export class DiscordNotifier implements NotifierPort {
  constructor(private readonly options: DiscordNotifierOptions) {}

  private get fetchImpl(): typeof fetch {
    return this.options.fetchImpl ?? fetch;
  }

  private async post(path: string, payload: Record<string, unknown>): Promise<DiscordResponse> {
    const response = await this.fetchImpl(`${this.options.connectorUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });

    let json: DiscordResponse | undefined;
    try {
      json = (await response.json()) as DiscordResponse;
    } catch {
      json = undefined;
    }

    if (!response.ok || json?.ok === false) {
      const detail = json?.error ?? `HTTP ${response.status}`;
      throw new Error(`discord-connector ${path} falló: ${detail}`);
    }
    return json ?? {};
  }

  async sendMessage(
    text: string,
    options?: SendMessageOptions,
  ): Promise<SendMessageResult> {
    const payload: Record<string, unknown> = {
      channel: this.options.channel,
      embeds: [toCard(text, options?.keyboard)],
    };
    if (this.options.buttons && options?.keyboard !== undefined && !isDisplayOnly(options.keyboard)) {
      payload.buttons = toButtons(options.keyboard);
    }

    const json = await this.post("/api/send", payload);
    const messageId = json.result?.messageId;
    return messageId !== undefined ? { messageId: String(messageId) } : {};
  }

  async deleteMessage(messageId: string): Promise<void> {
    await this.post("/api/delete", {
      channel: this.options.channel,
      messageId,
    });
  }

  async answerCallback(interactionToken: string, text = ""): Promise<void> {
    if (text === "") return;
    await this.post("/api/interaction-reply", {
      interactionToken,
      content: text,
    });
  }

  async editKeyboard(messageId: string, keyboard: MessageKeyboard): Promise<void> {
    await this.post("/api/edit", {
      channel: this.options.channel,
      messageId,
      buttons: toButtons(keyboard),
    });
  }
}
