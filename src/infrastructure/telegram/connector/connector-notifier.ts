import type {
  MessageKeyboard,
  SendMessageOptions,
  SendMessageResult,
} from "../../../domain/entities/message.ts";
import type { NotifierPort } from "../../../domain/ports/notifier.ts";
import { toInlineKeyboard } from "../inline-keyboard.ts";

export interface ConnectorNotifierOptions {
  connectorUrl: string;
  chatId: string;
  parseMode: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 10000;

interface ConnectorResponse {
  ok?: boolean;
  error?: string;
  result?: { messageId?: number };
}

export class ConnectorNotifier implements NotifierPort {
  constructor(private readonly options: ConnectorNotifierOptions) {}

  private get fetchImpl(): typeof fetch {
    return this.options.fetchImpl ?? fetch;
  }

  private async post(path: string, payload: Record<string, unknown>): Promise<ConnectorResponse> {
    const response = await this.fetchImpl(`${this.options.connectorUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });

    let json: ConnectorResponse | undefined;
    try {
      json = (await response.json()) as ConnectorResponse;
    } catch {
      json = undefined;
    }

    if (!response.ok || json?.ok === false) {
      const detail = json?.error ?? `HTTP ${response.status}`;
      throw new Error(`telegram-connector ${path} falló: ${detail}`);
    }
    return json ?? {};
  }

  async sendMessage(
    text: string,
    options?: SendMessageOptions,
  ): Promise<SendMessageResult> {
    const payload: Record<string, unknown> = {
      chat_id: this.options.chatId,
      text,
      parse_mode: this.options.parseMode,
    };
    if (options?.keyboard !== undefined) {
      payload.reply_markup = toInlineKeyboard(options.keyboard);
    }

    const json = await this.post("/api/send", payload);
    const messageId = json.result?.messageId;
    return messageId !== undefined ? { messageId: String(messageId) } : {};
  }

  async deleteMessage(messageId: string): Promise<void> {
    await this.post("/api/delete-message", {
      chat_id: this.options.chatId,
      message_id: Number(messageId),
    });
  }

  async answerCallback(callbackId: string, text = ""): Promise<void> {
    await this.post("/api/answer-callback", { callback_id: callbackId, text });
  }

  async editKeyboard(messageId: string, keyboard: MessageKeyboard): Promise<void> {
    await this.post("/api/edit-reply-markup", {
      chat_id: this.options.chatId,
      message_id: Number(messageId),
      reply_markup: toInlineKeyboard(keyboard),
    });
  }
}
