const CHAT_ENDPOINT = "https://api.wikivibe.dev/v1/chat/completions";

export type WikiVibeMessage = { role: "system" | "user" | "assistant"; content: string };
type AudioMessage = {
  role: "user";
  content: [
    { type: "text"; text: string },
    { type: "input_audio"; input_audio: { data: string; format: "wav" | "mp3" } },
  ];
};

type ChatOptions = { maxTokens?: number; temperature?: number };
type RequestOptions = ChatOptions & { json?: boolean; timeoutMs?: number };

function settings(kind: "chat" | "audio") {
  const key = process.env.WIKIVIBE_API_KEY?.trim();
  const model = (kind === "chat" ? process.env.WIKIVIBE_CHAT_MODEL : process.env.WIKIVIBE_AUDIO_MODEL)?.trim();
  return key && model ? { key, model } : null;
}

export function wikiVibeConfigured(): boolean {
  return settings("chat") !== null;
}

export function wikiVibeAudioConfigured(): boolean {
  return settings("audio") !== null;
}

async function requestChat(
  config: { key: string; model: string },
  messages: (WikiVibeMessage | AudioMessage)[],
  options: RequestOptions,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(CHAT_ENDPOINT, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        messages,
        max_tokens: options.maxTokens ?? 650,
        temperature: options.temperature,
        response_format: options.json ? { type: "json_object" } : undefined,
        stream: false,
      }),
    });
  } catch (error) {
    throw new Error(error instanceof Error && error.name === "TimeoutError"
      ? "WikiVibe request timed out"
      : "WikiVibe request failed");
  }

  if (!response.ok) throw new Error(`WikiVibe: HTTP ${response.status}`);
  const result: { choices?: { message?: { content?: unknown } }[] } | null =
    await response.json().catch(() => null);
  const text = result?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("WikiVibe returned no text");
  return text.trim();
}

export async function chatWithWikiVibe(
  messages: WikiVibeMessage[],
  system: string,
  options: ChatOptions = {},
): Promise<string> {
  const config = settings("chat");
  if (!config) throw new Error("WikiVibe chat is not configured");
  return requestChat(config, [{ role: "system", content: system }, ...messages], options);
}

function extractJson(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.search(/[{[]/);
  return (start === -1 ? candidate : candidate.slice(start)).trim();
}

export async function chatJsonWithWikiVibe<T>(
  messages: WikiVibeMessage[],
  system: string,
  parse: (data: unknown) => T,
  options: ChatOptions,
): Promise<T> {
  const config = settings("chat");
  if (!config) throw new Error("WikiVibe chat is not configured");
  const conversation: WikiVibeMessage[] = [{ role: "system", content: system }, ...messages];
  const request = { ...options, json: true, timeoutMs: 20_000 };
  const first = await requestChat(config, conversation, request);
  try {
    return parse(JSON.parse(extractJson(first)));
  } catch {
    const retry = await requestChat(config, [
      ...conversation,
      { role: "assistant", content: first },
      { role: "user", content: "Предыдущий ответ не прошел проверку. Верни только исправленный JSON по заданной схеме." },
    ], { ...request, temperature: 0.2 });
    return parse(JSON.parse(extractJson(retry)));
  }
}

const TRANSCRIPTION_ARTIFACTS = [
  "продолжение следует",
  "спасибо за просмотр",
  "спасибо за внимание",
  "подписывайтесь на канал",
  "подписывайтесь",
  "субтитры",
  "редактор субтитров",
  "корректор",
  "продолжение в следующей серии",
  "не забудьте поставить лайк",
  "всем пока",
  "до новых встреч",
  "dimatorzok",
];

function cleanTranscript(raw: string): string {
  const text = raw.trim();
  const norm = text.toLowerCase().replace(/[.,!?…"'«»\-–—]/g, " ").replace(/\s+/g, " ").trim();
  if (norm.length <= 40 && TRANSCRIPTION_ARTIFACTS.some((part) => norm.includes(part))) return "";
  return text;
}

export async function transcribeAudio(audio: Blob, filename: string): Promise<string> {
  const config = settings("audio");
  if (!config) throw new Error("WikiVibe audio is not configured");

  const extension = filename.split(".").at(-1)?.toLowerCase();
  const mime = audio.type.split(";")[0].toLowerCase();
  const format = mime === "audio/wav" || mime === "audio/x-wav" ? "wav" : extension;
  if (format !== "wav" && format !== "mp3") throw new Error("Распознавание принимает WAV или MP3");

  const data = Buffer.from(await audio.arrayBuffer()).toString("base64");
  const text = await requestChat(config, [{
    role: "user",
    content: [
      { type: "text", text: "Дословно расшифруй речь в записи. Верни только расшифровку, без комментариев." },
      { type: "input_audio", input_audio: { data, format } },
    ],
  }], { maxTokens: 1400, timeoutMs: 40_000 });
  return cleanTranscript(text);
}
