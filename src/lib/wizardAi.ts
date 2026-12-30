import { buildSystemPrompt } from "./knowledge";
import { chatJsonWithWikiVibe, chatWithWikiVibe, type WikiVibeMessage } from "./wikivibe";

type WizardAiOptions = { system?: string; temperature?: number; maxTokens?: number };

export function chatCompletion(messages: WikiVibeMessage[], options: WizardAiOptions = {}): Promise<string> {
  const { system, maxTokens = 1200, temperature = 0.4 } = options;
  return chatWithWikiVibe(messages, system ?? buildSystemPrompt(), { maxTokens, temperature });
}

export function chatJson<T>(
  messages: WikiVibeMessage[],
  parse: (data: unknown) => T,
  options: WizardAiOptions = {},
): Promise<T> {
  const { system, maxTokens = 1200, temperature = 0.4 } = options;
  return chatJsonWithWikiVibe(messages, system ?? buildSystemPrompt(), parse, { maxTokens, temperature });
}
