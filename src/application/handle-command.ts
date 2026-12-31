import type { IncomingUpdate } from "../domain/entities/incoming-update.ts";
import type { MessageKeyboard } from "../domain/entities/message.ts";
import type { NotifierPort } from "../domain/ports/notifier.ts";
import type { LoggerPort } from "../domain/ports/logger.ts";
import type { MessageTemplates } from "../domain/services/message-templates.ts";
import type { ShowCounterUseCase } from "./show-counter.ts";
import type { ResetCounterUseCase } from "./reset-counter.ts";
import { errText } from "./error-text.ts";

export const USER_MESSAGE_DELETE_MS = 6000;
export const BOT_MESSAGE_DELETE_MS = 12000;

export interface HandleCommandDeps {
  notifier: NotifierPort;
  messages: MessageTemplates;
  logger: LoggerPort;
  showCounter: ShowCounterUseCase;
  resetCounter: ResetCounterUseCase;
  delay: (ms: number) => Promise<void>;
}

export class HandleCommandUseCase {
  constructor(private readonly deps: HandleCommandDeps) {}

  async handle(update: IncomingUpdate): Promise<void> {
    try {
      if (update.kind === "callback") {
        await this.handleCallback(update);
        return;
      }
      await this.handleMessage(update);
    } catch (error) {
      this.deps.logger.error("Error manejando update.", {
        kind: update.kind,
        error: errText(error),
      });
    }
  }

  private async handleCallback(update: IncomingUpdate): Promise<void> {
    const data = update.callbackData ?? "";
    if (update.callbackId !== undefined) {
      try {
        await this.deps.notifier.answerCallback(update.callbackId);
      } catch (error) {
        this.deps.logger.warn("No se pudo confirmar la pulsación del botón.", {
          error: errText(error),
        });
      }
    }
    if (data === "show_counter") {
      await this.deps.showCounter.execute();
    } else if (data === "not_touch") {
      await this.deps.resetCounter.execute();
    }
  }

  private async handleMessage(update: IncomingUpdate): Promise<void> {
    const text = (update.text ?? "").trim();

    if (text.startsWith("/f2b")) {
      await this.sendSelfDeleting(update, this.deps.messages.configTitle(), {
        keyboard: this.deps.messages.configKeyboard(),
      });
      return;
    }
    if (text.startsWith("/chat_id")) {
      await this.sendSelfDeleting(
        update,
        this.deps.messages.chatIds({
          ...(update.userId !== undefined ? { userId: update.userId } : {}),
          chatId: update.chatId,
          ...(update.threadId !== undefined ? { threadId: update.threadId } : {}),
        }),
      );
      return;
    }
    if (text.startsWith("/start")) {
      await this.deps.notifier.sendMessage(this.deps.messages.start());
      return;
    }
    if (text.startsWith("/help")) {
      await this.deps.notifier.sendMessage(this.deps.messages.help());
    }
  }

  private async sendSelfDeleting(
    update: IncomingUpdate,
    text: string,
    extra: { keyboard?: MessageKeyboard } = {},
  ): Promise<void> {
    const result = await this.deps.notifier.sendMessage(text, extra);

    if (update.messageId !== undefined) {
      this.scheduleDelete(update.messageId, USER_MESSAGE_DELETE_MS);
    }
    if (result.messageId !== undefined) {
      this.scheduleDelete(result.messageId, BOT_MESSAGE_DELETE_MS);
    }
  }

  private scheduleDelete(messageId: string, delayMs: number): void {
    void this.deps
      .delay(delayMs)
      .then(() => this.deps.notifier.deleteMessage(messageId))
      .catch((error) =>
        this.deps.logger.warn("No se pudo borrar el mensaje de /f2b.", {
          messageId,
          error: errText(error),
        }),
      );
  }
}
